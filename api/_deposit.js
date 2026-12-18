// The deposit wording on estimates and payment emails. sales.html works the amount out (depositDue) and
// sends it as estimate.deposit = { amount, why }. amount null, or no deposit at all (an estimate made in
// the admin page), means nobody has worked it out yet.
function depositOf(est) {
    const d = est && est.deposit;
    if (!d || d.amount === null || d.amount === undefined || !Number.isFinite(Number(d.amount))) return null;
    return { amount: Math.max(0, Math.round(Number(d.amount) * 100) / 100), why: String(d.why || '').replace(/[<>&]/g, '').slice(0, 120) };
}

const dollars = n => '$' + n.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function depositSentence(est) {
    const d = depositOf(est);
    if (!d) return 'If your job needs a deposit, we will confirm the amount with you before we book.';
    if (d.amount === 0) return 'No deposit is needed to book this job.';
    return `A deposit of ${dollars(d.amount)}${d.why ? ` (${d.why})` : ''} confirms your booking.`;
}

// The CORE Care terms, word for word as on the quote email and PDF (core-exteriors-agents scripts/tools/lib/
// care-terms.mjs), the signing page (sign_link api/sign.js) and sales.html's email text. Change them together.
// Luke 2026-12-17: we promise the renewal notice 30 to 90 days ahead and a 10-day cooling-off on every plan.
// Luke 2026-12-18: renewal is opt-in. Only a yes renews; no yes, the plan ends at 12 months (api/_plan.js).
const CARE_TERMS = 'CORE Care is a 12-month plan, billed monthly to a card on file from the 1st of the month of your first visit. '
    + 'Nothing is charged when you save your card, and your CORE Care deposit comes off your first payments. '
    + 'If you end it early, you pay the regular price for visits already done, less what you\'ve paid. '
    + '30 to 90 days before the 12 months are up, we\'ll email you a renewal notice with next year\'s visits and price. '
    + 'The plan only renews if you reply yes. If you don\'t, it ends at 12 months and billing stops. '
    + 'You can cancel for any reason within 10 days of getting your signed copy and get back what you\'ve paid, less a fair price for any visit you asked us to do in those 10 days. '
    + 'None of this limits your rights under Ontario\'s Consumer Protection Act.';

// Empty when no line is a plan.
function planSentence(est) {
    const plan = ((est && Array.isArray(est.services) && est.services) || []).some(l => /core care/i.test((l && l.name) || ''));
    return plan ? CARE_TERMS : '';
}

module.exports = { CARE_TERMS, depositOf, depositSentence, planSentence };
