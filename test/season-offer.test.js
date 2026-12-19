// node --test test/season-offer.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { seasonFor, offerFor } = require('../season-offer.js');
const seasonal = require('../seasonal.js');

const noon = (md) => new Date(`2027-${md}T17:00:00Z`);

test('each offer runs on its own dates, with none between the snow offer and spring', () => {
    const days = { '01-01': 'winter', '02-15': 'winter', '02-16': null, '03-19': null, '03-20': 'spring', '06-20': 'spring', '06-21': 'summer', '09-21': 'summer', '09-22': 'fall', '11-30': 'fall', '12-01': 'winter', '12-31': 'winter' };
    for (const [md, season] of Object.entries(days)) assert.equal(seasonFor(noon(md)), season, md);
});

test("the offers are the ones Luke set, and each ends on the day it says", () => {
    const want = { fall: [20, 'gutter cleaning'], winter: [10, 'snow clearing'], spring: [20, 'window cleaning'], summer: [10, 'interlock'] };
    for (const [season, [percent, service]] of Object.entries(want)) {
        const o = offerFor(season), last = new Date(`${o.ends} 2027 17:00 UTC`);
        assert.deepEqual([o.percent, o.service], [percent, service]);
        assert.equal(seasonFor(last), season);
        assert.notEqual(seasonFor(new Date(+last + 864e5)), season);
    }
    for (const bad of [null, '', 'canada', 'constructor', '__proto__']) assert.equal(offerFor(bad), null);
});

test('the snow and leaves match the offer, except after the snow offer ends', () => {
    for (let d = +noon('01-01'); d < +noon('12-31'); d += 864e5) {
        const look = seasonal.seasonFor(new Date(d));
        const gap = d >= +noon('02-16') && d < +noon('03-20');
        if (look === 'winter' || look === 'fall') assert.equal(seasonFor(new Date(d)), gap ? null : look);
    }
});
