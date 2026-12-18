// node --test test/crm-asks.test.js   (in-memory KV, no network)
// The CRM chat: a question is queued, shows progress, and ends with one final answer.
const { test } = require('node:test');
const assert = require('node:assert/strict');

process.env.ADMIN_PASSWORD = 'test-only';
process.env.MEASURE_WORKER_SECRET = 'test-only-worker-secret-000000';
const { handleCrm } = require('../api/_crm.js');

function fakeKv() {
    const plain = { 'token:admin': { role: 'admin' }, 'token:rep': { role: 'sales' } };
    const hashes = {};
    return {
        plain,
        get: async (k) => plain[k] ?? null,
        set: async (k, v) => { plain[k] = v; },
        hget: async (k, id) => hashes[k]?.[id] ?? null,
        hgetall: async (k) => ({ ...(hashes[k] || {}) }),
        hset: async (k, o) => { hashes[k] = { ...(hashes[k] || {}), ...o }; },
        hdel: async (k, ...ids) => ids.forEach((id) => delete hashes[k]?.[id]),
        lrange: async () => [],
    };
}

async function call(kv, method, action, { token = 'admin', body, query } = {}) {
    let status, data;
    const res = { status(c) { status = c; return this; }, json(d) { data = d; return this; } };
    await handleCrm({ method, query: { action, ...query }, body, headers: { authorization: `Bearer ${token}` } }, res, { kv });
    return { status, data };
}
const mac = process.env.MEASURE_WORKER_SECRET;

test('progress shows while it works, and a late update never undoes the answer', async () => {
    const kv = fakeKv();
    const { id } = (await call(kv, 'POST', 'ask', { body: { agent: 'sales', message: 'hi' } })).data.ask;
    const look = async () => (await call(kv, 'GET', 'ask-status', { query: { id } })).data.ask;
    assert.equal((await look()).status, 'queued');

    await call(kv, 'POST', 'answer', { token: mac, body: { id, status: 'working', reply: 'She sa', doing: 'Read her emails' } });
    const mid = await look();
    assert.deepEqual([mid.status, mid.reply, mid.doing], ['working', 'She sa', 'Read her emails']);

    await call(kv, 'POST', 'answer', { token: mac, body: { id, status: 'done', reply: 'She said yes', sessionId: 's1' } });
    await call(kv, 'POST', 'answer', { token: mac, body: { id, status: 'working', reply: 'She sa' } });
    const end = await look();
    assert.deepEqual([end.status, end.reply, end.doing, end.sessionId], ['done', 'She said yes', '', 's1']);
});

test('only a signed-in admin can read an answer', async () => {
    const kv = fakeKv();
    const { id } = (await call(kv, 'POST', 'ask', { body: { message: 'hi' } })).data.ask;
    assert.equal((await call(kv, 'GET', 'ask-status', { token: 'nope', query: { id } })).status, 401);
    assert.equal((await call(kv, 'GET', 'ask-status', { token: 'rep', query: { id } })).status, 403);
    assert.equal((await call(kv, 'GET', 'ask-status', { query: { id: 'other' } })).status, 404);
});

test('the Mac is told when the CRM page is open', async () => {
    const kv = fakeKv();
    assert.equal((await call(kv, 'GET', 'pull', { token: mac })).data.viewing, false);
    await call(kv, 'GET', '');
    assert.equal((await call(kv, 'GET', 'pull', { token: mac })).data.viewing, true);
});
