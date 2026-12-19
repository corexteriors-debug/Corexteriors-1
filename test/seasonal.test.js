const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { seasonFor } = require('../seasonal.js');
const root = path.join(__dirname, '..');

test('each season starts and ends on the right day, London time', () => {
    const noon = (d) => seasonFor(new Date(d + 'T17:00:00Z'));
    const days = { '2026-11-30': 'fall', '2026-12-01': 'winter', '2027-01-01': 'winter', '2027-03-19': 'winter', '2027-03-20': null, '2027-05-31': null, '2027-06-01': null, '2027-06-27': null, '2027-06-28': 'canada', '2027-07-01': 'canada', '2027-07-02': 'canada', '2027-07-03': null, '2027-09-21': null, '2027-09-22': 'fall' };
    for (const [d, s] of Object.entries(days)) assert.equal(noon(d), s, d);
    assert.equal(seasonFor(new Date('2026-12-01T03:00:00Z')), 'fall', 'still Nov 30 in London');
});

test('on the public pages only, never on payment, plan, legal or staff pages', () => {
    const has = (f) => fs.readFileSync(path.join(root, f), 'utf8').includes('/seasonal.js?v=');
    for (const f of ['index.html', 'commercial.html', 'contact.html', 'gallery.html', 'blog.html', 'winter-services.html']) assert.ok(has(f), f);
    for (const f of ['pay.html', 'plan.html', 'review.html', 'privacy-policy.html', 'terms-of-service.html', 'admin.html', 'sales.html']) assert.ok(!has(f), f);
});

test('it can never hold up a page: no drawing loop, no scroll handler, starts after load', () => {
    const js = fs.readFileSync(path.join(root, 'seasonal.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    for (const bad of ['requestAnimationFrame', 'setInterval', 'getContext', "addEventListener('scroll'", 'clientWidth', 'getBoundingClientRect', 'filter:', 'box-shadow']) assert.ok(!js.includes(bad), bad);
    assert.ok(js.includes("addEventListener('load', whenIdle)"));
});
