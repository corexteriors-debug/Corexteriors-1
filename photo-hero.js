(function () {
    var d = document.getElementById('quoteDialog'), f = document.getElementById('quoteForm');
    if (!d || !d.showModal) return;
    document.querySelectorAll('#openQuote, a[href="#quoteFormContainer"]').forEach(function (b) {
        b.addEventListener('click', function (e) { e.preventDefault(); d.showModal(); });
    });
    document.getElementById('closeQuote').addEventListener('click', function () { d.close(); });
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    // script.js resets the form only after the request has gone through
    f.addEventListener('reset', function () { d.close(); });
})();

// Email-only quote pop-up. Covers and blurs the page, and scrolling is locked until it's closed with the X (or Esc).
// Closing it hides it for 7 days. Once someone sends a request, here or in the full form, it stays away for a year.
(function () {
    var pop = document.getElementById('emailPop');
    if (!pop || !pop.showModal) return;
    var KEY = 'coreEmailPopUntil', DAY = 864e5, sent = false, scrolling = false;
    var form = pop.querySelector('form'), send = form.querySelector('button'), title = pop.querySelector('h2'),
        error = pop.querySelector('.email-pop-error'), done = pop.querySelector('.email-pop-done'),
        dialog = document.getElementById('quoteDialog'), quoteForm = document.getElementById('quoteForm'),
        offer = window.coreSeasonOffer; // season-offer.js. Without it, the wording in the page stays.

    if (offer) {
        title.textContent = offer.percent + '% off ' + offer.service + ' this ' + offer.season + '.';
        form.querySelector('label').textContent = 'Drop your email and our crew will get you a quote with ' + offer.percent + '% off.';
        send.textContent = 'Get my ' + offer.percent + '% off';
        var ends = document.createElement('p');
        ends.className = 'email-pop-ends';
        ends.textContent = 'Offer ends ' + offer.ends + '.';
        form.appendChild(ends);
    }

    function hiddenUntil() { try { return Number(localStorage.getItem(KEY)) || 0; } catch (e) { return 0; } }
    function remember(days) { try { localStorage.setItem(KEY, String(Date.now() + days * DAY)); } catch (e) { /* private browsing */ } }
    // Only the visitor's own scrolling opens it, not a refresh or a menu link moving the page
    function byHand(e) { if (e.type !== 'keydown' || /^(ArrowDown|PageDown|End| )$/.test(e.key)) scrolling = true; }
    ['wheel', 'touchmove', 'keydown'].forEach(function (n) { document.addEventListener(n, byHand, { passive: true }); });
    document.addEventListener('click', function () { scrolling = false; }, true);

    function onScroll() {
        if (sent || hiddenUntil() > Date.now()) return window.removeEventListener('scroll', onScroll);
        if (!scrolling || window.scrollY < 120 || (dialog && dialog.open)) return;
        window.removeEventListener('scroll', onScroll);
        pop.showModal();
        pop.focus(); // not the X (it would get a ring) or the email box (it would open the phone's keyboard)
    }
    window.addEventListener('scroll', onScroll, { passive: true });

    pop.querySelector('.email-pop-close').addEventListener('click', function () { pop.close(); });
    pop.addEventListener('close', function () { remember(sent ? 365 : 7); });
    // script.js resets the full form only after that request has gone through
    if (quoteForm) quoteForm.addEventListener('reset', function () { sent = true; remember(365); });

    form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var label = send.textContent;
        error.hidden = true;
        send.disabled = true;
        send.textContent = 'Sending...';
        try {
            var r = await fetch('/api/contact', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind: 'email-quote', email: form.email.value.trim(), page: pop.dataset.page, offer: offer ? offer.season : '', website: form.website.value })
            });
            var result = await r.json();
            if (!r.ok || !result.success) throw new Error(result.error || 'Failed');
        } catch (err) {
            console.error('Email quote request failed:', err);
            error.hidden = false;
            send.disabled = false;
            send.textContent = label;
            return;
        }
        sent = true;
        remember(365);
        form.hidden = true;
        title.textContent = "We've got it from here.";
        done.textContent = "Watch your inbox. We'll email you for the details" + (offer ? ' and take ' + offer.percent + '% off your ' + offer.service + ' quote.' : '.');
        setTimeout(function () { pop.close(); }, 5000);
        if (typeof gtag === 'function') gtag('event', 'generate_lead', { form_name: 'email_popup', form_location: pop.dataset.page });
        if (typeof fbq === 'function') fbq('track', 'Lead', { content_name: 'email_popup', content_category: pop.dataset.page });
    });
})();
