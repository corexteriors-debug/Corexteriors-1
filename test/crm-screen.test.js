// node --test test/crm-screen.test.js   (no browser, no network)
// Changes made in the CRM tab show straight away, before the Mac has applied them.
const { test } = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
require('../crm-app.js');
const { handleCrm } = require('../api/_crm.js');

async function loadWith(pending, snapshot = {}) {
    const snap = { contacts: [{ id: 'c-1', name: 'Sam' }], opps: [{ id: 'o-1', contactId: 'c-1', stage: 'New' }], tasks: [], activity: [], posts: [], drafts: [], ...snapshot };
    global.fetch = async () => ({ ok: true, json: async () => ({ success: true, snapshot: snap, pending }) });
    return window.CoreCRM.cloudAdapter({ token: 'x' }).load();
}

test('notes, flags, referrals and offers show before the Mac applies them', async () => {
    const D = await loadWith([
        { id: '1', op: 'contact-private', body: { contact: 'c-1', data: { myNotes: 'Dog', flag: 'vip' } } },
        { id: '2', op: 'contact-upsert', body: { data: { id: 'c-1', referredBy: 'Pat' } } },
        { id: '3', op: 'offer-add', body: { data: { name: 'Spring', code: 'spring 10', reward: '10% off', status: 'active' } } },
        { id: '4', op: 'opp-set', body: { opp: 'o-1', data: { offer: 'SPRING10' } } },
    ]);
    assert.deepEqual([D.contacts[0].myNotes, D.contacts[0].flag, D.contacts[0].referredBy], ['Dog', 'vip', 'Pat']);
    assert.equal(D.offers[0].code, 'SPRING10');
    assert.equal(D.opps[0].offer, 'SPRING10');
});

test('an offer change shows on the offer it belongs to', async () => {
    const D = await loadWith([{ id: '1', op: 'offer-set', body: { offer: 'f-1', data: { status: 'ended' } } }], { offers: [{ id: 'f-1', status: 'active' }, { id: 'f-2', status: 'active' }] });
    assert.deepEqual(D.offers.map((x) => x.status), ['ended', 'active']);
});

test('the site accepts the new changes and still refuses unknown ones', async () => {
    process.env.ADMIN_PASSWORD = 'test-only';
    const queued = [];
    const kv = { get: async () => ({ role: 'admin' }), hset: async (k, o) => queued.push(...Object.values(o)) };
    const send = async (op) => {
        let status;
        const res = { status(c) { status = c; return this; }, json() { return this; } };
        await handleCrm({ method: 'POST', query: { action: 'queue' }, body: { op, body: {} }, headers: { authorization: 'Bearer t' } }, res, { kv });
        return status;
    };
    for (const op of ['contact-private', 'offer-add', 'offer-set', 'contact-upsert', 'call-ring', 'call-cancel']) assert.equal(await send(op), 200, op);
    assert.equal(await send('delete-everything'), 400);
    assert.equal(queued.length, 6);
});

test('Call shows as asked for straight away, on the card and its task, and can be taken back', async () => {
    const snap = { calling: { on: true, calls: [], no: {} }, tasks: [{ id: 't-1', type: 'call', contactId: 'c-1', title: 'Call Sam' }] };
    const card = await loadWith([{ id: '1', op: 'call-ring', at: '2027-01-04T15:00:00Z', body: { contact: 'c-1' } }], snap);
    assert.deepEqual([card.calling.calls[0].contactId, card.calling.calls[0].status], ['c-1', 'requested']);
    const task = await loadWith([{ id: '1', op: 'call-ring', at: '2027-01-04T15:00:00Z', body: { task: 't-1' } }], structuredClone(snap));
    assert.deepEqual([task.calling.calls.at(-1).taskId, task.calling.calls.at(-1).contactId], ['t-1', 'c-1']);
    const back = await loadWith([{ id: '1', op: 'call-ring', body: { contact: 'c-1' } }, { id: '2', op: 'call-cancel', body: { ref: 'c-1' } }], { calling: { on: true, calls: [] } });
    assert.equal(back.calling.calls[0].status, 'cancelled');
    const off = await loadWith([{ id: '1', op: 'call-ring', body: { contact: 'c-1' } }]); // an older Mac that knows nothing about calls
    assert.equal(off.calling, undefined);
});

