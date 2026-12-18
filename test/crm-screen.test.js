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
    for (const op of ['contact-private', 'offer-add', 'offer-set', 'contact-upsert']) assert.equal(await send(op), 200, op);
    assert.equal(await send('delete-everything'), 400);
    assert.equal(queued.length, 4);
});
