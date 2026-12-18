// The cooling-off statement Ontario requires on a direct agreement (one a rep signs with a client away from
// our office, e.g. at their house): O. Reg. 17/05 s. 35 (2) under the Consumer Protection Act, 2002. It must be
// in at least 10 pt with a 12 pt bold heading, on page 1 or with a 12 pt bold note on page 1 saying where it is.
// _estimatePdf.js puts it on its own last page and notes that on page 1.
//
// Checked word for word on 2026-12-18 against the e-Laws consolidation of O. Reg. 17/05 in force from
// June 10, 2026 (https://www.ontario.ca/laws/regulation/050017, Word copy at /laws/docs/050017_e.doc), s. 35 (2).
// Only change: e-Laws' double spaces after full stops are single here. s. 35 (3) is for goods, so it isn't
// needed: we only sell services. Re-check if the regulation is amended. Plain ASCII: the PDF fonts take Latin-1.
const CPA_RIGHTS_HEADING = 'Your Rights under the Consumer Protection Act, 2002';

const CPA_RIGHTS = [
    'You may cancel this agreement at any time during the period that ends ten (10) days after the day you receive a written copy of the agreement. You do not need to give the supplier a reason for cancelling during this 10-day period.',
    'If the supplier does not make delivery within 30 days after the delivery date specified in this agreement or if the supplier does not begin performance of his, her or its obligations within 30 days after the commencement date specified in this agreement, you may cancel this agreement at any time before delivery or commencement of performance. You lose the right to cancel if, after the 30-day period has expired, you agree to accept delivery or authorize commencement of performance.',
    'If the delivery date or commencement date is not specified in this agreement and the supplier does not deliver or commence performance within 30 days after the date this agreement is entered into, you may cancel this agreement at any time before delivery or commencement of performance. You lose the right to cancel if, after the 30-day period has expired, you agree to accept delivery or authorize commencement of performance.',
    'In addition, there are other grounds that allow you to cancel this agreement. You may also have other rights, duties and remedies at law. For more information, you may contact the Ministry of Consumer and Business Services.',
    'To cancel this agreement, you must give notice of cancellation to the supplier, at the address set out in the agreement, by any means that allows you to prove the date on which you gave notice. If no address is set out in the agreement, use any address of the supplier that is on record with the Government of Ontario or the Government of Canada or is known by you.',
    'If you cancel this agreement, the supplier has fifteen (15) days to refund any payment you have made and return to you all goods delivered under a trade-in arrangement (or refund an amount equal to the trade-in allowance).',
    'However, if you cancel this agreement after having solicited the goods or services from the supplier and having requested that delivery be made or performance be commenced within ten (10) days after the date this agreement is entered into, the supplier is entitled to reasonable compensation for the goods and services that you received before the earlier of the 11th day after the date this agreement was entered into and the date on which you gave notice of cancellation to the supplier, except goods that can be repossessed by or returned to the supplier.',
];

module.exports = { CPA_RIGHTS_HEADING, CPA_RIGHTS };
