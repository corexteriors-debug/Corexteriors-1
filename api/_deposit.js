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

module.exports = { depositOf, depositSentence };
