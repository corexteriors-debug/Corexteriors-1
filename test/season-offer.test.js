// node --test test/season-offer.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { seasonFor, offerFor } = require('../season-offer.js');
const seasonal = require('../seasonal.js');

const noon = (md) => new Date(`2027-${md}T17:00:00Z`);

test('each season runs on its own dates with no gap', () => {
    const days = { '01-01': 'winter', '03-19': 'winter', '03-20': 'spring', '06-20': 'spring', '06-21': 'summer', '09-21': 'summer', '09-22': 'fall', '11-30': 'fall', '12-01': 'winter', '12-31': 'winter' };
    for (const [md, season] of Object.entries(days)) assert.equal(seasonFor(noon(md)), season, md);
});

test("the offers are the ones Luke set, and each ends on its season's last day", () => {
    const want = { fall: [20, 'gutter cleaning'], winter: [10, 'snow clearing'], spring: [20, 'window cleaning'], summer: [10, 'interlock'] };
    for (const [season, [percent, service]] of Object.entries(want)) {
        const o = offerFor(season), last = new Date(`${o.ends} 2027 17:00 UTC`);
        assert.deepEqual([o.percent, o.service], [percent, service]);
        assert.equal(seasonFor(last), season);
        assert.notEqual(seasonFor(new Date(+last + 864e5)), season);
    }
    for (const bad of [null, '', 'canada', 'constructor', '__proto__']) assert.equal(offerFor(bad), null);
});

test('the snow and leaves match the offer', () => {
    for (let d = +noon('01-01'); d < +noon('12-31'); d += 864e5) {
        const look = seasonal.seasonFor(new Date(d));
        if (look === 'winter' || look === 'fall') assert.equal(seasonFor(new Date(d)), look);
    }
});
