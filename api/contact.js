const nodemailer = require('nodemailer');
const { kv } = require('@vercel/kv');
const { offerFor } = require('../season-offer.js');

async function saveLeadToCrm({ name, email, phone, address, serviceLabel, message, company, source, commercial }) {
    // Website submissions are raw, unqualified inquiries — they land in the
    // Sales Leads tab (quick-leads) for a rep to call and qualify, same storage
    // Facebook Ads leads use, not directly in the Sales tab's estimate/job records.
    const lead = {
        id: `ql_web_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        name: name || '',
        address: address || '',
        phone: phone || '',
        email: email || '',
        salesRep: '',
        estimateNumber: '',
        source: company || commercial ? 'Website (Commercial)' : 'Website (Residential)',
        campaign: '',
        adName: source || '', // which page/form this came from (e.g. 'contact.html')
        callStatus: 'New',
        company: company || '',
        services: [],
        serviceType: serviceLabel || '',
        subtotal: '',
        hst: '',
        total: '',
        discount: 0,
        bundleDiscount: 0,
        estimatedValue: '',
        visitDate: '',
        saleDate: '',
        saleTime: '',
        paymentStatus: 'Unpaid',
        paymentMethod: '',
        paymentAmount: 0,
        notes: message || '',
        jobDetails: null,
        survey: {},
        legal: {},
        hasSignature: false,
        status: 'New',
        drafts: [],
        createdAt: new Date().toISOString(),
    };

    await kv.set(`ql:${lead.id}`, lead);
    const leadIds = (await kv.get('ql_ids')) || [];
    leadIds.unshift(lead.id);
    await kv.set('ql_ids', leadIds);

    return lead;
}

// Review page feedback → the lead it belongs to. The review link carries the quote number
// (?q=CE 20261124 123), which both Sales (lead:) and Leads (ql:, incl. agent drafts) records keep.
const sameQuote = (a, b) => String(a || '').replace(/\s+/g, ' ').trim().toUpperCase() === b;

async function findLeadByQuote(quote) {
    const q = String(quote || '').replace(/\s+/g, ' ').trim().toUpperCase();
    if (!q) return null;
    for (const [prefix, idsKey] of [['lead', 'lead_ids'], ['ql', 'ql_ids']]) {
        const ids = (await kv.get(idsKey)) || [];
        for (let i = 0; i < ids.length; i += 100) {
            const keys = ids.slice(i, i + 100).map((id) => `${prefix}:${id}`);
            const rows = await kv.mget(...keys);
            const hit = rows.findIndex((r) => r && (sameQuote(r.estimateNumber, q)
                || (Array.isArray(r.drafts) && r.drafts.some((d) => d && sameQuote(d.estimateNumber, q)))));
            if (hit >= 0) return { key: keys[hit], record: rows[hit] };
        }
    }
    return null;
}

async function saveFeedbackToCrm(fb) {
    const entry = {
        id: `fb_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        stars: fb.stars, message: fb.message, name: fb.name, ref: fb.ref, quote: fb.quote,
        at: new Date().toISOString(),
    };
    const match = await findLeadByQuote(fb.quote);
    let client = '';
    if (match) {
        const rec = match.record;
        client = rec.clientName || rec.name || '';
        rec.reviews = [entry, ...(Array.isArray(rec.reviews) ? rec.reviews : [])].slice(0, 10);
        rec.updatedAt = entry.at;
        await kv.set(match.key, rec);
    }
    // Every rating, matched or not, for the admin Overview list.
    const all = (await kv.get('review_feedback')) || [];
    all.unshift({ ...entry, leadKey: match ? match.key : '', client });
    await kv.set('review_feedback', all.slice(0, 300));
    return match ? { key: match.key, client } : null;
}

// The email-only pop-up on the home and commercial pages. No confirmation goes to the visitor:
// this lands in our inbox as a "New Quote Request" and the sales agent drafts the reply for Luke.
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const isEmail = (s) => s.length <= 254 && /^[^\s@<>"(),:;\\[\]]+@[^\s@<>"(),:;\\[\]]+\.[a-z0-9-]{2,}$/i.test(s);

