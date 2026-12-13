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

// The CORE Care term, word for word as on the quote brochure and the signing page. Empty when no line is a plan.
function planSentence(est) {
    const plan = ((est && Array.isArray(est.services) && est.services) || []).some(l => /core care/i.test((l && l.name) || ''));
    return plan ? 'CORE Care is a 12-month plan, billed monthly to a card on file. If you end it early, you pay the regular price for visits already done, less what you\'ve paid. Your CORE Care deposit comes off your first payments. The plan renews for another 12 months at the same price unless you tell us not to before then.' : '';
}

module.exports = { depositOf, depositSentence, planSentence };
