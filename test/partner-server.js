// Local preview of the partner portal, no Vercel and no real KV:
//   PARTNER_PORTAL=1 MEASURE_WORKER_SECRET=<24+ chars> node test/partner-server.js [port]
// Serves the site's static files and /api/quick-leads?kind=partner with an in-memory KV.
// On the Mac: CORE_PARTNER_PORTAL=1 CORE_PORTAL_API=http://127.0.0.1:<port>/api partners.mjs hosted --push
// (point CORE_PIPELINE_FILE at a test CRM), then open http://127.0.0.1:<port>/partner
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { handlePartner } = require('../api/_partners.js');
const { isWorker } = require('../api/_measure.js');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.argv[2] || 4650);
const store = {};
const kv = { get: async (k) => store[k] ?? null, set: async (k, v) => { store[k] = v; }, del: async (k) => { delete store[k]; } };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };

http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/api/quick-leads') {
        let raw = '';
        req.on('data', (c) => { raw += c; if (raw.length > 2e6) req.destroy(); });
        req.on('end', async () => {
            const shim = {
                status(c) { res.statusCode = c; return shim; },
                json(d) { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(d)); return shim; },
            };
            let body = {};
            try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
            const query = Object.fromEntries(url.searchParams);
            if (query.kind !== 'partner') return shim.status(404).json({ error: 'only kind=partner in this preview' });
            await handlePartner({ method: req.method, query, body, headers: req.headers }, shim, { kv, isWorker });
        });
        return;
    }
    let file = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
    if (!file.startsWith(ROOT)) { res.statusCode = 403; return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file) && fs.existsSync(`${file}.html`)) file = `${file}.html`;
    if (!fs.existsSync(file)) { res.statusCode = 404; return res.end('not found'); }
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`partner preview: http://127.0.0.1:${PORT}/partner`));
