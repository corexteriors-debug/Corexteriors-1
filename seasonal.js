// Light seasonal touches on the public pages: snow in winter, blossom petals in spring, soap bubbles in summer,
// leaves in fall, and red maple leaves around Canada Day. Drawn on one see-through layer that never blocks a click.
// Stays off for people who ask their device for less motion, pauses while someone fills in a form,
// and has an off switch at the bottom of the page.
// See any season at any time: add ?season=winter, spring, summer, fall or canada to the address.
(function () {
    var OFF_KEY = 'coreSeasonalOff';

    // London's date, whatever clock the visitor's device is on. Each season starts on its month-day (as a number).
    function seasonFor(date) {
        var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
        function get(type) { return Number(p.find(function (x) { return x.type === type; }).value); }
        var md = get('month') * 100 + get('day');
        if (md >= 628 && md <= 702) return 'canada';
        if (md >= 1201 || md < 320) return 'winter';
        if (md < 601) return 'spring';
        if (md < 922) return 'summer';
        return 'fall';
    }
    if (typeof module !== 'undefined' && module.exports) { module.exports = { seasonFor: seasonFor }; return; }

    // count: pieces on a 1440-wide screen. size and speed are ranges (px, px per second); bubbles rise.
    var SEASONS = {
        winter: { name: 'snow', count: 60, size: [5, 17], speed: [28, 62], sway: 18, spin: .5, draw: snowflake, looks: ['star', 'star', 'dot'] },
        spring: { name: 'petals', count: 26, size: [11, 18], speed: [26, 48], sway: 34, spin: .9, flip: true, draw: petal, looks: ['#F6C6D0', '#FBDDE3', '#EFAFBE'] },
        summer: { name: 'bubbles', count: 20, size: [12, 42], speed: [-42, -20], sway: 20, spin: 0, draw: bubble, looks: [''] },
        fall: { name: 'leaves', count: 24, size: [18, 30], speed: [32, 58], sway: 42, spin: .9, flip: true, draw: maple, looks: ['#C9A84C', '#B5562B', '#8C3B22', '#D98A2B'] },
        canada: { name: 'maple leaves', count: 24, size: [18, 30], speed: [32, 58], sway: 42, spin: .9, flip: true, draw: maple, looks: ['#D52B1E'] }
    };

    // Each shape is drawn once, around 0,0 and about 1 unit wide, then reused as a picture.
    function snowflake(c, look) {
        c.fillStyle = c.strokeStyle = '#fff';
        if (look === 'dot') { c.beginPath(); c.arc(0, 0, .26, 0, 7); c.fill(); return; }
        c.lineWidth = .075; c.lineCap = 'round';
        for (var i = 0; i < 6; i++) {
            c.rotate(Math.PI / 3);
            c.beginPath();
            c.moveTo(0, 0); c.lineTo(0, -.46);
            c.moveTo(-.13, -.41); c.lineTo(0, -.28); c.lineTo(.13, -.41);
            c.stroke();
        }
    }
    function petal(c, look) {
        c.fillStyle = look;
        c.beginPath(); c.moveTo(0, .46);
        c.bezierCurveTo(-.48, .12, -.36, -.42, -.08, -.44);
        c.lineTo(0, -.34); c.lineTo(.08, -.44);
        c.bezierCurveTo(.36, -.42, .48, .12, 0, .46);
        c.fill();
    }
    function bubble(c) {
        var g = c.createRadialGradient(0, 0, .2, 0, 0, .46);
        g.addColorStop(0, 'rgba(255,255,255,.04)'); g.addColorStop(.8, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,.6)');
        c.fillStyle = g; c.beginPath(); c.arc(0, 0, .46, 0, 7); c.fill();
        c.lineCap = 'round'; c.lineWidth = .06; c.strokeStyle = 'rgba(255,255,255,.95)';
        c.beginPath(); c.arc(0, 0, .33, 3.5, 4.4); c.stroke();
    }
    function maple(c, look) {
        var half = [[0, -.48], [.09, -.3], [.19, -.35], [.15, -.1], [.28, -.23], [.32, -.15], [.46, -.17], [.4, -.03], [.47, .03], [.23, .21], [.26, .29], [.03, .25]];
        c.fillStyle = look;
        c.beginPath();
        half.forEach(function (p) { c.lineTo(p[0], p[1]); });
        c.lineTo(.02, .48); c.lineTo(-.02, .48);
        half.slice().reverse().forEach(function (p) { c.lineTo(-p[0], p[1]); });
        c.closePath(); c.fill();
    }

    var asked = new URLSearchParams(location.search).get('season');
    var season = SEASONS.hasOwnProperty(asked) ? SEASONS[asked] : SEASONS[seasonFor(new Date())];
    var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    var canvas, ctx, pictures, pieces = [], width, height, frame = 0, last = 0, shown = 0;

    function isOff() { try { return localStorage.getItem(OFF_KEY) === '1'; } catch (e) { return false; } }
    function between(r) { return r[0] + Math.random() * (r[1] - r[0]); }

    function makePicture(look) {
        var pic = document.createElement('canvas'), c = pic.getContext('2d');
        pic.width = pic.height = 128;
        c.translate(64, 64); c.scale(92, 92);
        // a soft grey edge, so white snow and bubbles still show on the white parts of the page
        c.shadowColor = 'rgba(33,37,41,.5)'; c.shadowBlur = 9;
        season.draw(c, look);
        return pic;
    }
    function makePiece(anywhere) {
        var depth = Math.random(), size = season.size[0] + depth * (season.size[1] - season.size[0]), up = season.speed[0] < 0;
        return {
            x: Math.random() * width, y: anywhere ? Math.random() * height : (up ? height + size : -size), size: size,
            speed: between(season.speed) * (.7 + depth * .6), drift: (Math.random() - .5) * 14,
            swing: Math.random() * 7, swingSpeed: .4 + Math.random() * .6,
            turn: Math.random() * 7, spin: (Math.random() - .5) * 2 * season.spin,
            alpha: .5 + depth * .45, pic: pictures[Math.floor(Math.random() * pictures.length)]
        };
    }
    function fit() {
        var ratio = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
        pieces.forEach(function (p) { p.x *= w / width; p.y *= h / height; });   // keep them spread out when the window changes size
        width = w; height = h;
        canvas.width = width * ratio; canvas.height = height * ratio;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.imageSmoothingQuality = 'high';
        var want = Math.round(season.count * Math.max(.35, Math.min(1.2, width / 1440)));
        while (pieces.length < want) pieces.push(makePiece(true));
        pieces.length = want;
    }
    function filling() {
        var a = document.activeElement;
        return !!a && (/^(TEXTAREA|SELECT)$/.test(a.tagName) || (a.tagName === 'INPUT' && !/^(button|submit)$/.test(a.type)));
    }
    function draw(now) {
        frame = requestAnimationFrame(draw);
        var dt = Math.min((now - last) / 1000, .05), t = now / 1000;
        last = now;
        if (canvas.clientWidth !== width || canvas.clientHeight !== height) fit();
        if (!width || !height) return;
        // full strength over the top photo, lighter once people are reading, gone while they fill in a form
        var want = filling() ? 0 : 1 - .5 * Math.min(1, window.pageYOffset / height);
        shown += (want - shown) * Math.min(1, dt * 3);
        ctx.clearRect(0, 0, width, height);
        if (shown < .01) return;
        for (var i = 0; i < pieces.length; i++) {
            var p = pieces[i];
            p.y += p.speed * dt; p.x += p.drift * dt; p.turn += p.spin * dt;
            if (p.y > height + p.size || p.y < -p.size) p = pieces[i] = makePiece(false);
            if (p.x > width + 60) p.x = -60; else if (p.x < -60) p.x = width + 60;
            var swing = Math.sin(t * p.swingSpeed + p.swing), box = p.size * 128 / 92;
            ctx.save();
            ctx.globalAlpha = p.alpha * shown;
            ctx.translate(p.x + swing * season.sway, p.y);
            ctx.rotate(p.turn);
            if (season.flip) ctx.scale(1, .45 + .55 * Math.abs(Math.cos(t * p.swingSpeed + p.swing)));
            ctx.drawImage(p.pic, -box / 2, -box / 2, box, box);
            ctx.restore();
        }
    }
    function start() {
        if (frame) return;
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.id = 'seasonal';
            canvas.setAttribute('aria-hidden', 'true');
            // under the menu bar, the phone Call bar, the cookie notice and the pop-up
            canvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;z-index:900;pointer-events:none';
            ctx = canvas.getContext('2d');
            pictures = season.looks.map(makePicture);
            document.body.appendChild(canvas);
        }
        canvas.style.display = '';
        width = height = 0; pieces = [];   // the first frame measures the window
        last = performance.now(); shown = 0;
        frame = requestAnimationFrame(draw);
    }
    function stop() {
        cancelAnimationFrame(frame); frame = 0;
        if (canvas) canvas.style.display = 'none';
    }

    function init() {
        var foot = document.querySelector('.footer-bottom'), button;
        function update() {
            var off = isOff();
            if (button) {
                button.hidden = calm.matches;
                button.textContent = 'Turn ' + (off ? 'on' : 'off') + ' the ' + season.name;
            }
            if (off || calm.matches) stop(); else start();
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
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
