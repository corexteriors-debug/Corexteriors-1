// The "Save our contact" card: what lands in a customer's phone must be right.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..');
const read = (f, enc = 'utf8') => fs.readFileSync(path.join(root, f), enc);
const raw = read('core-exteriors.vcf');
const lines = raw.replace(/\r\n[ \t]/g, '').split('\r\n').filter(Boolean);
const field = (name) => lines.filter((l) => l.split(/[;:]/)[0] === name).map((l) => l.slice(l.indexOf(':') + 1));

test('the card is a well-formed vCard 3.0', () => {
    assert.ok(!/[^\r]\n/.test(raw), 'every line ends in CRLF');
    assert.ok(raw.split('\r\n').every((l) => l.length <= 75), 'long lines are folded');
    assert.equal(lines[0], 'BEGIN:VCARD');
    assert.equal(lines[1], 'VERSION:3.0');
    assert.equal(lines.at(-1), 'END:VCARD');
});

test('it saves as the company, with only the business number', () => {
    // Nothing else may end up in a customer's phone.
    assert.deepEqual(lines.map((l) => l.split(/[;:]/)[0]), ['BEGIN', 'VERSION', 'N', 'FN', 'ORG', 'X-ABShowAs', 'TEL', 'EMAIL', 'URL', 'PHOTO', 'END']);
    assert.deepEqual(field('FN'), ['Core Exteriors']);
    assert.deepEqual(field('ORG'), ['Core Exteriors']);
    assert.deepEqual(field('X-ABShowAs'), ['COMPANY']);
    assert.deepEqual(field('TEL').map((t) => t.replace(/[^+\d]/g, '')), ['+15197121431']);
    assert.deepEqual(field('EMAIL'), ['corexteriors@gmail.com']);
    assert.deepEqual(field('URL'), ['https://corexteriors.ca']);
});

test('the photo in the card is the one on the page', () => {
    const photo = Buffer.from(field('PHOTO')[0], 'base64');
    assert.deepEqual(photo, read('images/contact/core-exteriors.jpg', null));
    assert.equal(photo.readUInt16BE(0), 0xffd8);
});

test('the page links to the card, and the site sends it as a contact', () => {
    const page = read('save.html');
    assert.match(page, /href="\/core-exteriors\.vcf"/);
    assert.match(page, /noindex/);
    const rule = JSON.parse(read('vercel.json')).headers.find((h) => h.source === '/core-exteriors.vcf');
    assert.match(rule.headers.find((h) => h.key === 'Content-Type').value, /^text\/vcard/);
});
