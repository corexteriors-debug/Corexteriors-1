const crypto = require('crypto');
const { kv } = require('@vercel/kv');
const { isWorker } = require('./_measure');

// The /build page's data. It lives in KV, sent from Luke's Mac, and never in this repo: the repo is public.
const BOARD = 'build:board';

module.exports = async function handler(req, res) {
    // CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    // GET — verify token; optional ?board=1 returns the encrypted/gated build board
    if (req.method === 'GET') {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'No token' });
        }
        const token = authHeader.split(' ')[1];
        const tokenData = await kv.get(`token:${token}`);
        if (!tokenData) return res.status(401).json({ error: 'Invalid or expired token' });

        const wantBoard = String(req.query?.board || '') === '1';
        if (wantBoard) {
            if (tokenData.role !== 'admin' && tokenData.role !== 'agentic') {
                return res.status(403).json({ error: 'Agentic or admin access required' });
            }
            try {
                const board = await kv.get(BOARD);
                if (!board) return res.status(404).json({ error: 'No build board yet' });
                return res.status(200).json(board);
            } catch (err) {
                console.error('build board read error:', err);
                return res.status(500).json({ error: 'Could not load build board' });
            }
        }

        return res.status(200).json({ success: true, role: tokenData.role, repName: tokenData.repName || '' });
    }

    if (req.method === 'POST' && String(req.query?.board || '') === '1') {
        if (!isWorker(req)) return res.status(401).json({ error: 'Unauthorized' });
        const board = req.body?.board;
        if (!board || !Array.isArray(board.items) || JSON.stringify(board).length > 200000) return res.status(400).json({ error: 'Bad board' });
        await kv.set(BOARD, board);
        return res.status(200).json({ success: true });
    }

    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const { password, role, repName } = req.body;

        if (!password || !role) {
            return res.status(400).json({ error: 'Password and role are required' });
        }

        // No built-in passwords: this repo is public. A role whose password isn't set in Vercel can't sign in.
        const SALES_PASSWORD = (process.env.SALES_PASSWORD || '').trim();
        const ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim();
        const newToken = (r) => r + '_' + crypto.randomBytes(24).toString('base64url');
        // Dedicated investor/agentic password when set; otherwise manager password unlocks it.
        const AGENTIC_PASSWORD = (process.env.AGENTIC_PASSWORD || '').trim();

        let authenticated = false;
        let token = '';
        let issuedRole = role;

        if (role === 'sales' && SALES_PASSWORD && password === SALES_PASSWORD) {
            authenticated = true;
            token = newToken('sales');
            await kv.set(`token:${token}`, { role: 'sales', repName: repName || '', created: Date.now() }, { ex: 604800 });
        } else if (role === 'admin' && ADMIN_PASSWORD && password === ADMIN_PASSWORD) {
            authenticated = true;
            token = newToken('admin');
            await kv.set(`token:${token}`, { role: 'admin', created: Date.now() }, { ex: 604800 });
        } else if (role === 'agentic') {
            const ok =
                (AGENTIC_PASSWORD && password === AGENTIC_PASSWORD) ||
                (ADMIN_PASSWORD && password === ADMIN_PASSWORD);
            if (ok) {
                authenticated = true;
                issuedRole = AGENTIC_PASSWORD && password === AGENTIC_PASSWORD ? 'agentic' : 'admin';
                token = newToken(issuedRole);
                await kv.set(`token:${token}`, { role: issuedRole, created: Date.now() }, { ex: 604800 });
            }
        }

        if (authenticated) {
            return res.status(200).json({ success: true, token, role: issuedRole });
        } else {
            return res.status(401).json({ error: 'Invalid password' });
        }
    } catch (error) {
        console.error('Auth error:', error);
        return res.status(500).json({ error: 'Internal server error' });
    }
};
