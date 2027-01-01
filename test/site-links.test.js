// Every internal link, image and sitemap address on the site must point at
// something that is really served. No network: it reads the files in this repo.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const SITE = 'https://corexteriors.ca';

// Staff pages. They never go in the sitemap, even without a noindex tag.
const STAFF = ['admin.html', 'admin-login.html', 'admin-dashboard.html', 'sales.html', 'labour.html', 'build.html', 'portals.html', 'outreach-finder.html'];

// Services with a page of their own. The home page must link to each one.
const SERVICE_PAGES = ['deck-restoration-london-ontario.html', 'gutter-cleaning-london-ontario.html', 'hardscape-optimization-london-ontario.html',
    'siding-cleaning-london-ontario.html', 'window-cleaning-london-ontario.html', 'winter-services.html',
    'pressure-washing-london-ontario.html', 'graffiti-removal-london-ontario.html', 'roof-cleaning-london-ontario.html'];

const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// All pages that deploy: root *.html and blog/*.html.
function allPages() {
    const top = fs.readdirSync(root).filter((f) => f.endsWith('.html'));
    const blog = fs.readdirSync(path.join(root, 'blog')).filter((f) => f.endsWith('.html')).map((f) => 'blog/' + f);
    return [...top, ...blog].filter((f) => !isIgnored(f));
}

