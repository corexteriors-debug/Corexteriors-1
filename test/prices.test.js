// Every published price must match this one list. To change a price, change it here first;
// the tests then name each page that still shows the old one. No network.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

// from = starting price. rates = everything else we publish for it. also = wording from the page, not a rate. All before HST.
const PRICES = {
    'Window cleaning': { page: 'window-cleaning-london-ontario', from: 200, rates: [7.5, 9.5] },
    'Gutter cleaning': { page: 'gutter-cleaning-london-ontario', from: 200, rates: [1.5, 2.6, 1], also: [400, 450] },
    'Siding soft wash': { page: 'siding-cleaning-london-ontario', from: 400, rates: [0.28] },
    'Pressure washing': { page: 'pressure-washing-london-ontario', from: 400, rates: [0.65] },
    'Interlock relevelling': { page: 'hardscape-optimization-london-ontario', from: 1500, rates: [8.6, 9, 10.25] },
    'Polymeric sand only': { page: 'hardscape-optimization-london-ontario', from: 1200, rates: [1.6, 2, 0.4] },
    'Deck restoration': { page: 'deck-restoration-london-ontario', from: 400, rates: [1, 3.5, 1.8], also: [6.3, 1000, 6000] },
    'Fall leaf clean-up': { page: 'winter-services', from: 175, rates: [175, 275, 250], also: [200] }, // also: gutter cleaning, named beside it
    'Snow clearing, homes': { page: 'winter-services', from: 899, rates: [899, 1299, 1599, 200] }
};
const FROM_PHOTOS = ['Graffiti removal', 'Roof cleaning', 'Gutter guards', 'Driveway sealing', 'Exterior painting', 'Fences, new decks and new patios'];
const PRICING = 'pricing-london-ontario.html';

