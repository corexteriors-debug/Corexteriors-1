// "How did we do? Rate us" stars at the foot of every client email the portal sends.
// Same rule as the agents' scripts/tools/lib/rating.mjs (Luke, 2026-11-26): the 5th star goes
// straight to the Google review page; 1-4 go to corexteriors.ca/review?s=N, which asks for private
// feedback first (and still offers the Google link). c = lead id, q = estimate/invoice number.

const GOOGLE_REVIEW = 'https://g.page/r/Cd4lmTyS9JZ7EAI/review';
const REVIEW_PAGE = 'https://corexteriors.ca/review';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function ratingHtml({ leadId = '', estimateNumber = '' } = {}) {
    const params = new URLSearchParams();
    if (leadId) params.set('c', String(leadId));
    if (estimateNumber) params.set('q', String(estimateNumber));
    const qs = params.toString();
    const base = `${REVIEW_PAGE}?${qs}${qs ? '&' : ''}`;
    const star = (n) =>
        `<a href="${esc(n === 5 ? GOOGLE_REVIEW : `${base}s=${n}`)}" title="${n} star${n === 1 ? '' : 's'}" style="color:#C9A84C;text-decoration:none;font-size:30px;line-height:1;padding:0 3px;">&#9733;</a>`;
    return [
        '<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:22px;border-top:1px solid #e3e6ec;padding-top:14px;">',
        '<tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;color:#002147;padding-bottom:4px;">How did we do? Rate us:</td></tr>',
        `<tr><td style="font-family:Arial,Helvetica,sans-serif;">${[1, 2, 3, 4, 5].map(star).join('')}</td></tr>`,
        '</table>',
    ].join('\n');
}

module.exports = { ratingHtml, GOOGLE_REVIEW, REVIEW_PAGE };
