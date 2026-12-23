// CORE Care card on file: corexteriors.ca/plan/<code>
//
// A plan is a KV record (plan:<code>) made from a signed quote by the watcher on Luke's Mac. The client
// opens the page, agrees, and saves a card on Stripe's own page; nothing is charged then. Monthly billing
// starts once the first visit has a date (the 1st of that month). Stripe is the truth for what was paid:
// syncPlan reads it each time, so no extra webhook events are needed. Routes live in api/payment.js.
const crypto = require('crypto');

const SITE = 'https://corexteriors.ca';
const HST_NO = '745847632 RT0001';
const key = (code) => `plan:${code}`;
const refKey = (ref) => `planref:${ref}`;
const clip = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const oops = (status, message) => Object.assign(new Error(message), { status });
const validCode = (code) => /^[a-z2-9]{12}$/.test(String(code || ''));
const idOf = (x) => (typeof x === 'string' ? x : (x && x.id) || '');

function newCode() {
    const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0/o/1/l/i
    return Array.from({ length: 12 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
}

function stripeClient() {
    const k = (process.env.STRIPE_SECRET_KEY || '').trim();
    if (!k) throw oops(500, 'Stripe not configured.');
    const Stripe = require('stripe'); // loaded here so the rules can be tested without the package
    return new Stripe(k);
}

function cents(v, what) {
    const n = Math.round(Number(v) * 100);
    if (v === null || v === '' || !Number.isFinite(n) || n < 0 || n > 1000000) throw oops(400, `Bad ${what}.`);
    return n;
}

const torontoDay = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
const ymd = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(v)) ? String(v) : '');

/** The 1st of the month of the first visit, or today if that has passed. `at` is 14:00 UTC, mid-morning in London. */
function firstCharge(firstVisit, now = new Date()) {
    const at = new Date(`${firstVisit.slice(0, 7)}-01T14:00:00Z`);
    return at > now ? { day: firstVisit.slice(0, 7) + '-01', at: Math.floor(at / 1000) } : { day: torontoDay(now), at: 'now' };
}

// ── Making one (worker only) ─────────────────────────────────────────────────
async function createPlan(kv, input) {
    const ref = clip(input.ref, 80);
    if (!ref) throw oops(400, 'A signed quote id is required.');
    const had = await kv.get(refKey(ref));
    const old = had && await kv.get(key(had));
    if (old && old.status !== 'void') return old;
    const email = clip(input.email, 200).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw oops(400, 'A valid client email is required.');
    const monthlyCents = cents(input.monthly, 'monthly price');
    const totalCents = cents(input.monthlyTotal, 'monthly total');
    const hstCents = totalCents - monthlyCents;
    if (monthlyCents < 100 || Math.abs(hstCents - monthlyCents * 0.13) > 1.5) throw oops(400, 'The monthly price and its total do not match 13% HST.');
    const lines = (Array.isArray(input.lines) ? input.lines : []).slice(0, 8)
        .map((l) => ({ title: clip(l.title, 120), detail: clip(l.detail, 240) })).filter((l) => l.title);
    if (!lines.length) throw oops(400, 'The plan has no services.');
    let code = newCode();
    while (await kv.get(key(code))) code = newCode();
    const plan = {
        code, ref, status: 'open', clientName: clip(input.clientName, 120), email, quoteNo: clip(input.quoteNo, 40), lines,
        monthlyCents, hstCents, totalCents, creditCents: cents(input.depositCredit || 0, 'deposit credit'),
        createdAt: new Date().toISOString(),
    };
    await kv.set(key(code), plan);
    await kv.set(refKey(ref), code);
    return plan;
}

async function getPlan(kv, code) {
    return validCode(code) ? kv.get(key(code)) : null;
}

async function voidPlan(kv, code) {
    return locked(kv, code, async (plan) => {
        if (plan.status === 'void') return;
        if (plan.scheduleId) throw oops(409, 'Billing is already set up. End it in the Stripe dashboard.');
        if (plan.sessionId) await stripeClient().checkout.sessions.expire(plan.sessionId).catch(() => {});
        plan.status = 'void';
    });
}

