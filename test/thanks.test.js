const test = require('node:test');
const assert = require('node:assert/strict');
const { thanksMail, visitPlan } = require('../api/_thanks');

const offerUrl = 'https://corexteriors.ca/care-offer?t=abc123abc123abc123abc123abc123abc123';

test('a CORE Care request gets a short founder note and an accept button, with no phone promises', () => {
    const mail = thanksMail({
        name: 'Sarah Chen',
        source: 'care.html',
        serviceList: ['core-care', 'window', 'gutters', 'snow'],
        visits: 'Not sure, recommend one',
        optional: false,
        offerUrl,
    });
    assert.equal(mail.care, true);
    assert.equal(mail.optional, false);
    assert.equal(mail.visit, false);
    assert.ok(mail.lines.length <= 4);
    assert.match(mail.text, /I'm glad you did/);
    assert.match(mail.text, /written plan within 24 hours/);
    assert.match(mail.text, /reply with the address or a photo/);
    assert.match(mail.text, /call me at 519-712-1431/);
    assert.match(mail.text, /Your first month is on us\. It only counts once you accept it\. No card, and nothing starts\./);
    assert.match(mail.text, /Accept my first month: https:\/\/corexteriors\.ca\/care-offer/);
    assert.match(mail.html, /Accept my first month/);
    assert.match(mail.html, /care-offer\?t=/);
    assert.doesNotMatch(mail.text, /phone, and email/);
    assert.doesNotMatch(mail.text, /give you a call/);
    assert.doesNotMatch(mail.text, /\$1,000/);
    assert.doesNotMatch(mail.html, /\$1,000|PS /);
    assert.doesNotMatch(mail.text, /come by/);
    assert.doesNotMatch(mail.subject, /FREE|!{2,}|Request #/i);
});

test('the seasons picked are named in the thanks, and a normal home is not promised a visit', () => {
    const mail = thanksMail({
        name: 'Sarah Chen',
        source: 'care.html',
        serviceList: ['core-care', 'window', 'gutters', 'washing'],
        visits: 'Spring and fall',
        home: '',
        address: '12 King Street',
        notes: 'Gate code is on the side door',
        optional: true,
        offerUrl,
    });
    assert.equal(mail.visit, false);
    assert.match(mail.text, /trusting us with the windows and the gutters in the spring and the fall/);
    assert.match(mail.text, /12 King Street/);
    assert.match(mail.text, /Thank you for the note/);
    assert.doesNotMatch(mail.text, /Gate code/);
    assert.doesNotMatch(mail.text, /the snow/);
    assert.doesNotMatch(mail.text, /washing/i);
    assert.doesNotMatch(mail.text, /come by/);
    assert.match(mail.text, /reply with a photo of the windows and the gutters/);
});

test('a large or unusual home gets one short visit line', () => {
    assert.equal(visitPlan('Large / 3+ storeys').visit, true);
    assert.equal(visitPlan('Cottage / other').visit, true);
    assert.equal(visitPlan('').line, '');
    const mail = thanksMail({
        name: 'Sarah Chen',
        source: 'care.html',
        serviceList: ['core-care', 'snow'],
        visits: 'Every season',
        home: 'Large / 3+ storeys',
        optional: true,
        offerUrl,
    });
    assert.equal(mail.visit, true);
    assert.match(mail.text, /the snow through every season/);
    assert.match(mail.text, /If it helps to see the place first, I'll come by\./);
    assert.match(mail.text, /photo of the driveway/);
});

test('a normal quote thank-you stays a founder note and does not offer the CORE Care month', () => {
    const mail = thanksMail({
        name: 'Justin Bardawill',
        serviceLabel: 'Gutter Cleaning',
        source: 'index.html',
        serviceList: ['gutters'],
    });
    assert.equal(mail.care, false);
    assert.match(mail.text, /Gutter Cleaning/);
    assert.match(mail.text, /PS If a call is easier/);
    assert.doesNotMatch(mail.text, /first month/i);
    assert.doesNotMatch(mail.html, /Accept my first month/);
});

test('thank-you HTML escapes the name, the address, and the offer link', () => {
    const care = thanksMail({
        name: '<script>alert(1)</script>',
        source: 'care.html',
        serviceList: ['core-care', 'window'],
        address: '<img src=x onerror=alert(1)>',
        optional: true,
        offerUrl: 'https://corexteriors.ca/care-offer?t=abc"><script>alert(1)</script>',
    });
    assert.match(care.html, /Hi &lt;script&gt;/);
    assert.doesNotMatch(care.html, /<script>/);
    assert.match(care.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(care.html, /href="https:\/\/corexteriors\.ca\/care-offer\?t=abc">/);
});
