// node --test test/partner.test.js   (in-memory KV, no network)
// Partner portal: off unless PARTNER_PORTAL=1, only the Mac can sync, the PIN is checked against
// a hash, wrong PINs lock out, and nothing but the partner-safe fields is ever stored.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, scryptSync } = require('node:crypto');
const { handlePartner, cleanRefCode, cleanPartner } = require('../api/_partners.js');

const SECRET = 'test-only-worker-secret-000000';
const isWorker = (req) => req.headers.authorization === `Bearer ${SECRET}`;

function fakeKv() {
    const plain = {};
    return { plain, get: async (k) => plain[k] ?? null, set: async (k, v) => { plain[k] = v; }, del: async (k) => { delete plain[k]; } };
}
async function call(kv, action, body, { token = '', method = 'POST', now } = {}) {
    let status, data;
    const res = { status(c) { status = c; return this; }, json(d) { data = d; return this; } };
    await handlePartner({ method, query: { kind: 'partner', action }, body, headers: { authorization: token ? `Bearer ${token}` : '' } }, res, { kv, isWorker, ...(now ? { now } : {}) });
    return { status, data };
}
function record(code, pin, extra = {}) {
    const salt = randomBytes(16).toString('hex');
    return {
        code, name: 'Rae Realtor', company: 'Test Realty', terms: '$100.00 per paid job', salt,
        pinHash: scryptSync(pin, Buffer.from(salt, 'hex'), 32).toString('hex'),
        totals: { referred: 2, booked: 1, paid: 1, earned: 100, owing: 100 },
        referrals: [{ who: 'Sam A.', city: 'London', service: 'Window cleaning', status: 'Paid', referredAt: '2026-12-01', reward: 100 }],
        ...extra,
    };
}

test('referral codes are cleaned the same way as on the Mac', () => {
    assert.equal(cleanRefCode(' rae-realto '), 'RAEREALTO');
    assert.equal(cleanRefCode('ab'), '');
    assert.equal(cleanRefCode('ABCDEFGHIJKLM'), '');
    assert.equal(cleanRefCode('<script>'), 'SCRIPT');
});

test('off unless PARTNER_PORTAL=1', async () => {
    delete process.env.PARTNER_PORTAL;
    const r = await call(fakeKv(), 'login', { code: 'RAEREALTO', pin: 'X' });
    assert.equal(r.status, 503);
});

test('only the Mac syncs, and only safe fields are kept', async () => {
    process.env.PARTNER_PORTAL = '1';
    const kv = fakeKv();
    assert.equal((await call(kv, 'sync', { partners: [record('RAEREALTO', 'PIN23456')] })).status, 401);
    assert.equal((await call(kv, 'sync', { partners: [record('RAEREALTO', 'PIN23456')] }, { token: 'wrong' })).status, 401);
    const leaky = record('RAEREALTO', 'PIN23456', { email: 'rae@example.test', internal: [{ oppId: 'o1', value: 999 }] });
    leaky.referrals[0].address = '1 Secret St';
    leaky.referrals[0].phone = '5195550100';
    leaky.totals.value = 5000;
    const ok = await call(kv, 'sync', { partners: [leaky, { code: 'BAD', salt: 'x' }] }, { token: SECRET });
    assert.deepEqual([ok.status, ok.data.synced], [200, 1]);
    const stored = JSON.stringify(kv.plain['partner:RAEREALTO']);
    for (const s of ['rae@example.test', 'o1', '999', '1 Secret St', '5195550100', '5000']) assert.ok(!stored.includes(s), `stored ${s}`);
    assert.deepEqual(kv.plain.partner_codes, ['RAEREALTO']);
    assert.equal(cleanPartner({ code: 'GOODCODE', salt: 'zz', pinHash: 'zz' }), null);
});

test('sign in with code and PIN; the hash never comes back', async () => {
    process.env.PARTNER_PORTAL = '1';
    const kv = fakeKv();
    await call(kv, 'sync', { partners: [record('RAEREALTO', 'PIN23456')] }, { token: SECRET });
    const r = await call(kv, 'login', { code: 'raerealto', pin: 'pin23456' });
    assert.equal(r.status, 200);
    assert.equal(r.data.partner.code, 'RAEREALTO');
    assert.equal(r.data.partner.referrals[0].who, 'Sam A.');
    assert.ok(!('pinHash' in r.data.partner) && !('salt' in r.data.partner));
    assert.equal((await call(kv, 'login', { code: 'RAEREALTO', pin: 'nope' })).status, 401);
    assert.equal((await call(kv, 'login', { code: 'UNKNOWN1', pin: 'PIN23456' })).status, 401);
    assert.equal((await call(kv, 'login', { code: 'RAEREALTO', pin: 'PIN23456' }, { method: 'GET' })).status, 405);
});

test('eight wrong PINs lock the code for an hour', async () => {
    process.env.PARTNER_PORTAL = '1';
    const kv = fakeKv();
    await call(kv, 'sync', { partners: [record('RAEREALTO', 'PIN23456')] }, { token: SECRET });
    const t0 = Date.parse('2026-12-18T12:00:00Z');
    for (let i = 0; i < 8; i++) assert.equal((await call(kv, 'login', { code: 'RAEREALTO', pin: `WRONG${i}` }, { now: t0 + i })).status, 401);
    assert.equal((await call(kv, 'login', { code: 'RAEREALTO', pin: 'PIN23456' }, { now: t0 + 10 })).status, 429);
    assert.equal((await call(kv, 'login', { code: 'RAEREALTO', pin: 'PIN23456' }, { now: t0 + 61 * 60 * 1000 })).status, 200);
});

test('a removed partner can no longer sign in', async () => {
    process.env.PARTNER_PORTAL = '1';
    const kv = fakeKv();
    await call(kv, 'sync', { partners: [record('RAEREALTO', 'PIN23456')] }, { token: SECRET });
    const r = await call(kv, 'sync', { partners: [], remove: ['RAEREALTO'] }, { token: SECRET });
    assert.equal(r.data.removed, 1);
    assert.equal((await call(kv, 'login', { code: 'RAEREALTO', pin: 'PIN23456' })).status, 401);
    assert.deepEqual(kv.plain.partner_codes, []);
});

test('the CORE Care form sends the saved referral code too', () => {
    const fs = require('fs');
    const html = fs.readFileSync(require('path').join(__dirname, '..', 'care.html'), 'utf8');
    assert.match(html, /ref: window\.ceRefCode \? window\.ceRefCode\(\) : ''/);
    assert.match(html, /script\.js\?v=6/);
});