// ── What each side may see ───────────────────────────────────────────────────
// The client's page: first name only, no email, no Stripe ids.
function publicView(p) {
    return {
        status: p.status, firstName: p.clientName.split(/\s+/)[0] || '', quoteNo: p.quoteNo, lines: p.lines,
        monthly: p.monthlyCents / 100, hst: p.hstCents / 100, total: p.totalCents / 100,
        credit: p.creditCents / 100, startsOn: p.startsOn || null, endsOn: p.endsOn || null, card: p.card || null,
    };
}

function workerView(p) {
    return {
        ...publicView(p), code: p.code, url: `${SITE}/plan/${p.code}`, cardSavedAt: p.cardSavedAt || null, agreedAt: p.agreedAt || null,
        creditedAt: p.creditedAt || null, payments: p.payments || [], owing: p.owing || null, endedAt: p.endedAt || null,
        termEndsOn: p.termEndsOn || null, renewedFor: p.renewedFor || null,
    };
}

// ── One change at a time per plan ────────────────────────────────────────────
// The page, the webhook and the watcher can all arrive together. Stripe idempotency keys stop doubles
// even if a lock runs out.
async function locked(kv, code, fn) {
    if (!validCode(code)) return null;
    const lock = `planlock:${code}`;
    const mine = crypto.randomUUID();
    if (!(await kv.set(lock, mine, { nx: true, ex: 45 }))) throw oops(409, 'This plan is being updated. Please try again in a moment.');
    try {
        const plan = await kv.get(key(code));
        if (!plan) return null;
        try {
            await fn(plan);
        } finally {
            // Keep whatever Stripe already did, even if a later step failed.
            plan.updatedAt = new Date().toISOString();
            await kv.set(key(code), plan);
        }
        return plan;
    } finally {
        if ((await kv.get(lock)) === mine) await kv.del(lock);
    }
}

// ── Client: save or replace the card ─────────────────────────────────────────
async function startCardSetup(kv, code, agreed) {
    let url = '';
    const plan = await locked(kv, code, async (p) => {
        const stripe = stripeClient();
        if (p.sessionId && await finishSetup(stripe, p)) await readStripe(stripe, p);
        const replacing = p.status === 'past_due';
        if (p.status === 'void' || p.status === 'ended') throw oops(410, 'This plan is no longer active.');
        if (p.status !== 'open' && !replacing) throw oops(409, 'Your card is already saved. Thank you!');
        if (!replacing && agreed !== true) throw oops(400, 'Please tick the box to agree first.');
        if (p.sessionId) await stripe.checkout.sessions.expire(p.sessionId).catch(() => {});
        if (!p.customerId) {
            const c = await stripe.customers.create({ email: p.email, name: p.clientName || undefined, metadata: { planCode: p.code, quoteNo: p.quoteNo } }, { idempotencyKey: `plan-customer-${p.code}` });
            p.customerId = c.id;
        }
        const dollars = `$${(p.totalCents / 100).toFixed(2)}`;
        const session = await stripe.checkout.sessions.create({
            mode: 'setup',
            payment_method_types: ['card'],
            customer: p.customerId,
            client_reference_id: p.code,
            metadata: { planCode: p.code },
            setup_intent_data: { metadata: { planCode: p.code }, description: `CORE Care card on file${p.quoteNo ? ` (${p.quoteNo})` : ''}` },
            custom_text: { submit: { message: replacing
                ? `This card replaces the one on file, and we'll use it for the ${dollars} payment that didn't go through.`
                : `Nothing is charged today. Your CORE Care plan is ${dollars} a month, HST included, starting the 1st of the month of your first visit.` } },
            success_url: `${SITE}/plan/${p.code}?saved=1`,
            cancel_url: `${SITE}/plan/${p.code}`,
        });
        p.sessionId = session.id;
        if (!replacing) p.agreedAt = new Date().toISOString();
        url = session.url;
    });
    if (!plan) throw oops(404, 'This plan link was not found.');
    return url;
}

