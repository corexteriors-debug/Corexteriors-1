// node --test test/crm-voice.test.js   (no browser, no network)
// Phone messages on the CRM overview: shown read-only, caller words escaped, hidden when there are none.
const { test } = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
require('../crm-app.js');
const { voicePanel } = window.CoreCRM;

// Made-up callers only. 555 numbers are not real.
const call = (over = {}) => ({
    sid: 'CA-test', at: '2026-12-20T15:04:00Z', name: 'Test Caller', phone: '519-555-0100', kind: 'new_job',
    service: 'Gutter cleaning', details: 'Back gutter is overflowing', address: '1 Example St', callbackTime: 'after 5pm',
    contactId: 'c-1', oppId: null,
    transcript: [{ who: 'ai', text: 'Hi, this is Luke\'s assistant.' }, { who: 'caller', text: 'Hi, my gutters need cleaning.' }],
    ...over,
});

test('no voice data, or no calls, shows nothing', () => {
    assert.equal(voicePanel(undefined), '');
    assert.equal(voicePanel(null), '');
    assert.equal(voicePanel({ on: false, calls: [] }), '');
    assert.equal(voicePanel({ on: true, calls: [] }), '');
    assert.equal(voicePanel({ calls: 'nope' }), '');
});

test('a call shows the message, callback details and a closed transcript', () => {
    const html = voicePanel({ on: false, calls: [call()] }, { hasContact: (id) => id === 'c-1' });
    for (const s of ['Phone messages', 'Test Caller', 'New job', 'Gutter cleaning: Back gutter is overflowing', '1 Example St', 'after 5pm', 'href="tel:5195550100"', 'data-contact="c-1"'])
        assert.ok(html.includes(s), s);
    assert.match(html, /<details data-tx="CA-test"><summary>Transcript \(2 lines\)<\/summary>/);
    assert.ok(html.includes('<b>Caller</b> Hi, my gutters need cleaning.'));
    assert.ok(html.includes('<b>Assistant</b> Hi, this is Luke&#39;s assistant.'));
    assert.ok(!html.includes('not in CRM'));
});

test('read-only: no buttons, forms or switches', () => {
    const html = voicePanel({ on: true, calls: [call()] });
    assert.doesNotMatch(html, /<button|<input|<form|<select|data-act=/);
});

test('caller words are escaped everywhere', () => {
    const bad = '<img src=x onerror=alert(1)>"\'&';
    const html = voicePanel({ calls: [call({ sid: bad, name: bad, phone: bad, kind: bad, service: bad, details: bad, address: bad, callbackTime: bad, contactId: bad, transcript: [{ who: bad, text: bad }] })] }, { hasContact: () => true });
    assert.ok(!html.includes('<img'));
    assert.ok(!html.includes('onerror=alert(1)>"'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;'));
    // An unknown kind is dropped, an unknown speaker is shown as the assistant.
    assert.ok(!html.includes(`<span class="pill">${bad}`));
    assert.ok(html.includes('<b>Assistant</b> &lt;img'));
});

test('a caller not in the CRM is marked and not clickable', () => {
    const html = voicePanel({ calls: [call({ contactId: null, name: '' })] });
    assert.ok(html.includes('not in CRM'));
    assert.ok(!html.includes('data-contact'));
    assert.ok(html.includes('519-555-0100')); // the number stands in for the name
    assert.ok(!html.includes('href="tel:')); // the number is already the title
});

test('top 5, then Show more through the shared list helper', () => {
    const calls = Array.from({ length: 8 }, (_, i) => call({ sid: 'CA' + i, name: 'Caller ' + i }));
    const more = (items, key, n = 5) => items.slice(0, n).join('') + (items.length > n ? `<button class="more" data-more="${key}">Show ${items.length - n} more</button>` : '');
    const html = voicePanel({ calls }, { more });
    assert.equal((html.match(/class="r call"/g) || []).length, 5);
    assert.ok(html.includes('data-more="voice"'));
    assert.ok(html.includes('Show 3 more'));
});

test('numbers from the Mac are written the usual way, once when there is no name', () => {
    const named = voicePanel({ calls: [call({ phone: '+15195550100' })] });
    assert.ok(named.includes('<a href="tel:+15195550100">519-555-0100</a>'));
    const bare = voicePanel({ calls: [call({ phone: '+15195550100', name: '+15195550100' })] });
    assert.equal(bare.split('519-555-0100').length, 2);
});

test('a caller who hung up part way is not shown as having said nothing', () => {
    const html = voicePanel({ calls: [call({ kind: '', service: '', details: '' })] });
    assert.ok(html.includes('Hung up before finishing the message'));
    assert.ok(!html.includes('No message left.'));
});

test('odd records do not break it', () => {
    const html = voicePanel({ calls: [null, 'x', {}, call({ transcript: 'bad' }), call({ transcript: [null, { who: 'caller' }], service: '', details: '' })] });
    assert.ok(html.includes('Unknown caller'));
    assert.ok(html.includes('No message left.'));
    assert.equal((html.match(/<details/g) || []).length, 0);
});

test('the admin page loads the new version', () => {
    const page = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'admin.html'), 'utf8');
    assert.match(page, /crm-app\.js\?v=12"/);
});
