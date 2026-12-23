// Cookie notice and off switch. Loads before Google Analytics, the Meta Pixel and the Nextdoor Pixel on every page that has them,
// so turning cookies off stops them from the next line on, and keeps them off on later visits.
(function () {
    var KEY = 'coreCookies', GA = 'G-E2LSN9ENFB';
    function choice() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
    function stop() {
        window['ga-disable-' + GA] = true;
        if (window.fbq && window.fbq.callMethod) window.fbq('consent', 'revoke');
        window.fbq = window.ndp = function () {};   // the Meta and Nextdoor code skip loading when these already exist
        document.cookie.split(';').forEach(function (c) {
            var name = c.split('=')[0].trim();
            if (!/^(_ga|_gid|_gcl|_fb|ndp|_ndp)/.test(name)) return;
            var gone = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/', host = location.hostname.replace(/^www\./, '');
            document.cookie = gone;
            document.cookie = gone + '; domain=.' + host;
        });
    }
    if (choice() === 'off') stop();

    function choose(value) {
        try { localStorage.setItem(KEY, value); } catch (e) { /* private browsing */ }
        if (value === 'off') stop();
        var note = document.getElementById('cookieNote');
        if (note) note.remove();
        show();
    }
    function show() {
        var state = document.getElementById('cookieState');
        if (state) state.textContent = choice() === 'off' ? 'Cookies are off in this browser.' : 'Cookies are on in this browser.';
    }
    document.addEventListener('DOMContentLoaded', function () {
        show();
        document.querySelectorAll('[data-cookies]').forEach(function (b) {
            b.addEventListener('click', function () { choose(b.dataset.cookies); if (b.dataset.cookies === 'on') location.reload(); });
        });
        if (choice()) return;
        var css = document.createElement('style');
        css.textContent = '#cookieNote{position:fixed;z-index:1000;right:16px;bottom:16px;display:flex;align-items:center;gap:14px;max-width:min(560px,calc(100vw - 32px));padding:10px 10px 10px 18px;border-radius:14px;background:#fff;color:#17191c;box-shadow:0 8px 30px rgba(0,8,20,.28);font:400 14px/1.4 Inter,sans-serif}' +
            '#cookieNote p{margin:0}#cookieNote a{color:inherit;text-decoration:underline}#cookieNote div{display:flex;gap:6px;flex:none}' +
            '#cookieNote button{height:44px;padding:0 14px;border:1px solid #001228;border-radius:10px;background:#fff;color:#001228;font:600 14px/1 Inter,sans-serif;cursor:pointer}#cookieNote button:last-child{background:#001228;color:#fff}' +
            '@media(max-width:768px){#cookieNote{left:12px;right:12px;bottom:' + (document.querySelector('.sticky-cta') ? 84 : 12) + 'px;max-width:none;gap:10px;padding-left:14px;font-size:13px}#cookieNote button{padding:0 11px}}' +
            '@media(max-width:768px) and (max-height:700px){#cookieNote{bottom:4px}}';   // small phones: over the Call bar, so the page's own button stays clear
        document.head.appendChild(css);
        var note = document.createElement('section');
        note.id = 'cookieNote';
        note.setAttribute('aria-label', 'Cookies');
        note.innerHTML = '<p>We use cookies to measure visits and show our ads. <a href="/privacy-policy#cookies">Details</a></p><div><button type="button">Turn off</button><button type="button">OK</button></div>';
        var b = note.querySelectorAll('button');
        b[0].addEventListener('click', function () { choose('off'); });
        b[1].addEventListener('click', function () { choose('on'); });
        document.body.appendChild(note);
    });
})();
