// node --test test/email-quote.test.js   (fake mail and KV, no network)
// The email-only pop-up: saved as a lead, sent to our inbox, and nothing goes to the visitor.
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

let store, sent, mailFails;
const kv = { get: async (k) => store[k] ?? null, set: async (k, v) => { store[k] = v; } };
const nodemailer = { createTransport: () => ({ sendMail: async (m) => { if (mailFails) throw new Error('mail down'); sent.push(m); } }) };
const load = Module._load;
Module._load = function (request, ...rest) {
    if (request === '@vercel/kv') return { kv };
    if (request === 'nodemailer') return nodemailer;
    return load.call(this, request, ...rest);
};
process.env.GMAIL_USER = 'inbox@example.com';
process.env.GMAIL_APP_PASSWORD = 'test-only';
const handler = require('../api/contact.js');

const post = async (body) => {
    const res = { code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } };
    await handler({ method: 'POST', body }, res);
    return res;
};
const leads = () => Object.entries(store).filter(([k]) => k.startsWith('ql:')).map(([, v]) => v);
beforeEach(() => { store = {}; sent = []; mailFails = false; });

test('an email on its own is saved and sent to our inbox only', async () => {
    const res = await post({ kind: 'email-quote', email: " pat.o'brien@example.com ", page: 'home', website: '' });
    assert.equal(res.code, 200);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'inbox@example.com');
    assert.equal(sent[0].replyTo, "pat.o'brien@example.com");
    assert.match(sent[0].subject, /New Quote Request/);   // the watcher's sales rule looks for this
    assert.doesNotMatch(sent[0].text, /^(Name|Phone|Service):/m);   // blanks would be filed as real details
    assert.equal(leads().length, 1);
    assert.equal(leads()[0].email, "pat.o'brien@example.com");
    assert.equal(leads()[0].name, "pat.o'brien@example.com");
    assert.equal(leads()[0].source, 'Website (Residential)');
    assert.deepEqual(store.ql_ids, [leads()[0].id]);
});

test('the commercial page marks the lead as commercial', async () => {
    await post({ kind: 'email-quote', email: 'pm@example.com', page: 'commercial' });
    assert.equal(leads()[0].source, 'Website (Commercial)');
    assert.match(leads()[0].notes, /commercial page/);
});

test('bad addresses are refused and nothing is saved or sent', async () => {
    for (const email of ['', 'pat', 'pat@example', 'a@b.com, c@d.com', 'a@b.com\nBcc: c@d.com', '<b>@example.com', `${'a'.repeat(250)}@b.com`, undefined]) {
        assert.equal((await post({ kind: 'email-quote', email, page: 'home' })).code, 400, String(email));
    }
    assert.equal(sent.length, 0);
    assert.equal(leads().length, 0);
});

test('a bot that fills the hidden field is dropped quietly', async () => {
    assert.equal((await post({ kind: 'email-quote', email: 'bot@example.com', website: 'http://spam.example' })).code, 200);
    assert.equal(sent.length, 0);
    assert.equal(leads().length, 0);
});

test('if the email fails the visitor is told, and the lead is still saved', async () => {
    mailFails = true;
    assert.equal((await post({ kind: 'email-quote', email: 'pat@example.com', page: 'home' })).code, 500);
    assert.equal(leads().length, 1);
});

test('the full form works as before', async () => {
    assert.equal((await post({ name: 'Pat', email: 'pat@example.com' })).code, 400);
    const res = await post({ name: 'Pat Lee', email: 'pat@example.com', phone: '519-555-0100', service: ['snow'], source: 'index.html' });
    assert.equal(res.code, 200);
    assert.deepEqual(sent.map((m) => m.to), ['inbox@example.com', 'pat@example.com']);
    assert.equal(leads()[0].source, 'Website (Residential)');
});

test('the seasonal offer they saw goes on the lead and in our email', async () => {
    await post({ kind: 'email-quote', email: 'pat@example.com', page: 'home', offer: 'winter' });
    assert.match(sent[0].text, /10% off snow clearing/);
    assert.match(leads()[0].notes, /10% off snow clearing/);
});

test('an offer we never made is ignored', async () => {
    await post({ kind: 'email-quote', email: 'pat@example.com', page: 'home', offer: '90% off everything' });
    assert.doesNotMatch(sent[0].text, /% off/);
});
