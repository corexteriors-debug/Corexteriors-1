// node --test test/care-terms.test.js
// The CORE Care terms keep Luke's promises (2026-12-17), and rep estimates carry the cooling-off statement.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { CARE_TERMS, planSentence } = require('../api/_deposit.js');
const { CPA_RIGHTS_HEADING, CPA_RIGHTS } = require('../api/_cpaRights.js');

test('CORE Care terms promise the renewal notice, opt-in renewal and the cooling-off', () => {
    for (const re of [/1st of the month of your first visit/, /Nothing is charged when you save your card/, /deposit comes off your first payments/,
        /regular price for visits already done, less what you've paid/, /30 to 90 days before/, /only renews if you reply yes/,
        /it ends at 12 months and billing stops/, /within 10 days of getting your signed copy/]) assert.match(CARE_TERMS, re);
    assert.doesNotMatch(CARE_TERMS, /unless you tell us not to|cancel any time|If you don't, the plan renews|renews for another 12 months/i);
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

test('the rights statement matches O. Reg. 17/05 s. 35 (2) (e-Laws, in force from June 10, 2026)', () => {
    assert.strictEqual(CPA_RIGHTS.length, 7);
    assert.match(CPA_RIGHTS[3], /For more information, you may contact the Ministry of Consumer and Business Services\.$/);
    assert.match(CPA_RIGHTS[6], /within ten \(10\) days after the date this agreement is entered into, the supplier is entitled to reasonable compensation/);
    assert.match(CPA_RIGHTS[6], /before the earlier of the 11th day after the date this agreement was entered into and the date on which you gave notice of cancellation to the supplier, except goods that can be repossessed by or returned to the supplier\.$/);
});