/** Records the card from a finished Stripe page. Returns true when something changed. */
async function finishSetup(stripe, p) {
    const session = await stripe.checkout.sessions.retrieve(p.sessionId, { expand: ['setup_intent.payment_method'] });
    const si = session.setup_intent;
    if (session.status !== 'complete' || !si || si.status !== 'succeeded' || !si.payment_method) return false;
    const pm = si.payment_method;
    const pmId = idOf(pm);
    await stripe.customers.update(p.customerId, { invoice_settings: { default_payment_method: pmId } });
    if (p.subscriptionId) await stripe.subscriptions.update(p.subscriptionId, { default_payment_method: pmId });
    if (p.owing && p.owing.invoiceId) {
        // They replaced the card to settle this one. A second refusal just leaves it owing.
        await stripe.invoices.pay(p.owing.invoiceId, { payment_method: pmId }).catch((err) => console.error('CORE Care retry:', err.message));
    }
    p.card = pm.card ? { brand: pm.card.brand, last4: pm.card.last4 } : null;
    p.cardSavedAt = p.cardSavedAt || new Date().toISOString();
    if (p.status === 'open') p.status = 'saved';
    p.sessionId = '';
    return true;
}

// ── Billing ──────────────────────────────────────────────────────────────────
async function startBilling(stripe, p, firstVisit) {
    const start = firstCharge(firstVisit);
    if (p.scheduleId) {
        // The visit moved before the first charge: move the start with it. Once billing has begun it stays.
        if (p.status !== 'scheduled' || p.startsOn === start.day) return;
        const s = await stripe.subscriptionSchedules.retrieve(p.scheduleId);
        if (s.status !== 'not_started') return;
        await stripe.subscriptionSchedules.cancel(p.scheduleId);
        p.scheduleId = '';
        p.status = 'saved';
    }
    const tag = `${p.code}-${p.starts || 0}`;
    const names = p.lines.map((l) => l.title).join(' + ');
    const product = async (kind, name) => (await stripe.products.create({ name: clip(name, 240), metadata: { planCode: p.code } }, { idempotencyKey: `plan-product-${kind}-${p.code}` })).id;
    const item = async (kind, name, amount) => ({ quantity: 1, price_data: { currency: 'cad', product: await product(kind, name), unit_amount: amount, recurring: { interval: 'month' } } });
    const schedule = await stripe.subscriptionSchedules.create({
        customer: p.customerId,
        start_date: start.at,
        end_behavior: 'cancel', // opt-in renewal (Luke 2026-12-18): no yes, billing stops at 12 months
        metadata: { planCode: p.code },
        phases: [{
            items: [await item('care', names, p.monthlyCents), await item('hst', `HST 13% (${HST_NO})`, p.hstCents)],
            duration: { interval: 'month', interval_count: 12 },
            proration_behavior: 'none',
            metadata: { planCode: p.code, quoteNo: p.quoteNo },
        }],
    }, { idempotencyKey: `plan-schedule-${tag}-${start.day}` });
    p.starts = (p.starts || 0) + 1;
    p.scheduleId = schedule.id;
    p.startsOn = start.day;
    p.status = 'scheduled';
}

/**
 * Renewal is opt-in (Luke 2026-12-18). Every schedule ends billing at the end of its last 12-month phase
 * ('cancel'), including any made before this rule. `renewFor` is the renewal date the CRM recorded the client's
 * yes for; only that adds another 12 months, only once, and only when it is the date this schedule ends.
 */
async function keepOptIn(stripe, p, renewFor) {
    if (!p.scheduleId) return;
    let s = await stripe.subscriptionSchedules.retrieve(p.scheduleId);
    if (!['not_started', 'active'].includes(s.status)) return;
    if (s.end_behavior !== 'cancel') s = await stripe.subscriptionSchedules.update(p.scheduleId, { end_behavior: 'cancel' });
    const last = s.phases[s.phases.length - 1];
    p.termEndsOn = torontoDay(new Date(last.end_date * 1000));
    const day = ymd(renewFor);
    if (!day || p.renewedFor === day || Math.abs(Date.parse(day) - Date.parse(p.termEndsOn)) > 4 * 86400000) return;
    const phase = (ph) => ({
        items: ph.items.map((i) => ({ price: idOf(i.price), quantity: i.quantity || 1 })),
        start_date: ph.start_date, end_date: ph.end_date, proration_behavior: 'none', metadata: ph.metadata || {},
    });
    s = await stripe.subscriptionSchedules.update(p.scheduleId, {
        end_behavior: 'cancel',
        proration_behavior: 'none',
        phases: [...s.phases.filter((ph) => ph.end_date * 1000 > Date.now()).map(phase), {
            items: last.items.map((i) => ({ price: idOf(i.price), quantity: i.quantity || 1 })),
            duration: { interval: 'month', interval_count: 12 },
            proration_behavior: 'none',
            metadata: { ...(last.metadata || {}), renewedFor: day },
        }],
    }, { idempotencyKey: `plan-renew-${p.code}-${day}` });
    p.renewedFor = day;
    p.termEndsOn = torontoDay(new Date(s.phases[s.phases.length - 1].end_date * 1000));
}

