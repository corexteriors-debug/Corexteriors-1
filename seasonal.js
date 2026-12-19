// Light seasonal touches on the public pages: snow in winter, leaves in fall, and red maple leaves around Canada Day.
// Nothing the rest of the year.
// Speed comes first: nothing here runs until the page has fully loaded, and then the browser's graphics chip moves the
// pieces by itself (CSS transform animations only). There is no drawing loop and no scroll handler. Keep it that way: the
// first version drew on a canvas every frame and froze the commercial page for seconds while it loaded (2026-12-19).
// Stays off for people who ask their device for less motion, stops past the first screen and while someone fills in a form,
// and has an off switch at the bottom of the page.
// See any season at any time: add ?season=winter, fall or canada to the address.
(function () {
    var OFF_KEY = 'coreSeasonalOff';

    // London's date, whatever clock the visitor's device is on (standard time all year: close enough, and instant)
    function seasonFor(date) {
        var d = new Date(date.getTime() - 5 * 3600e3), md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
        if (md >= 628 && md <= 702) return 'canada';
        if (md >= 1201 || md < 320) return 'winter';
        return md >= 922 ? 'fall' : null;
    }
    if (typeof module !== 'undefined' && module.exports) { module.exports = { seasonFor: seasonFor }; return; }

    // Small pictures, with a soft grey edge so white snow still shows on the white parts of the page
    function svg(body) { return 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-60 -60 120 120">' + body + '</svg>') + '")'; }
    function flake() {
        var d = '';
        for (var i = 0; i < 6; i++) d += '<path transform="rotate(' + i * 60 + ')" d="M0 0V-48M-14-43L0-29L14-43"/>';
        return svg('<g fill="none" stroke-linecap="round"><g stroke="#212529" stroke-opacity=".28" stroke-width="15">' + d + '</g><g stroke="#fff" stroke-width="8">' + d + '</g></g>');
    }
    function dot() { return svg('<circle r="27" fill="#fff" stroke="#212529" stroke-opacity=".28" stroke-width="5"/>'); }
    function leaf(colour) {
        return svg('<path fill="' + colour + '" d="M0-48L9-30L19-35L15-10L28-23L32-15L46-17L40-3L47 3L23 21L26 29L3 25L2 48L-2 48L-3 25L-26 29L-23 21L-47 3L-40-3L-46-17L-32-15L-28-23L-15-10L-19-35L-9-30Z"/>');
    }
    // count: pieces on a wide screen. size in px, fall in seconds from top to bottom.
    var SEASONS = {
        winter: { name: 'snow', count: 28, size: [7, 21], fall: [14, 30], sway: 22, turn: 120, looks: function () { return [flake(), flake(), dot()]; } },
        fall: { name: 'leaves', count: 16, size: [20, 34], fall: [14, 25], sway: 46, turn: 200, flip: 50, looks: function () { return ['#C9A84C', '#B5562B', '#8C3B22', '#D98A2B'].map(leaf); } },
        canada: { name: 'maple leaves', count: 16, size: [20, 34], fall: [14, 25], sway: 46, turn: 200, flip: 50, looks: function () { return [leaf('#D52B1E')]; } }
    };
    var season, layer, calm;

    function isOff() { try { return localStorage.getItem(OFF_KEY) === '1'; } catch (e) { return false; } }

    function build() {
        var css = document.createElement('style'), looks = season.looks(), html = '', flip = season.flip || 0;
        // under the menu bar, the phone Call bar, the cookie notice and the pop-up
        css.textContent = '#seasonal{position:absolute;top:0;left:0;right:0;height:100vh;z-index:900;overflow:hidden;pointer-events:none;contain:strict;animation:seasonal-in 1.5s}' +
            '#seasonal b,#seasonal i{position:absolute;display:block}#seasonal b{top:-40px;animation:seasonal-fall linear infinite}' +
            '#seasonal i{inset:0;background:center/contain no-repeat;animation:seasonal-sway ease-in-out infinite alternate}' +
            '#seasonal.quiet,#seasonal.past{display:none}' +
            '@keyframes seasonal-in{from{opacity:0}}' +
            '@keyframes seasonal-fall{to{transform:translate3d(0,calc(100vh + 80px),0)}}' +
            '@keyframes seasonal-sway{from{transform:translate3d(-' + season.sway + 'px,0,0) rotate(-' + season.turn / 2 + 'deg) rotateX(' + flip + 'deg)}to{transform:translate3d(' + season.sway + 'px,0,0) rotate(' + season.turn / 2 + 'deg) rotateX(-' + flip + 'deg)}}';
        document.head.appendChild(css);
        var count = Math.round(season.count * Math.max(.4, Math.min(1, window.innerWidth / 1440)));
        for (var n = 0; n < count; n++) {
            var depth = Math.random(), size = Math.round(season.size[0] + depth * (season.size[1] - season.size[0]));
            var fall = season.fall[1] - (depth * .7 + Math.random() * .3) * (season.fall[1] - season.fall[0]), sway = 3 + Math.random() * 4;
            html += '<b style="left:' + ((n + Math.random()) / count * 100).toFixed(1) + '%;width:' + size + 'px;height:' + size + 'px;opacity:' + (.5 + depth * .45).toFixed(2) +
                ';animation-duration:' + fall.toFixed(1) + 's;animation-delay:-' + (Math.random() * fall).toFixed(1) + 's"><i style="background-image:' + looks[n % looks.length].replace(/"/g, '&quot;') +
                ';animation-duration:' + sway.toFixed(1) + 's;animation-delay:-' + (Math.random() * sway).toFixed(1) + 's"></i></b>';
        }
        layer = document.createElement('div');
        layer.id = 'seasonal';
        layer.setAttribute('aria-hidden', 'true');
        layer.innerHTML = html;
        document.body.appendChild(layer);

        // it lives on the first screen: it scrolls away with it and stops completely, so the rest of the page costs nothing.
        // It also stops while someone fills in a form.
        var top = document.createElement('div');
        top.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:100vh;pointer-events:none;visibility:hidden';
        document.body.appendChild(top);
        if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { layer.classList.toggle('past', !es[es.length - 1].isIntersecting); }).observe(top);
        function quiet() {
            var a = document.activeElement;
            layer.classList.toggle('quiet', !!a && (/^(TEXTAREA|SELECT)$/.test(a.tagName) || (a.tagName === 'INPUT' && !/^(button|submit)$/.test(a.type))));
        }
        document.addEventListener('focusin', quiet);
        document.addEventListener('focusout', function () { setTimeout(quiet, 0); });
        quiet();
    }

    function init() {
        var asked = new URLSearchParams(location.search).get('season');
        season = SEASONS.hasOwnProperty(asked) ? SEASONS[asked] : SEASONS[seasonFor(new Date())];
        if (!season) return;
        calm = window.matchMedia('(prefers-reduced-motion: reduce)');
        var foot = document.querySelector('.footer-bottom'), button;
        function update() {
            var off = isOff();
            if (button) {
                button.hidden = calm.matches;
                button.textContent = 'Turn ' + (off ? 'on' : 'off') + ' the ' + season.name;
            }
            if (!off && !calm.matches) { if (!layer) build(); layer.style.display = ''; }
            else if (layer) layer.style.display = 'none';
        }
        if (foot) {
            button = document.createElement('button');
            button.type = 'button';
            button.id = 'seasonalSwitch';
            button.style.cssText = 'margin:4px auto 0;padding:10px;border:0;background:none;color:rgba(255,255,255,.75);font:inherit;text-decoration:underline;cursor:pointer';
            button.addEventListener('click', function () {
                try { if (isOff()) localStorage.removeItem(OFF_KEY); else localStorage.setItem(OFF_KEY, '1'); } catch (e) { /* private browsing */ }
                update();
            });
            foot.appendChild(button);
        }
        if (calm.addEventListener) calm.addEventListener('change', update);
        update();
    }
    function whenIdle() { if (window.requestIdleCallback) requestIdleCallback(init, { timeout: 3000 }); else setTimeout(init, 300); }
    if (document.readyState === 'complete') whenIdle(); else window.addEventListener('load', whenIdle);
})();