const text = (h) => h.replace(/<br>/g, ' ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const num = (s) => Number(s.replace(/,/g, ''));
// Dollar amounts in some text, leaving out the $5 million insurance.
const dollars = (s) => [...s.replace(/\$5(,000,000|M\b| million)/gi, '').matchAll(/\$(\d[\d,]*(?:\.\d+)?)/g)].map((m) => num(m[1]));
const all = (p) => [p.from, ...p.rates, ...(p.also || [])];
const sorted = (a) => [...new Set(a)].sort((x, y) => x - y);
const ld = (h) => [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const nodes = (x) => x && typeof x === 'object' ? [...(Array.isArray(x) ? [] : [x]), ...Object.values(x).flatMap(nodes)] : [];
const offersIn = (h) => ld(h).flatMap(nodes).filter((n) => n['@type'] === 'Offer');
const offerPrices = (o) => ({ from: o.priceSpecification[0].minPrice, rates: sorted(o.priceSpecification.slice(1).map((u) => u.price)) });
const wanted = (p) => ({ from: p.from, rates: sorted(p.rates) });
const table = (h, id) => [...h.match(new RegExp(`<table class="facts-table" id="${id}">[\\s\\S]*?</table>`))[0].matchAll(/<th scope="row">([\s\S]*?)<\/th><td>([\s\S]*?)<\/td>/g)].map((m) => [text(m[1]), text(m[2])]);

test('the price table shows exactly the prices on the list, and no number for the rest', () => {
    const rows = table(read(PRICING), 'prices');
    assert.deepStrictEqual(rows.map((r) => r[0]), [...Object.keys(PRICES), ...FROM_PHOTOS]);
    for (const [name, cell] of rows) {
        if (FROM_PHOTOS.includes(name)) { assert.strictEqual(cell, 'Priced from photos or a visit', name); continue; }
        const p = PRICES[name], shown = dollars(cell);
        assert.ok(cell.startsWith('From $'), name);
        assert.strictEqual(shown[0], p.from, name);
        assert.deepStrictEqual(sorted(shown.slice(1)), sorted([...p.rates, ...(name === 'Deck restoration' ? [6.3] : [])]), name);
    }
    const [wash, sand, stain] = PRICES['Deck restoration'].rates;
    assert.strictEqual(Math.round((wash + sand + stain) * 100), 630);
});

test('the worked examples add up and use listed rates', () => {
    const rows = table(read(PRICING), 'examples');
    assert.ok(rows.length >= 6);
    const rates = Object.values(PRICES).flatMap(all);
    for (const [name, sum] of rows) {
        const m = sum.match(/^([\d,]+) [a-z ]+ × \$([\d.,]+) = \$([\d.,]+)(?:, so the \$([\d,]+) starting price applies)?$/);
        assert.ok(m, name + ': ' + sum);
        assert.strictEqual(Math.round(num(m[1]) * num(m[2]) * 100), Math.round(num(m[3]) * 100), name);
        assert.ok(rates.includes(num(m[2])), name);
        const from = Object.values(PRICES).find((p) => all(p).includes(num(m[2]))).from;
        if (m[4]) assert.ok(num(m[4]) === from && num(m[3]) < from, name); else assert.ok(num(m[3]) >= from, name);
    }
    const [, before, hst, total] = text(read(PRICING)).match(/is \$([\d.]+) plus \$([\d.]+) HST, which makes \$([\d.]+)\./);
    assert.strictEqual(Math.round(before * 13), Math.round(hst * 100));
    assert.strictEqual(Math.round(before * 113), Math.round(total * 100));
});

test('each service page shows its starting price, links to the price page, and has no other dollar amount', () => {
    for (const page of new Set(Object.values(PRICES).map((p) => p.page))) {
        const here = Object.values(PRICES).filter((p) => p.page === page), h = read(page + '.html');
        const body = h.slice(h.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g, '');
        for (const p of here) assert.ok(dollars(text(body)).includes(p.from), page);
        assert.deepStrictEqual(sorted(dollars(h)).filter((n) => !here.flatMap(all).includes(n)), [], page);
        assert.match(body, /href="\/pricing-london-ontario"/, page);
    }
});

test('the prices in the structured data match the list, in Canadian dollars before tax', () => {
    const pages = [...new Set(Object.values(PRICES).map((p) => p.page + '.html')), PRICING];
    for (const f of pages) {
        const offers = offersIn(read(f)), want = Object.values(PRICES).filter((p) => f === PRICING || p.page + '.html' === f);
        const key = (o) => JSON.stringify(o);
        assert.deepStrictEqual(offers.map(offerPrices).map(key).sort(), want.map(wanted).map(key).sort(), f);
        for (const o of offers) for (const n of [o, ...o.priceSpecification]) {
            assert.strictEqual(n.priceCurrency, 'CAD', f);
            if (n !== o) assert.strictEqual(n.valueAddedTaxIncluded, false, f);
        }
    }
});

test('every other public page, and llms.txt, only uses prices from the list', () => {
    const ok = Object.values(PRICES).flatMap(all);
    const skip = /^(admin|sales|labour|build|portals|outreach|pay|plan|care)/; // staff pages and client links
    const files = [...fs.readdirSync(root), ...fs.readdirSync(path.join(root, 'blog')).map((f) => 'blog/' + f)].filter((f) => f.endsWith('.html') && !skip.test(f) && f !== PRICING);
    const bad = [...files, 'llms.txt'].flatMap((f) => dollars(read(f).replace(/<script(?![^>]*ld\+json)[\s\S]*?<\/script>/g, '')).filter((n) => !ok.includes(n)).map((n) => f + ': $' + n));
    assert.deepStrictEqual(bad, []);
    const llms = read('llms.txt');
    for (const [name, p] of Object.entries(PRICES)) {
        const line = llms.split('\n').find((l) => l.startsWith('- ') && l.includes(': from $') && dollars(l)[0] === p.from && l.toLowerCase().includes(name.split(' ')[0].toLowerCase()));
        assert.ok(line, 'llms.txt: ' + name);
    }
    assert.match(read('index.html'), /href="\/pricing-london-ontario"/);
});