async function handleEmailQuote(req, res) {
    // People never see this field. Bots fill it in.
    if (String(req.body.website || '').trim()) return res.status(200).json({ success: true });

    const email = String(req.body.email || '').trim();
    if (!isEmail(email)) return res.status(400).json({ error: 'A valid email is required' });

    const commercial = req.body.page === 'commercial';
    const page = commercial ? 'commercial page' : 'home page';
    const offer = offerFor(String(req.body.offer || ''));
    const promised = offer ? ` The pop-up offered them ${offer.percent}% off ${offer.service} (ends ${offer.ends}), so take it off if that's what they book.` : '';
    const note = `Left only their email in the pop-up on the ${page}, so there is no name, phone, address or service yet. Ask what they need and for the property address.${promised}`;

    // Save first so the request isn't lost even if the email fails. The email stands in for the name.
    try {
        await saveLeadToCrm({ name: email, email, serviceLabel: 'Not given', message: note, source: `email pop-up (${page})`, commercial });
    } catch (crmError) {
        console.error('Failed to save email-only lead to CRM:', crmError);
    }

    const gmailUser = process.env.GMAIL_USER || 'corexteriors@gmail.com';
    const gmailPass = process.env.GMAIL_APP_PASSWORD;
    if (!gmailPass) {
        console.error('GMAIL_APP_PASSWORD not configured');
        return res.status(500).json({ error: 'Email service not configured' });
    }

    const rows = [
        ['Email', email], ['Message', note],
        ['When', new Date().toLocaleString('en-CA', { timeZone: 'America/Toronto' })],
    ];
    try {
        await nodemailer.createTransport({ service: 'gmail', auth: { user: gmailUser, pass: gmailPass } }).sendMail({
            from: `"Core Exteriors Website" <${gmailUser}>`,
            to: gmailUser,
            replyTo: email,
            subject: `🔔 New Quote Request — ${email} (email only)`,
            text: rows.map(([k, v]) => `${k}: ${v}`).join('\n'),
            html: `<table style="font-family:Arial,sans-serif;font-size:14px;color:#333;border-collapse:collapse">${rows
                .map(([k, v]) => `<tr><td style="padding:6px 16px 6px 0;color:#666;vertical-align:top"><strong>${k}</strong></td><td style="padding:6px 0">${escapeHtml(v)}</td></tr>`)
                .join('')}</table>`,
        });
        return res.status(200).json({ success: true });
    } catch (err) {
        console.error('Email-only quote request failed:', err);
        return res.status(500).json({ error: 'Failed to send. Please try again.' });
    }
}