/** Status, payments and anything owing, straight from Stripe. */
async function readStripe(stripe, p) {
    if (!p.scheduleId) return;
    if (!p.subscriptionId) {
        const s = await stripe.subscriptionSchedules.retrieve(p.scheduleId);
        p.subscriptionId = idOf(s.subscription) || idOf(s.released_subscription);
        if (!p.subscriptionId) {
            if (s.status === 'canceled') { p.status = 'ended'; p.endedAt = p.endedAt || new Date().toISOString(); }
            return;
        }
    }
    const sub = await stripe.subscriptions.retrieve(p.subscriptionId);
    const invoices = (await stripe.invoices.list({ subscription: p.subscriptionId, limit: 100 })).data;
    p.payments = invoices.filter((i) => i.status === 'paid')
        .map((i) => ({ id: i.id, at: new Date(((i.status_transitions && i.status_transitions.paid_at) || i.created) * 1000).toISOString(), total: i.total / 100, charged: i.amount_paid / 100 }))
        .sort((a, b) => a.at.localeCompare(b.at));
    const open = invoices.filter((i) => i.status === 'open' && i.attempt_count > 0).sort((a, b) => a.created - b.created)[0];
    p.owing = open ? { invoiceId: open.id, amount: open.amount_remaining / 100, since: new Date(open.created * 1000).toISOString() } : null;
    const endsAt = sub.cancel_at || (sub.cancel_at_period_end && sub.items.data[0].current_period_end) || 0;
    p.endsOn = endsAt ? torontoDay(new Date(endsAt * 1000)) : null;
    if (['canceled', 'incomplete_expired'].includes(sub.status)) {
        p.status = 'ended';
        p.endedAt = new Date((sub.ended_at || sub.canceled_at || Date.now() / 1000) * 1000).toISOString();
    } else p.status = open || ['past_due', 'unpaid', 'incomplete'].includes(sub.status) ? 'past_due' : 'active';
}

/**
 * The watcher's call, every 10 minutes per live plan. `want` is what the CRM knows: the first visit's date,
 * and whether the deposit is in. The credit goes on before the first bill, and only ever once.
 */
async function syncPlan(kv, code, want = {}) {
    return locked(kv, code, async (p) => {
        if (['void', 'ended'].includes(p.status)) return;
        const stripe = stripeClient();
        if (p.sessionId) await finishSetup(stripe, p);
        if (p.status === 'open') return;
        if (want.depositPaid === true && !p.creditedAt && p.creditCents > 0) {
            await stripe.customers.createBalanceTransaction(p.customerId, { amount: -p.creditCents, currency: 'cad', description: 'CORE Care deposit' }, { idempotencyKey: `plan-credit-${p.code}` });
            p.creditedAt = new Date().toISOString();
        }
        const visit = ymd(want.firstVisit);
        await readStripe(stripe, p);
        if (visit && p.status !== 'ended') await startBilling(stripe, p, visit);
        if (p.status !== 'ended') await keepOptIn(stripe, p, want.renewFor);
    });
}

/** The page's own check: picks the saved card up at once instead of waiting for the webhook. */
async function viewPlan(kv, code) {
    let plan = await getPlan(kv, code);
    if (!plan) return null;
    if (plan.sessionId) {
        try {
            plan = await onCardSaved(kv, code) || plan;
        } catch (err) {
            if (err.status !== 409) console.error('CORE Care page check:', err.message);
        }
    }
    return publicView(plan);
}

async function onCardSaved(kv, code) {
    return locked(kv, code, async (p) => {
        const stripe = stripeClient();
        if (p.sessionId && await finishSetup(stripe, p)) await readStripe(stripe, p);
    });
}

module.exports = { keepOptIn, createPlan, getPlan, voidPlan, startCardSetup, syncPlan, viewPlan, onCardSaved, workerView, firstCharge };
