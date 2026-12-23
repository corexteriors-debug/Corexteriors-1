// First-month CORE Care offer. The month is held only after the client clicks accept.
// Accepting asks for the address and a good time to reach them; a phone number and a
// property note are optional (the Care form itself only collects name and email).
const crypto = require('crypto');

const OFFER_TTL = 60 * 60 * 24 * 30;
const CALL_TIMES = ['Morning', 'Afternoon', 'Evening', 'Anytime'];

function clean(value, max) {
    return String(value || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function offerKey(token) {
    return `careoffer:${token}`;
}

async function createCareOffer(kv, { leadId, name, email, phone, address }) {
    const token = crypto.randomBytes(18).toString('hex');
    const offer = {
        token,
        leadId: clean(leadId, 80),
        name: clean(name, 120),
        email: clean(email, 160),
        phone: clean(phone, 40),
        address: clean(address, 160),
        createdAt: new Date().toISOString(),
        claimedAt: '',
        callTime: '',
        note: '',
    };
    await kv.set(offerKey(token), offer, { ex: OFFER_TTL });
    return offer;
}

async function readCareOffer(kv, token) {
    const id = String(token || '').replace(/[^a-f0-9]/g, '').slice(0, 48);
    if (id.length < 16) return null;
    const offer = await kv.get(offerKey(id));
    return offer && offer.token === id ? offer : null;
}

function publicOffer(offer) {
    return {
        firstName: clean(offer.name, 120).split(' ')[0] || '',
        address: offer.address || '',
        hasPhone: Boolean(offer.phone),
        claimed: Boolean(offer.claimedAt),
    };
}

async function claimCareOffer(kv, token, details) {
    const offer = await readCareOffer(kv, token);
    if (!offer) return { error: 'This offer link is no longer valid.', status: 404 };
    const address = clean(details.address, 160) || offer.address;
    const callTime = CALL_TIMES.includes(details.callTime) ? details.callTime : '';
    const note = clean(details.note, 500);
    const phone = clean(details.phone, 40);
    if (!address) return { error: 'Please add the property address.', status: 400 };
    if (!callTime) return { error: 'Please pick a good time to reach you.', status: 400 };
    const claimed = {
        ...offer,
        phone: offer.phone || phone,
        address,
        callTime,
        note,
        claimedAt: offer.claimedAt || new Date().toISOString(),
    };
    await kv.set(offerKey(offer.token), claimed, { ex: OFFER_TTL });
    if (offer.leadId) {
        const key = `ql:${offer.leadId}`;
        const lead = await kv.get(key);
        if (lead && typeof lead === 'object') {
            const extra = [
                'Accepted the CORE Care first month.',
                `Address: ${address}`,
                phone ? `Phone: ${phone}` : '',
                `Best time to reach: ${callTime}`,
                note ? `Property note: ${note}` : '',
            ].filter(Boolean).join('\n');
            await kv.set(key, {
                ...lead,
                phone: lead.phone || phone,
                address: lead.address || address,
                notes: [lead.notes, extra].filter(Boolean).join('\n\n'),
            });
        }
    }
    return { offer: claimed, already: Boolean(offer.claimedAt) };
}

module.exports = { createCareOffer, readCareOffer, publicOffer, claimCareOffer, CALL_TIMES };
