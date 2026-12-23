// Founder thank-you after a website quote or CORE Care request.
// Greg LaVecchia / Bloom notes: thank the person properly, write as the founder,
// treat the request like it matters, and sound grateful and specific.
// Not Bloom's promo voice, not a status receipt, and not a stack of short lines.
// CORE Care is windows, gutters, and snow. The first month is on us only after they accept it.

const LOGO = 'https://pub-0c3adb3379354c6ca30653364ff800d8.r2.dev/logo-wordmark-new.png';
const NAVY = '#1B3A6B';
const GOLD = '#C9A84C';
const LIGHT = '#EEF1F7';

const SERVICE_WORDS = {
    window: 'the windows',
    gutters: 'the gutters',
    snow: 'the snow',
};

function esc(value) {
    return String(value || '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

function firstName(name) {
    const part = String(name || '').trim().split(/\s+/)[0] || '';
    return part.slice(0, 40);
}

function isCare({ source, serviceList }) {
    if (String(source || '') === 'care.html') return true;
    return Array.isArray(serviceList) && serviceList.includes('core-care');
}

function careServices(serviceList) {
    const list = Array.isArray(serviceList) ? serviceList : [];
    return ['window', 'gutters', 'snow'].filter((key) => list.includes(key));
}

function joinWords(words) {
    if (words.length <= 1) return words[0] || '';
    if (words.length === 2) return `${words[0]} and ${words[1]}`;
    return `${words.slice(0, -1).join(', ')}, and ${words[words.length - 1]}`;
}

function visitPlan(home) {
    const kind = String(home || '').trim();
    if (kind === 'Large / 3+ storeys' || kind === 'Cottage / other') {
        return { visit: true, line: "If it helps to see the place first, I'll come by." };
    }
    return { visit: false, line: '' };
}

function photoAsk(services, address) {
    const want = services.length ? services : ['window', 'gutters', 'snow'];
    const bits = [];
    if (want.includes('window')) bits.push('the windows');
    if (want.includes('gutters')) bits.push('the gutters');
    if (want.includes('snow')) bits.push('the driveway');
    const photos = joinWords(bits);
    const what = String(address || '').trim() ? `a photo of ${photos}` : `the address or a photo of ${photos}`;
    return `If it's easy, just reply with ${what}, or call me at 519-712-1431 if that's simpler.`;
}

function careSelection({ optional, serviceList, home, visits, address, notes }) {
    const engaged = optional === true || optional === 'true' || optional === 1;
    if (!engaged) {
        return { optional: false, services: [], home: '', visits: '', address: '', notes: '' };
    }
    return {
        optional: true,
        services: careServices(serviceList),
        home: String(home || '').trim(),
        visits: String(visits || '').trim(),
        address: String(address || '').trim().slice(0, 120),
        notes: String(notes || '').trim(),
    };
}

function rhythmWords(visits) {
    const rhythm = String(visits || '').trim();
    if (rhythm === 'Once a year') return 'once a year';
    if (rhythm === 'Spring and fall') return 'in the spring and the fall';
    if (rhythm === 'Every season') return 'through every season';
    return '';
}

// At most three short paragraphs before the offer: thanks, the plan, and one easy next step.
function careLines(selection) {
    const picked = selection.optional ? selection.services : [];
    const services = picked.length
        ? joinWords(picked.map((key) => SERVICE_WORDS[key]))
        : 'the windows, the gutters, and the snow';
    const when = selection.optional ? rhythmWords(selection.visits) : '';
    let thanks = `Thank you for reaching out about CORE Care. I'm glad you did, and I appreciate you trusting us with ${services}${when ? ` ${when}` : ''}.`;
    if (selection.optional && selection.notes) thanks += ' Thank you for the note, too.';
    const plan = "I'll go through it myself and email you a written plan within 24 hours, with the visits, the price, and the terms in one place. There's no card to put down, and nothing starts until you've read it and signed.";
    const next = selection.optional ? visitPlan(selection.home) : { visit: false, line: '' };
    const address = selection.optional ? selection.address : '';
    const ask = `${address ? `I've got the address at ${address}. ` : ''}${photoAsk(picked, address)}`;
    return {
        visit: next.visit,
        lines: [thanks, plan, next.line ? `${next.line} ${ask}` : ask],
    };
}

const OFFER_LINE = 'It only counts once you accept it. No card, and nothing starts.';

function thanksCopy(input) {
    const first = firstName(input.name) || 'there';
    const care = isCare(input);
    if (care) {
        const selection = careSelection(input);
        const next = careLines(selection);
        return {
            care: true,
            visit: next.visit,
            optional: selection.optional,
            subject: `Thanks for reaching out, ${first}`,
            preheader: 'Thank you for reaching out. Your written plan comes within 24 hours.',
            greeting: `Hi ${first},`,
            lines: next.lines,
            offerTitle: 'Your first month is on us',
            offerBody: OFFER_LINE,
            offerAction: 'Accept my first month',
            offerUrl: String(input.offerUrl || '').trim(),
            ps: '',
            close: 'Talk soon,',
        };
    }
    const service = String(input.serviceLabel || '').trim();
    const asked = service && service !== 'Not specified'
        ? `Thank you for getting in touch about ${service}. I'm glad you reached out, and I appreciate you thinking of us.`
        : "Thank you for getting in touch. I'm glad you reached out, and I appreciate you thinking of us.";
    return {
        care: false,
        visit: false,
        optional: false,
        subject: `Thanks for reaching out, ${first}`,
        preheader: 'I’ve got your request and I’ll send a written quote within 24 hours.',
        greeting: `Hi ${first},`,
        lines: [
            asked,
            "I've got your request. I'll look it over and email you a written quote within 24 hours.",
            "If it's easy, reply with a photo of the area. It helps me quote the job properly.",
        ],
        offerTitle: '',
        offerBody: '',
        offerAction: '',
        offerUrl: '',
        ps: "If a call is easier, I'm at 519-712-1431.",
        close: 'Talk soon,',
    };
}

function thanksText(copy) {
    const offer = copy.offerTitle
        ? ['', `${copy.offerTitle}. ${copy.offerBody}`, copy.offerUrl ? `Accept my first month: ${copy.offerUrl}` : '']
        : [];
    return [
        copy.greeting,
        '',
        ...copy.lines.flatMap((line, i) => (i ? ['', line] : [line])),
        ...(copy.offerTitle ? [''] : []),
        ...offer.filter(Boolean),
        '',
        copy.close,
        'Luke',
        'Core Exteriors Ltd.',
        '519-712-1431',
        copy.ps ? '' : null,
        copy.ps ? `PS ${copy.ps}` : null,
        'corexteriors.ca',
    ].filter((line) => line !== null).join('\n');
}

function thanksHtml(copy) {
    const paras = copy.lines.map((line) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#222222">${esc(line)}</p>`).join('');
    const button = copy.offerUrl ? `
                    <p style="margin:16px 0 0">
                      <a href="${esc(copy.offerUrl)}" style="display:inline-block;background:${GOLD};color:${NAVY};text-decoration:none;font-weight:700;font-size:15px;padding:12px 18px;border-radius:4px">${esc(copy.offerAction)}</a>
                    </p>` : '';
    const offer = copy.offerTitle ? `
          <tr>
            <td style="padding:4px 28px 8px">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${NAVY};border-top:4px solid ${GOLD}">
                <tr>
                  <td style="padding:16px 18px">
                    <p style="margin:0 0 6px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:${GOLD};font-weight:700">${esc(copy.offerTitle)}</p>
                    <p style="margin:0;font-size:15px;line-height:1.6;color:#ffffff">${esc(copy.offerBody)}</p>
                    ${button}
                  </td>
                </tr>
              </table>
            </td>
          </tr>` : '';
    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:${LIGHT}">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(copy.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${LIGHT}">
    <tr>
      <td align="center" style="padding:24px 12px">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff">
          <tr><td style="height:6px;background:${GOLD};font-size:0;line-height:0">&nbsp;</td></tr>
          <tr>
            <td align="center" style="background:#ffffff;padding:22px 24px 10px">
              <img src="${LOGO}" width="240" alt="Core Exteriors" style="display:block;margin:0 auto;width:240px;max-width:240px;height:auto;border:0">
            </td>
          </tr>
          <tr>
            <td align="center" style="background:${NAVY};padding:12px 24px">
              <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:${GOLD}">Premium cleaning. Professional service.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 8px;font-family:Arial,Helvetica,sans-serif">
              <p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#222222">${esc(copy.greeting)}</p>
              ${paras}
            </td>
          </tr>
          ${offer}
          <tr>
            <td style="padding:12px 28px 8px;font-family:Arial,Helvetica,sans-serif">
              <p style="margin:0;font-size:16px;line-height:1.65;color:${NAVY}">${esc(copy.close)}<br>Luke<br>Core Exteriors Ltd.<br><a href="tel:519-712-1431" style="color:${NAVY};text-decoration:none">519-712-1431</a></p>
            </td>
          </tr>
          ${copy.ps ? `<tr>
            <td style="padding:8px 28px 28px;font-family:Arial,Helvetica,sans-serif">
              <p style="margin:0;font-size:15px;line-height:1.6;color:#444444">PS ${esc(copy.ps)}</p>
            </td>
          </tr>` : '<tr><td style="height:20px;font-size:0;line-height:0">&nbsp;</td></tr>'}
          <tr>
            <td style="background:${NAVY};padding:16px 24px;text-align:center;font-family:Arial,Helvetica,sans-serif">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#ffffff">Core Exteriors Ltd. · 203 Cambridge Street, London, Ontario<br><a href="https://corexteriors.ca" style="color:${GOLD};text-decoration:none">corexteriors.ca</a></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function thanksMail(input) {
    const copy = thanksCopy(input);
    return {
        subject: copy.subject,
        text: thanksText(copy),
        html: thanksHtml(copy),
        care: copy.care,
        visit: copy.visit,
        optional: copy.optional,
        lines: copy.lines,
        offerUrl: copy.offerUrl,
    };
}

module.exports = {
    esc, firstName, isCare, visitPlan, careSelection, careLines, thanksCopy, thanksText, thanksHtml, thanksMail, LOGO, OFFER_LINE,
};