module.exports = async (req, res) => {
    // CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.status(200).end();

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    if (req.body && req.body.kind === 'email-quote') return handleEmailQuote(req, res);

    // Review page (review.html): star rating + private feedback for Luke. Lives here because the
    // project is at the 12-function limit. The agents' watcher reads this email into the CRM.
    if (req.body && req.body.kind === 'feedback') {
        try {
            const stars = Math.round(Number(req.body.stars));
            if (!(stars >= 1 && stars <= 5)) return res.status(400).json({ error: 'stars must be 1-5' });
            const ref = String(req.body.ref || '').replace(/[^\w-]/g, '').slice(0, 40);
            const fbName = String(req.body.name || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
            const fbMessage = String(req.body.message || '').trim().slice(0, 3000);
            const quote = String(req.body.quote || '').replace(/[^\w -]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
            // Save to the CRM first so the rating isn't lost even if email fails.
            let saved = null, saveFailed = false;
            try {
                saved = await saveFeedbackToCrm({ stars, ref, quote, name: fbName, message: fbMessage });
            } catch (crmError) {
                saveFailed = true;
                console.error('Failed to save feedback to CRM:', crmError);
            }
            const gmailUser = process.env.GMAIL_USER || 'corexteriors@gmail.com';
            const gmailPass = process.env.GMAIL_APP_PASSWORD;
            if (!gmailPass) return res.status(500).json({ error: 'Email service not configured' });
            const transporter = nodemailer.createTransport({ service: 'gmail', auth: { user: gmailUser, pass: gmailPass } });
            await transporter.sendMail({
                from: `"Core Exteriors Reviews" <${gmailUser}>`,
                to: gmailUser,
                subject: `Customer feedback — ${stars} star${stars === 1 ? '' : 's'}${ref ? ` — ${ref}` : ''}`,
                text: [
                    `Stars: ${stars}`,
                    `Ref: ${ref || '(none)'}`,
                    `Name: ${fbName || '(not given)'}`,
                    `Quote: ${quote || '(none)'}`,
                    `Website CRM: ${saved ? `saved on ${saved.client || 'the lead'} (${saved.key.startsWith('lead:') ? 'Sales' : 'Leads'} tab)` : saveFailed ? 'save failed' : 'no matching lead (listed on the Overview tab)'}`,
                    `When: ${new Date().toLocaleString('en-CA', { timeZone: 'America/Toronto' })}`,
                    stars === 5 ? 'Was shown the Google review link.' : 'Feedback:',
                    fbMessage,
                ].join('\n'),
            });
            return res.status(200).json({ success: true });
        } catch (err) {
            console.error('Feedback email failed:', err);
            return res.status(500).json({ error: 'Could not send feedback' });
        }
    }

    try {
        const { name, email, phone, address, service, message, company, source } = req.body;

        if (!name || !email || !phone) {
            return res.status(400).json({ error: 'Name, email, and phone are required' });
        }

        const serviceLabels = {
            'deck-building': 'Deck Building',
            'fence': 'Fence Building',
            'hardscaping': 'Hardscaping',
            'interlock': 'Interlock & Driveways',
            'driveway-sealing': 'Driveway Sealing',
            'deck-restoration': 'Deck Restoration',
            'exterior-painting': 'Exterior Painting',
            'graffiti': 'Graffiti Removal',
            'roof-cleaning': 'Roof Cleaning',
            'pressure-washing': 'Pressure Washing',
            'siding': 'Siding Wash',
            'window': 'Window Cleaning',
            'gutters': 'Gutter Cleaning',
            'gutter-guards': 'Gutter Guards',
            'lawn': 'Lawn Care and Landscaping',
            'leaf-removal': 'Leaf Removal and Fall Cleanup',
            'spring-refresh': 'Spring Property Refresh',
            'snow': 'Snow Clearing and Salting',
            'washing': 'Pressure & Soft Washing',
            'windows-gutters': 'Windows & Gutters',
            'decks-fences': 'Decks & Fences',
            'lawn-seasonal': 'Lawn Care & Yard Cleanups',
            'core-care': 'CORE Care plan (12-month)',
            'other': 'Other / Not sure'
        };
        const serviceList = (Array.isArray(service) ? service : String(service || '').split(','))
            .map(s => String(s).trim()).filter(Boolean);
        const serviceLabel = serviceList.map(s => serviceLabels[s] || s).join(', ') || 'Not specified';
        const now = new Date().toLocaleString('en-CA', { timeZone: 'America/Toronto' });

        // Save to CRM first so the inquiry isn't lost even if email fails
        try {
            await saveLeadToCrm({ name, email, phone, address, serviceLabel, message, company, source });
        } catch (crmError) {
            console.error('Failed to save lead to CRM:', crmError);
        }

        const gmailUser = process.env.GMAIL_USER || 'corexteriors@gmail.com';
        const gmailPass = process.env.GMAIL_APP_PASSWORD;

        if (!gmailPass) {
            console.error('GMAIL_APP_PASSWORD not configured');
            return res.status(500).json({ error: 'Email service not configured' });
        }

        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: { user: gmailUser, pass: gmailPass }
        });

        // 1. Email to Core Exteriors team — new lead notification
        await transporter.sendMail({
            from: `"Core Exteriors Website" <${gmailUser}>`,
            to: gmailUser,
            replyTo: email,
            subject: `🔔 New Quote Request — ${name}`,
            html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#333">
  <div style="background:#0a1628;padding:24px 32px;border-radius:12px 12px 0 0">
    <h1 style="color:#fff;margin:0;font-size:22px">New Lead from Website</h1>
    <p style="color:#8899aa;margin:6px 0 0;font-size:13px">${now}</p>
  </div>
  <div style="padding:28px 32px;background:#fff;border:1px solid #e9ecef;border-top:none">
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      <tr><td style="padding:8px 0;color:#888;width:120px"><strong>Name</strong></td><td style="padding:8px 0">${name}</td></tr>
      <tr><td style="padding:8px 0;color:#888"><strong>Email</strong></td><td style="padding:8px 0"><a href="mailto:${email}">${email}</a></td></tr>
      <tr><td style="padding:8px 0;color:#888"><strong>Phone</strong></td><td style="padding:8px 0"><a href="tel:${phone}">${phone}</a></td></tr>
      <tr><td style="padding:8px 0;color:#888"><strong>Address</strong></td><td style="padding:8px 0">${address || 'Not provided'}</td></tr>
      <tr><td style="padding:8px 0;color:#888"><strong>Service</strong></td><td style="padding:8px 0">${serviceLabel}</td></tr>
      ${message ? `<tr><td style="padding:8px 0;color:#888;vertical-align:top"><strong>Message</strong></td><td style="padding:8px 0">${message.replace(/\n/g, '<br>')}</td></tr>` : ''}
    </table>
  </div>
  <div style="background:#0a1628;padding:14px 32px;border-radius:0 0 12px 12px;text-align:center">
    <p style="color:#8899aa;font-size:11px;margin:0">Core Exteriors · corexteriors.ca</p>
  </div>
</div>`
        });

        // 2. Confirmation email to the customer
        await transporter.sendMail({
            from: `"Core Exteriors" <${gmailUser}>`,
            to: email,
            subject: `Thanks for reaching out, ${name.split(' ')[0]}! — Core Exteriors`,
            html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#333">
  <div style="background:#0a1628;padding:24px 32px;border-radius:12px 12px 0 0">
    <h1 style="color:#fff;margin:0;font-size:22px">Core Exteriors</h1>
    <p style="color:#8899aa;margin:6px 0 0;font-size:13px">Professional Exterior Services — London, Ontario</p>
  </div>
  <div style="padding:28px 32px;background:#f8f9fa;border:1px solid #e9ecef;border-top:none">
    <p style="font-size:16px">Hi <strong>${name.split(' ')[0]}</strong>,</p>
    <p>Thank you for your interest in our <strong>${serviceLabel}</strong> services! We've received your request and a member of our team will get back to you within <strong>24 hours</strong> with a detailed quote.</p>
    <div style="background:#fff;border:1px solid #e0e0e0;border-radius:10px;padding:16px;margin:20px 0">
      <p style="margin:0 0 8px;font-size:13px;color:#888"><strong>Your Request Summary</strong></p>
      <p style="margin:4px 0;font-size:14px">📋 <strong>Service:</strong> ${serviceLabel}</p>
      ${address ? `<p style="margin:4px 0;font-size:14px">📍 <strong>Address:</strong> ${address}</p>` : ''}
      ${message ? `<p style="margin:4px 0;font-size:14px">💬 <strong>Details:</strong> ${message}</p>` : ''}
    </div>
    <p>In the meantime, feel free to reach us anytime:</p>
    <ul style="list-style:none;padding:0;font-size:14px;line-height:2">
      <li>📞 <strong><a href="tel:519-712-1431" style="color:#1a2a4a">519-712-1431</a></strong></li>
      <li>📧 <strong><a href="mailto:corexteriors@gmail.com" style="color:#1a2a4a">corexteriors@gmail.com</a></strong></li>
    </ul>
    <p>We look forward to working with you!</p>
    <p style="font-weight:600;color:#1a2a4a;margin-bottom:0">— The Core Exteriors Team</p>
  </div>
  <div style="background:#0a1628;padding:14px 32px;border-radius:0 0 12px 12px;text-align:center">
    <p style="color:#8899aa;font-size:11px;margin:0">203 Cambridge St, London, ON, N6H 1N6 &nbsp;|&nbsp; 519-712-1431 &nbsp;|&nbsp; corexteriors.ca</p>
  </div>
</div>`
        });

        return res.status(200).json({ success: true, message: 'Emails sent successfully' });

    } catch (error) {
        console.error('Contact API error:', error);
        return res.status(500).json({ error: 'Failed to send email. Please try again.' });
    }
};
