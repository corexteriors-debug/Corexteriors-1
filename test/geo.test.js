// What search engines and AI assistants read: structured data, FAQ wording,
// robots.txt, llms.txt and the IndexNow key. No network.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const SITE = 'https://corexteriors.ca', BUSINESS = SITE + '/#business';

// Staff pages. Some have no noindex tag.
const STAFF = ['admin.html', 'admin-login.html', 'admin-dashboard.html', 'sales.html', 'labour.html', 'build.html', 'portals.html', 'outreach-finder.html'];
const everyPage = () => [...fs.readdirSync(root), ...fs.readdirSync(path.join(root, 'blog')).map((f) => 'blog/' + f)].filter((f) => f.endsWith('.html') && !STAFF.includes(f));
const pages = everyPage().map((f) => [f, read(f)]);

const ldBlocks = (h) => [...h.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
const parsed = (h) => ldBlocks(h).flatMap((b) => { try { return [JSON.parse(b)]; } catch { return []; } });
// Every object inside the structured data, at any depth.
const nodes = (x) => x && typeof x === 'object' ? [...(Array.isArray(x) ? [] : [x]), ...Object.values(x).flatMap(nodes)] : [];
const isType = (n, re) => [].concat(n['@type'] || []).some((t) => re.test(t));
const BUSINESS_TYPE = /(Business|Contractor|ProfessionalService|^Organization|^Corporation)$/;

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', hellip: '…' };
const text = (h) => h.replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&([a-z]+);/gi, (m, n) => entities[n] ?? m).replace(/\s+/g, ' ').trim();

const visibleFaq = (h) => h.split(/<div class="faq-item[^"]*">/).slice(1).map((part) => [
    text((part.match(/<button\b[^>]*faq-question[^>]*>([\s\S]*?)<\/button>/) || [])[1] || ''),
    text((part.match(/<div class="faq-answer[^"]*">([\s\S]*?)<\/div>/) || [])[1] || '')]);
const schemaFaq = (h) => parsed(h).flatMap(nodes).filter((n) => isType(n, /^FAQPage$/)).flatMap((n) => [].concat(n.mainEntity))
    .map((q) => [text(q.name), text(q.acceptedAnswer.text)]);

test('every structured data block on a public page parses', () => {
    const bad = [];
    for (const [f, h] of pages) for (const b of ldBlocks(h)) { try { JSON.parse(b); } catch (e) { bad.push(f + ': ' + e.message); } }
    assert.deepStrictEqual(bad, []);
});

test('no page rates itself', () => {
    assert.deepStrictEqual(pages.filter(([, h]) => /aggregateRating/i.test(h)).map(([f]) => f), []);
});

test('there is one Core Exteriors: full entry on the home page, other pages point at its @id', () => {
    const bad = [];
    for (const [f, h] of pages) for (const n of parsed(h).flatMap(nodes)) {
        if (isType(n, BUSINESS_TYPE) && /core exteriors/i.test(n.name || '') && !(f === 'index.html' && n['@id'] === BUSINESS)) bad.push(`${f}: second ${n['@type']} entry`);
        for (const role of ['provider', 'publisher']) if (n[role] && [].concat(n[role]).some((p) => p['@id'] !== BUSINESS)) bad.push(`${f}: ${role} is not ${BUSINESS}`);
    }
    assert.deepStrictEqual([...new Set(bad)], []);
});

test('the home page has the full business entry once, and every @id it points at exists', () => {
    const all = parsed(read('index.html')).flatMap(nodes);
    assert.strictEqual(all.filter((n) => n['@id'] === BUSINESS && n['@type']).length, 1);
    const defined = new Set(all.filter((n) => n['@type']).map((n) => n['@id']));
    assert.deepStrictEqual(all.filter((n) => n['@id'] && !defined.has(n['@id'])).map((n) => n['@id']), []);
});

test('the visible FAQ and the FAQ in the structured data say the same thing', () => {
    const bad = [];
    for (const [f, h] of pages) {
        const seen = visibleFaq(h), data = schemaFaq(h);
        if (!data.length) continue;
        if (seen.length !== data.length) { bad.push(`${f}: ${seen.length} visible, ${data.length} in the data`); continue; }
        data.forEach((qa, i) => { if (qa[0] !== seen[i][0] || qa[1] !== seen[i][1]) bad.push(`${f}: "${qa[0]}"`); });
    }
    assert.deepStrictEqual(bad, []);
    assert.ok(schemaFaq(read('index.html')).length >= 5);
});

test('no page points at the other company on Facebook', () => {
    // facebook.com/corexteriors is an unrelated US roofer. Ours is corexteriorslondon.
    const wrong = /facebook\.com\/corexteriors(?![\w.-])/i;
    assert.deepStrictEqual(pages.filter(([, h]) => wrong.test(h)).map(([f]) => f), []);
    assert.ok(wrong.test('"https://www.facebook.com/corexteriors"') && wrong.test('facebook.com/corexteriors/'));
    assert.ok(!wrong.test('https://www.facebook.com/corexteriorslondon/'));
});

// robots.txt as { crawler name: [rules] }. Names listed together share the rules under them.
function robotsGroups(txt) {
    const groups = {};
    let names = [], inRules = false;
    for (const line of txt.split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean)) {
        const [, k, v] = line.match(/^([\w-]+)\s*:\s*(.*)$/);
        if (/^user-agent$/i.test(k)) {
            if (inRules) { names = []; inRules = false; }
            names.push(v.toLowerCase());
            groups[v.toLowerCase()] ??= [];
        } else if (/^(dis)?allow$/i.test(k)) {
            inRules = true;
            for (const n of names) groups[n].push(k.toLowerCase() + ' ' + v);
        }
    }
    return groups;
}

test('robots.txt lets search and AI crawlers in, and keeps the same private paths shut for all', () => {
    const txt = read('robots.txt'), groups = robotsGroups(txt);
    for (const bot of ['Googlebot', 'Google-Extended', 'bingbot', 'Applebot', 'Applebot-Extended', 'OAI-SearchBot', 'GPTBot', 'ChatGPT-User',
        'Claude-SearchBot', 'ClaudeBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User']) assert.ok(groups[bot.toLowerCase()], bot + ' is not named');
    for (const [name, rules] of Object.entries(groups)) assert.deepStrictEqual([...rules].sort(), ['allow /', 'disallow /*.json$', 'disallow /admin/', 'disallow /private/'], name);
    assert.ok(!/crawl-delay/i.test(txt));
    assert.match(txt, /^Sitemap: https:\/\/corexteriors\.ca\/sitemap\.xml$/m);
});

test('llms.txt links only to pages that exist', () => {
    const links = [...read('llms.txt').matchAll(/\]\(([^)]*)\)/g)].map((m) => m[1]);
    assert.ok(links.length > 5);
    assert.deepStrictEqual(links.filter((u) => !u.startsWith(SITE + '/') || !fs.existsSync(path.join(root, u.slice(SITE.length + 1) + '.html'))), []);
});

test('indexnow.mjs is a dry run unless told to send, and refuses pages outside the sitemap', () => {
    const run = (...a) => spawnSync(process.execPath, [path.join(root, 'scripts/indexnow.mjs'), ...a], { encoding: 'utf8' });
    const dry = run();
    assert.strictEqual(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /Dry run, nothing sent/);
    assert.strictEqual(run('/admin').status, 1);
});