// .vercelignore lists what never goes live. This handles the simple forms it uses.
const ignoreRules = read('.vercelignore').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
function isIgnored(rel) {
    return ignoreRules.some((r) => {
        const rule = r.replace(/^\//, '');
        if (rule.startsWith('*.')) return rel.endsWith(rule.slice(1));
        if (rule.includes('*')) {
            const re = new RegExp('^' + rule.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$');
            return re.test(rel);
        }
        if (rule.endsWith('/')) return rel.startsWith(rule);
        return rel === rule;
    });
}

// Is this file in the repo and deployed?
function served(rel) {
    const full = path.join(root, rel);
    return fs.existsSync(full) && fs.statSync(full).isFile() && !isIgnored(rel);
}

// Turn a site path ("/blog/x", "/care", "/") into the file Vercel serves, or null.
// cleanUrls is on, so "/care" serves care.html and "/care.html" still works.
function fileFor(sitePath) {
    let p = decodeURIComponent(sitePath).replace(/^\/+/, '').replace(/\/+$/, '');
    if (p === '') return 'index.html';
    if (/^(pay|plan)\/[^/]+$/.test(p)) p = p.split('/')[0]; // rewrites in vercel.json
    if (served(p)) return p;
    if (served(p + '.html')) return p + '.html';
    if (served(p + '/index.html')) return p + '/index.html';
    return null;
}

// Drop comments and inline scripts so only real markup is checked.
const markup = (html) => html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (s) => s.replace(/>[\s\S]*<\/script>$/i, '></script>'));

// Local scripts a page loads, so "#part" links a script opens (like a pop-up) count.
function scriptText(html) {
    return [...html.matchAll(/<script\b[^>]*\ssrc\s*=\s*"([^"]*)"/gi)].map(([, v]) => v.split('?')[0])
        .filter((v) => !/^(https?:)?\/\//.test(v)).map((v) => v.replace(/^\//, '')).filter(served).map(read).join('\n');
}

// Anchor ids on a page, plus "#part" links its scripts handle.
function anchorsOf(html) {
    const ids = new Set([...markup(html).matchAll(/\bid\s*=\s*["']([^"']+)["']/g)].map((m) => m[1]));
    for (const [, h] of scriptText(html).matchAll(/href="#([^"]+)"/g)) ids.add(h);
    return ids;
}

// Internal addresses used by a page: links, images, sources, posters, scripts.
function refsOf(html) {
    const out = [];
    const m = markup(html);
    for (const [, v] of m.matchAll(/\s(?:href|src|poster|data-src)\s*=\s*"([^"]*)"/gi)) out.push(v);
    for (const [, v] of m.matchAll(/\ssrcset\s*=\s*"([^"]*)"/gi)) for (const part of v.split(',')) out.push(part.trim().split(/\s+/)[0]);
    return out.filter((v) => v && !/^(https?:|mailto:|tel:|sms:|javascript:|data:|blob:|\/\/)/i.test(v));
}

// Check one address used on one page. Returns a problem, or null if it is fine.
function problemWith(page, html, v, anchorCache) {
    const [beforeHash, hash] = v.split('#');
    const bare = beforeHash.split('?')[0];
    let target = null;
    if (bare !== '') {
        const sitePath = bare.startsWith('/') ? bare : path.posix.join(path.posix.dirname('/' + page), bare);
        target = fileFor(sitePath);
        if (!target) return 'nothing is served at ' + v;
    }
    if (!hash || (target && !target.endsWith('.html'))) return null;
    const key = target || page;
    if (!anchorCache[key]) anchorCache[key] = anchorsOf(target ? read(target) : html);
    return anchorCache[key].has(hash) ? null : 'no id="' + hash + '" on ' + key + ' for ' + v;
}

// pages: list of [name, html]. Returns every broken address found.
function linkProblems(pages) {
    const bad = [], anchorCache = {};
    for (const [page, html] of pages) for (const v of refsOf(html)) {
        const p = problemWith(page, html, v, anchorCache);
        if (p) bad.push(page + ': ' + p);
    }
    return bad;
}

const isNoindex = (html) => /noindex/i.test((html.match(/<meta\s+name="robots"\s+content="([^"]*)"/i) || [])[1] || '');

// Public pages search engines should find: everything served, minus staff and noindex pages.
const indexablePages = () => allPages().filter((f) => !STAFF.includes(f) && !isNoindex(read(f)));

// The clean address of a page, as the sitemap and canonical tag should give it.
const cleanUrl = (file) => SITE + '/' + (file === 'index.html' ? '' : file.replace(/\.html$/, ''));

function sitemapProblems(xml) {
    const bad = [], seen = new Set();
    for (const [, loc] of xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)) {
        if (seen.has(loc)) bad.push('listed twice: ' + loc);
        seen.add(loc);
        if (!loc.startsWith(SITE + '/')) { bad.push('not on ' + SITE + ': ' + loc); continue; }
        if (loc.includes('#')) bad.push('has a # anchor: ' + loc);
        if (loc.includes('.html')) bad.push('has .html: ' + loc);
        if (loc !== SITE + '/' && loc.endsWith('/')) bad.push('ends in a slash: ' + loc);
        const file = fileFor(loc.slice(SITE.length).split('#')[0]);
        if (!file) { bad.push('no page at ' + loc); continue; }
        if (STAFF.includes(file)) bad.push('staff page listed: ' + loc);
        else if (isNoindex(read(file))) bad.push('noindex page listed: ' + loc);
    }
    for (const f of indexablePages()) if (!seen.has(cleanUrl(f))) bad.push('missing from sitemap: ' + cleanUrl(f));
    return bad;
}

// Service pages the home page does not link to, plus a note if the snow card itself doesn't open winter-services.
function homeProblems(html) {
    const linked = new Set(refsOf(html).filter((v) => !v.startsWith('#')).map((v) => fileFor('/' + v.split(/[?#]/)[0].replace(/^\//, ''))));
    const bad = SERVICE_PAGES.filter((f) => !linked.has(f)).map((f) => 'home page does not link to ' + f);
    const snowCard = markup(html).match(/<a\b[^>]*class="service-card[^"]*"[^>]*>(?:(?!<\/a>)[\s\S])*?Snow Removal/);
    if (!snowCard || !/href="\/?winter-services(\.html)?"/.test(snowCard[0].match(/<a\b[^>]*>/)[0])) bad.push('snow card does not open winter-services');
    return bad;
}

test('every internal link and image on every page points at something served', () => {
    assert.deepStrictEqual(linkProblems(allPages().map((f) => [f, read(f)])), []);
});

test('the sitemap lists every indexable public page once, at its clean address', () => {
    assert.deepStrictEqual(sitemapProblems(read('sitemap.xml')), []);
});

test('every indexable public page has a canonical tag with its clean address', () => {
    const bad = [];
    for (const f of indexablePages()) {
        const c = (read(f).match(/<link\s+rel="canonical"\s+href="([^"]*)"/i) || [])[1];
        if (c !== cleanUrl(f)) bad.push(f + ': ' + c);
    }
    assert.deepStrictEqual(bad, []);
});

test('from the home page, every service with its own page is one tap away', () => {
    assert.deepStrictEqual(homeProblems(read('index.html')), []);
});

// Service pages linked as .html still work, but each tap costs a redirect.
const slowServiceLinks = (pages) => pages.flatMap(([page, html]) => refsOf(html)
    .filter((v) => SERVICE_PAGES.includes(v.split(/[?#]/)[0].split('/').pop())).map((v) => page + ': ' + v));

test('service pages are linked at their clean address', () => {
    assert.deepStrictEqual(slowServiceLinks(allPages().map((f) => [f, read(f)])), []);
    assert.strictEqual(slowServiceLinks([['x', '<a href="../gutter-cleaning-london-ontario.html">x</a><a href="/care.html">ok</a>']]).length, 1);
});

test('the checks catch what the old pages got wrong', () => {
    // Throwaway page: a dead link, a dead image, a missing anchor, a skipped (not deployed) image, and two good links.
    const page = '<a href="no-such-page.html">x</a><img src="images/none.jpg"><a href="index.html#no-such-id">y</a>' +
        '<img src="images/hero.png"><a href="care">ok</a><a href="index.html#services">ok</a>';
    assert.strictEqual(linkProblems([['throwaway.html', page]]).length, 4);
    // The old sitemap's kinds of mistakes.
    const oldMap = '<urlset><url><loc>https://corexteriors.ca/</loc></url><url><loc>https://corexteriors.ca/deck-restoration-london-ontario.html</loc></url>' +
        '<url><loc>https://corexteriors.ca/#faq</loc></url><url><loc>https://corexteriors.ca/admin</loc></url><url><loc>https://corexteriors.ca/nope</loc></url></urlset>';
    const bad = sitemapProblems(oldMap).join('\n');
    for (const s of ['has .html', 'has a # anchor', 'staff page listed', 'no page at', 'missing from sitemap: https://corexteriors.ca/winter-services']) assert.ok(bad.includes(s), s);
    // The old home page: plain cards, no links to service pages.
    const oldHome = '<div class="service-card static"><h3 class="service-title">Snow Removal and Salting</h3></div><a href="care">CORE Care</a>';
    assert.strictEqual(homeProblems(oldHome).length, SERVICE_PAGES.length + 1);
});

test('every call link to our number has the +1, so it works from any phone', () => {
    const links = allPages().flatMap((f) => [...read(f).matchAll(/href="tel:([^"]*)"/g)].map((m) => [f, m[1]])).filter(([, n]) => n.replace(/\D/g, '').endsWith('5197121431'));
    assert.ok(links.length > 50);
    assert.deepEqual(links.filter(([, n]) => n !== '+15197121431'), []);
});