// Draws the real screen into stand-in elements and returns the HTML of one customer's card (their call task is on it).
async function cardHtml(calling, contact = {}) {
    const made = new Map();
    const fake = (key) => {
        if (made.has(key)) return made.get(key);
        const own = { innerHTML: '', value: '', textContent: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, querySelectorAll: () => [], querySelector: (q) => fake(q), closest: () => null };
        const e = new Proxy(own, { get: (o, k) => (k in o ? o[k] : typeof k === 'string' ? () => {} : undefined), set: (o, k, v) => { o[k] = v; return true; } });
        made.set(key, e);
        return e;
    };
    const keep = Object.fromEntries(['document', 'location', 'history', 'matchMedia', 'localStorage', 'addEventListener', 'setInterval'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
    const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
    set('document', fake('document')); set('location', { hash: '', href: '' }); set('history', { replaceState() {} });
    set('matchMedia', () => ({ matches: false })); set('localStorage', { getItem: () => null, setItem() {} }); set('addEventListener', () => {}); set('setInterval', () => 0);
    try {
        const t = '2027-01-04T15:00:00Z', c = { id: 'c-1', name: 'Sam', phone: '519-555-0100', tags: [], createdAt: t, ...contact };
        const snap = { contacts: [c], opps: [], stages: ['New'], tasks: [{ id: 't-1', type: 'call', title: 'Call Sam', contactId: 'c-1', due: '2027-01-04', done: false, createdAt: t }], activity: [], posts: [], drafts: [], offers: [], campaigns: [], calling };
        const host = fake('host'); host.shadowRoot = fake('shadow');
        const crm = window.CoreCRM.mount(host, { mode: 'embedded', theme: 'light', adapter: { load: async () => snap, act: async () => ({ ok: true }) } });
        await crm.reload();
        crm.openContact('c-1');
        return fake('[data-el="drawer"]').innerHTML;
    } finally { for (const [k, d] of Object.entries(keep)) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k]; }
}

test('Call shows on the card and its call task only when calling is on and nothing says no', async () => {
    const done = { id: 'k-1', contactId: 'c-1', taskId: 't-1', status: 'done', outcome: 'talked', seconds: 120, at: '2027-01-04T15:00:00Z' };
    const on = { on: true, no: {}, calls: [done] };
    const shown = await cardHtml(on);
    assert.match(shown, /data-call="c-1"/);
    assert.match(shown, /data-call="t-1"/);
    assert.match(shown, /Last call/);
    const plain = await cardHtml(undefined);
    assert.match(plain, /Call Sam/); // the card really was drawn
    assert.equal(await cardHtml({ ...on, on: false }), plain); // off = nothing on the page changes, even with past calls
    for (const [why, calling, contact] of [['the Mac says no', { ...on, no: { 'c-1': 'Cold prospect' } }, {}], ['do not contact', on, { dnd: true }], ['asked us not to call', on, { noCall: true }]])
        assert.doesNotMatch(await cardHtml(calling, contact), /data-call=/, why);
    assert.match(await cardHtml({ ...on, calls: [{ ...done, status: 'requested' }] }), /data-uncall="c-1"/); // can be taken back
    assert.doesNotMatch(await cardHtml({ ...on, calls: [{ ...done, status: 'ringing' }] }), /data-uncall=/);
});

test('a call the Mac refused shows why, on the card it was pressed on, for half an hour', async () => {
    process.env.ADMIN_PASSWORD = 'test-only'; process.env.MEASURE_WORKER_SECRET = 'worker-secret-for-tests-only';
    const list = [], ops = { 'op-1': { id: 'op-1', op: 'call-ring', body: { contact: 'c-1' } }, 'op-2': { id: 'op-2', op: 'call-ring', body: { task: 't-1' } }, 'op-3': { id: 'op-3', op: 'note', body: { ref: 'c-1', text: 'x' } } };
    const kv = { hget: async (k, id) => ops[id], hdel: async () => {}, lpush: async (k, v) => list.unshift(v), ltrim: async () => {} };
    const res = { status() { return this; }, json() { return this; } };
    await handleCrm({ method: 'POST', query: { action: 'ack' }, body: { done: Object.keys(ops).map((id) => ({ id, ok: false, error: 'Too early' })) }, headers: { authorization: 'Bearer worker-secret-for-tests-only' } }, res, { kv });
    assert.deepEqual(list.map((r) => r.ref), [undefined, 't-1', 'c-1']);
    const older = { id: 'k-1', contactId: 'c-1', status: 'done', at: '2026-12-01T00:00:00Z' };
    const snap = { contacts: [{ id: 'c-1', name: 'Sam' }], opps: [], tasks: [{ id: 't-1', contactId: 'c-1' }], activity: [], posts: [], drafts: [], calling: { on: true, calls: [older] } };
    const load = async (results) => { global.fetch = async () => ({ ok: true, json: async () => ({ success: true, snapshot: snap, pending: [], results }) }); return (await window.CoreCRM.cloudAdapter({ token: 'x' }).load()).calling.calls; };
    const calls = await load(list);
    assert.equal(calls[0].id, 'k-1');
    assert.deepEqual(calls.slice(1).map((k) => [k.contactId, k.status, k.error]), [['c-1', 'held', 'Too early'], ['c-1', 'held', 'Too early']]);
    assert.equal((await load(list.map((r) => ({ ...r, at: new Date(Date.now() - 31 * 60_000).toISOString() })))).length, 1);
});
