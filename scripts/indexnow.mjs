// Tells Bing and other IndexNow search engines which pages changed. Run by hand, after a deploy is live.
//   node scripts/indexnow.mjs                     dry run: shows what would be sent, sends nothing
//   node scripts/indexnow.mjs /about /contact     only these pages (they must be in the sitemap)
//   node scripts/indexnow.mjs --send [/page ...]  really sends
// The key is the <key>.txt file at the site root. IndexNow keys are public by design.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://corexteriors.ca';
const stop = (msg) => { console.error(msg); process.exit(1); };

const args = process.argv.slice(2);
const send = args.includes('--send');
const unknown = args.filter((a) => a !== '--send' && !a.startsWith('/'));
if (unknown.length) stop('Not understood: ' + unknown.join(' '));

const keyFiles = fs.readdirSync(root).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (keyFiles.length !== 1) stop(`Expected one IndexNow key file at the site root, found ${keyFiles.length}.`);
const key = keyFiles[0].slice(0, -4);
if (fs.readFileSync(path.join(root, keyFiles[0]), 'utf8').trim() !== key) stop(`${keyFiles[0]} must contain its own name.`);

const all = [...fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8').matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1]);
const wanted = args.filter((a) => a.startsWith('/')).map((a) => SITE + a);
const missing = wanted.filter((u) => !all.includes(u));
if (missing.length) stop('Not in the sitemap: ' + missing.join(' '));
const urlList = wanted.length ? wanted : all;
if (!urlList.length) stop('No pages to send.');

const keyLocation = `${SITE}/${key}.txt`;
console.log(`${urlList.length} pages:\n${urlList.join('\n')}\nKey file: ${keyLocation}`);

if (!send) {
    console.log('Dry run, nothing sent. Add --send after the deploy is live.');
} else {
    const live = await fetch(keyLocation);
    if (!live.ok || (await live.text()).trim() !== key) stop('The key file is not live yet. Deploy first. Nothing sent.');
    const res = await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host: 'corexteriors.ca', key, keyLocation, urlList }),
    });
    // 200 received, 202 key check pending, 403 bad key, 422 wrong host, 429 too many requests
    console.log(`IndexNow answered ${res.status}.`);
    if (!res.ok) process.exit(1);
}
