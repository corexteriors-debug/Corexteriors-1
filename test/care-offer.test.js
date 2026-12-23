const test = require('node:test');
const assert = require('node:assert/strict');
const { createCareOffer, claimCareOffer, publicOffer, readCareOffer } = require('../api/_careOffer');

function memoryKv() {
    const store = new Map();
    return {
        async set(key, value) { store.set(key, value); },
        async get(key) { return store.has(key) ? store.get(key) : null; },
    };
}

test('the first month is not held until the client accepts and leaves the address and a time', async () => {
    const kv = memoryKv();
    await kv.set('ql:lead1', { id: 'lead1', address: '', phone: '5195550100', notes: 'CORE Care interest' });
    const offer = await createCareOffer(kv, {
        leadId: 'lead1',
        name: 'Sarah Chen',
        email: 'sarah@example.com',
        phone: '5195550100',
        address: '',
    });
    assert.equal(publicOffer(offer).claimed, false);
    assert.equal(publicOffer(offer).hasPhone, true);

    const missing = await claimCareOffer(kv, offer.token, { address: '', callTime: 'Afternoon' });
    assert.equal(missing.status, 400);
    const noTime = await claimCareOffer(kv, offer.token, { address: '12 King Street', callTime: '' });
    assert.equal(noTime.status, 400);

    const claimed = await claimCareOffer(kv, offer.token, {
        address: '12 King Street',
        callTime: 'Afternoon',
        phone: '5195559999',
        note: 'The back gutters overflow',
    });
    assert.equal(claimed.offer.claimedAt.length > 0, true);
    assert.equal(claimed.offer.phone, '5195550100');
    const lead = await kv.get('ql:lead1');
    assert.equal(lead.address, '12 King Street');
    assert.equal(lead.phone, '5195550100');
    assert.match(lead.notes, /Accepted the CORE Care first month/);
    assert.match(lead.notes, /Best time to reach: Afternoon/);
    assert.match(lead.notes, /back gutters overflow/);

    const again = await readCareOffer(kv, offer.token);
    assert.equal(publicOffer(again).claimed, true);
});

test('an offer made without a phone can be claimed with or without one', async () => {
    const kv = memoryKv();
    await kv.set('ql:lead2', { id: 'lead2', address: '', phone: '', notes: '' });
    const offer = await createCareOffer(kv, { leadId: 'lead2', name: 'Ana Ruiz', email: 'ana@example.com', phone: '', address: '' });
    assert.equal(offer.phone, '');
    assert.equal(publicOffer(offer).hasPhone, false);

    const claimed = await claimCareOffer(kv, offer.token, { address: '4 Oak Ave', callTime: 'Evening', phone: ' 519 555 0123 ' });
    assert.equal(claimed.error, undefined);
    assert.equal(claimed.offer.phone, '519 555 0123');
    const lead = await kv.get('ql:lead2');
    assert.equal(lead.phone, '519 555 0123');
    assert.match(lead.notes, /Phone: 519 555 0123/);

    const kv2 = memoryKv();
    const bare = await createCareOffer(kv2, { leadId: '', name: 'Ana Ruiz', email: 'ana@example.com', phone: '', address: '' });
    const ok = await claimCareOffer(kv2, bare.token, { address: '4 Oak Ave', callTime: 'Anytime' });
    assert.equal(ok.error, undefined);
    assert.equal(ok.offer.phone, '');
});
