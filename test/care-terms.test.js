// node --test test/care-terms.test.js
// The CORE Care terms keep Luke's promises (2026-12-17), and rep estimates carry the cooling-off statement.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { CARE_TERMS, planSentence } = require('../api/_deposit.js');
const { CPA_RIGHTS_HEADING, CPA_RIGHTS } = require('../api/_cpaRights.js');

test('CORE Care terms promise the renewal notice and the cooling-off', () => {
    for (const re of [/1st of the month of your first visit/, /Nothing is charged when you save your card/, /deposit comes off your first payments/,
        /regular price for visits already done, less what you've paid/, /30 to 90 days before/, /reply or call us, at no cost/,
        /never sooner than 30 days after you get the notice/, /within 10 days of getting your signed copy/]) assert.match(CARE_TERMS, re);
    assert.doesNotMatch(CARE_TERMS, /unless you tell us not to before then|cancel any time/i);
    assert.strictEqual(planSentence({ services: [{ name: 'CORE Care Preferred' }] }), CARE_TERMS);
    assert.strictEqual(planSentence({ services: [{ name: 'Window Cleaning' }] }), '');
});

test('the rep page email uses the same CORE Care terms', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'sales.html'), 'utf8');
    assert.ok(html.includes(CARE_TERMS.replace(/'/g, "\\'")));
});

test('the cooling-off statement is plain Latin-1 for the PDF fonts', () => {
    assert.strictEqual(CPA_RIGHTS_HEADING, 'Your Rights under the Consumer Protection Act, 2002');
    for (const p of CPA_RIGHTS) assert.match(p, /^[\x20-\x7E]+$/);
    assert.match(CPA_RIGHTS[0], /ten \(10\) days after the day you receive a written copy/);
});
