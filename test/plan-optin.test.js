// node --test test/plan-optin.test.js
// CORE Care renewal is opt-in (Luke 2026-12-18): billing never carries on past 12 months without a recorded yes.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { keepOptIn } = require('../api/_plan.js');

const T = (d) => Math.floor(Date.parse(`${d}T14:00:00Z`) / 1000);
function fakeStripe(schedule) {
    const calls = [];
    return {
        calls,
        subscriptionSchedules: {
            retrieve: async () => JSON.parse(JSON.stringify(schedule)),
            update: async (id, body, opts) => {
                calls.push({ id, body, opts });
                if (body.end_behavior) schedule.end_behavior = body.end_behavior;
                if (body.phases) schedule.phases = body.phases.map((ph, i) => ({ ...ph, end_date: ph.end_date || T(i ? '2029-04-01' : '2028-04-01'), start_date: ph.start_date || T('2028-04-01') }));
                return JSON.parse(JSON.stringify(schedule));
            },
        },
    };
}
const schedule = (extra = {}) => ({
    status: 'active', end_behavior: 'cancel',
    phases: [{ start_date: T('2027-04-01'), end_date: T('2028-04-01'), items: [{ price: { id: 'price_care' }, quantity: 1 }, { price: 'price_hst', quantity: 1 }], metadata: { planCode: 'x' } }],
    ...extra,
});

test('new schedules end billing at 12 months', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'api', '_plan.js'), 'utf8');
    assert.match(src, /end_behavior: 'cancel'/);
    assert.doesNotMatch(src, /end_behavior: 'release'/);
});

test('an older schedule set to carry on is switched to end at 12 months', async () => {
    const stripe = fakeStripe(schedule({ end_behavior: 'release' }));
    const p = { code: 'x', scheduleId: 'sub_sched_1' };
    await keepOptIn(stripe, p, '');
    assert.deepStrictEqual(stripe.calls.map((c) => c.body), [{ end_behavior: 'cancel' }]);
    assert.strictEqual(p.termEndsOn, '2028-04-01');
    assert.strictEqual(p.renewedFor, undefined);
});

test('no yes: nothing is extended', async () => {
    for (const renewFor of ['', null, undefined, 'soon']) {
        const stripe = fakeStripe(schedule());
        const p = { code: 'x', scheduleId: 's' };
        await keepOptIn(stripe, p, renewFor);
        assert.strictEqual(stripe.calls.length, 0);
    }
});

test('a yes for another date is ignored', async () => {
    const stripe = fakeStripe(schedule());
    await keepOptIn(stripe, { code: 'x', scheduleId: 's' }, '2029-04-01');
    assert.strictEqual(stripe.calls.length, 0);
});

test('a yes for this term adds one more 12 months, once, still ending by itself', async () => {
    const stripe = fakeStripe(schedule());
    const p = { code: 'x', scheduleId: 's' };
    await keepOptIn(stripe, p, '2028-04-01');
    assert.strictEqual(stripe.calls.length, 1);
    const { body, opts } = stripe.calls[0];
    assert.strictEqual(body.end_behavior, 'cancel');
    assert.strictEqual(body.phases.length, 2);
    assert.deepStrictEqual(body.phases[1].items, [{ price: 'price_care', quantity: 1 }, { price: 'price_hst', quantity: 1 }]);
    assert.deepStrictEqual(body.phases[1].duration, { interval: 'month', interval_count: 12 });
    assert.strictEqual(body.phases[0].start_date, T('2027-04-01'));
    assert.strictEqual(opts.idempotencyKey, 'plan-renew-x-2028-04-01');
    assert.strictEqual(p.renewedFor, '2028-04-01');
    assert.strictEqual(p.termEndsOn, '2029-04-01');
    await keepOptIn(stripe, p, '2028-04-01');
    assert.strictEqual(stripe.calls.length, 1);
});

test('an ended schedule is left alone', async () => {
    const stripe = fakeStripe(schedule({ status: 'canceled' }));
    await keepOptIn(stripe, { code: 'x', scheduleId: 's' }, '2028-04-01');
    assert.strictEqual(stripe.calls.length, 0);
});
