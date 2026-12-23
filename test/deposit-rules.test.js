// node --test test/deposit-rules.test.js
const test = require('node:test');
const assert = require('node:assert');
const { depositFromLines, leadDeposit } = require('../deposit-rules.js');

test('relevel is 40% of the price with HST', () => {
    const d = leadDeposit({ services: [{ name: 'Interlock – Driveway: relevel 500 sqft', price: '$4,300.00' }], total: '$4,859.00' });
    assert.deepStrictEqual(d, { amount: 1943.6, why: '40% of the relevel' });
});

test('new hardscape is 50%', () => {
    assert.strictEqual(depositFromLines([{ name: 'New patio install', price: 1000 }], 1130).amount, 565);
});

test('other one-time jobs need no deposit, not 25%', () => {
    for (const name of ['Window Cleaning – 20 Windows', 'Gutter Cleaning', 'Siding Soft Wash – 2 storey', 'Interlock – Driveway: poly sand 400 sqft']) {
        assert.strictEqual(depositFromLines([{ name, price: 500 }], 565).amount, 0, name);
    }
});

test('mixed job: only the relevel share, after the discount', () => {
    // 3000 relevel + 1000 windows, $400 discount → total (3600 × 1.13) = 4068; relevel share 3/4
    const d = depositFromLines([{ name: 'Interlock – Back patio: Relevel', price: '$3,000.00' }, { name: 'Window Cleaning', price: '$1,000.00' }], '$4,068.00');
    assert.strictEqual(d.amount, 1220.4);
});

test('relevel job minimum counts with the relevel', () => {
    const d = depositFromLines([{ name: 'Interlock – Walk: relevel 60 sqft', price: 600 }, { name: 'Interlock – job minimum charge', price: 900 }], 1695);
    assert.strictEqual(d.amount, 678);
});

test('CORE Care and unclear interlock leave it for Luke', () => {
    assert.strictEqual(depositFromLines([{ name: 'CORE Care Preferred', price: 1200 }], 1356).amount, null);
    assert.strictEqual(depositFromLines([{ name: 'Interlock work', price: 1200 }], 1356).amount, null);
    assert.strictEqual(depositFromLines([], 1356).amount, null);
});

test('the deposit the rep page worked out wins', () => {
    const d = leadDeposit({ deposit: { amount: 150, why: 'the $150 CORE Care minimum' }, services: [{ name: 'CORE Care', price: 900 }], total: '$1,017.00' });
    assert.deepStrictEqual(d, { amount: 150, why: 'the $150 CORE Care minimum' });
    assert.strictEqual(leadDeposit({ deposit: { amount: null }, services: [{ name: 'Gutter Cleaning', price: 200 }], total: '226' }).amount, 0);
});

test('an admin sale with only a service name', () => {
    assert.strictEqual(leadDeposit({ serviceType: 'Driveway relevel', subtotal: '$2,000.00', total: '$2,260.00' }).amount, 904);
});
