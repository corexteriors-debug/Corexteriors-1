// Partner portal (corexteriors.ca/partner): referral partners sign in with their code and PIN to
// see who they sent us and where each job is. Routed from api/quick-leads.js (?kind=partner)
// because the Hobby plan caps us at 12 functions.
//
// The partner list lives on Luke's Mac (core-exteriors-agents, scripts/tools/partners.mjs). Luke
// turns a partner's login on there; the Mac pushes a partner-safe statement (first name + initial,
// city, service, status, reward; never addresses, phones, emails, card ids or job prices) and a
// salted scrypt hash of the PIN. The PIN itself never reaches the website.
//
// Off unless PARTNER_PORTAL=1 is set in Vercel (only Luke turns it on). Nothing here pays anyone.
//
// KV:
//   partner:<CODE>        { code, name, company, terms, totals, referrals, salt, pinHash, syncedAt }
//   partner_codes         [CODE, ...] partners with a login
//   partner_fail:<CODE>   { n, first } failed sign-ins in the last hour (8 locks it for that hour)
//
//   POST ?kind=partner&action=login {code, pin}     public
//   POST ?kind=partner&action=sync {partners, remove}  the Mac worker only (MEASURE_WORKER_SECRET)
const { scryptSync, timingSafeEqual } = require('crypto');

const MAX_FAILS = 8;
const FAIL_WINDOW_MS = 60 * 60 * 1000;
const MAX_REFERRALS = 300;

function cleanRefCode(value) {
    const code = String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return /^[A-Z0-9]{4,12}$/.test(code) ? code : '';
}

const normPin = (pin) => String(pin || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
const text = (v, max) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').slice(0, max);
const amount = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : 0);
const isHex = (v, len) => typeof v === 'string' && v.length === len && /^[0-9a-f]+$/.test(v);

const STATUSES = ['Received', 'Quoted', 'Booked', 'Job done', 'Paid', 'Closed'];

// Only these fields are ever stored, whatever the Mac sends.
function cleanPartner(raw) {
    const code = cleanRefCode(raw && raw.code);
    if (!code || !isHex(raw.salt, 32) || !isHex(raw.pinHash, 64)) return null;
    const t = raw.totals || {};
    return {
        code,
        name: text(raw.name, 120),
        company: text(raw.company, 120),
        terms: text(raw.terms, 80),
        totals: {
            referred: Math.max(0, Math.round(Number(t.referred) || 0)),
            booked: Math.max(0, Math.round(Number(t.booked) || 0)),
            paid: Math.max(0, Math.round(Number(t.paid) || 0)),
            earned: amount(t.earned),
            owing: amount(t.owing),
        },
        referrals: (Array.isArray(raw.referrals) ? raw.referrals : []).slice(0, MAX_REFERRALS).map((r) => ({
            who: text(r && r.who, 60),
            city: text(r && r.city, 60),
            service: text(r && r.service, 80),
            status: STATUSES.includes(r && r.status) ? r.status : 'Received',
            referredAt: /^\d{4}-\d{2}-\d{2}$/.test(String(r && r.referredAt)) ? r.referredAt : '',
            reward: r && r.reward == null ? null : amount(r.reward),
        })),
        salt: raw.salt,
        pinHash: raw.pinHash,
        syncedAt: text(raw.syncedAt, 40) || new Date().toISOString(),
    };
}

function pinMatches(pin, salt, pinHash) {
    const p = normPin(pin);
    if (!p || p.length > 40) return false;
    const got = scryptSync(p, Buffer.from(salt, 'hex'), 32);
    return timingSafeEqual(got, Buffer.from(pinHash, 'hex'));
}

// What the partner's page gets back: everything but the hash.
const view = ({ salt, pinHash, ...rest }) => rest;

async function handlePartner(req, res, { kv, isWorker, now = Date.now() }) {
    if (process.env.PARTNER_PORTAL !== '1') {
        return res.status(503).json({ error: "The partner portal isn't open yet." });
    }
    const action = String((req.query && req.query.action) || '');
    const body = req.body || {};

    if (action === 'sync') {
        if (req.method !== 'POST' || !isWorker(req)) return res.status(401).json({ error: 'Unauthorized' });
        const incoming = (Array.isArray(body.partners) ? body.partners : []).map(cleanPartner).filter(Boolean);
        const remove = (Array.isArray(body.remove) ? body.remove : []).map(cleanRefCode).filter(Boolean);
        const codes = new Set((await kv.get('partner_codes')) || []);
        for (const p of incoming) {
            await kv.set(`partner:${p.code}`, p);
            codes.add(p.code);
        }
        for (const code of remove) {
            if (incoming.some((p) => p.code === code)) continue;
            await kv.del(`partner:${code}`);
            codes.delete(code);
        }
        await kv.set('partner_codes', [...codes]);
        return res.status(200).json({ success: true, synced: incoming.length, removed: remove.length });
    }

    if (action === 'login') {
        if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
        const code = cleanRefCode(body.code);
        const wrong = () => res.status(401).json({ error: 'That code and PIN do not match.' });
        if (!code) return wrong();
        const failKey = `partner_fail:${code}`;
        let fails = (await kv.get(failKey)) || { n: 0, first: now };
        if (now - Number(fails.first) > FAIL_WINDOW_MS) fails = { n: 0, first: now };
        if (fails.n >= MAX_FAILS) return res.status(429).json({ error: 'Too many tries. Try again in an hour, or ask Luke for a new PIN.' });
        const p = await kv.get(`partner:${code}`);
        if (!p || !isHex(p.salt, 32) || !isHex(p.pinHash, 64) || !pinMatches(body.pin, p.salt, p.pinHash)) {
            await kv.set(failKey, { n: fails.n + 1, first: fails.first });
            return wrong();
        }
        if (fails.n) await kv.del(failKey);
        return res.status(200).json({ success: true, partner: view(p) });
    }

    return res.status(400).json({ error: 'Unknown action' });
}

module.exports = { handlePartner, cleanRefCode, cleanPartner };
