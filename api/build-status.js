const fs = require('fs');
const path = require('path');
const { kv } = require('@vercel/kv');

function readBoard() {
    const file = path.join(__dirname, '_build-status.json');
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}

async function requireAgenticOrAdmin(req) {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    const tokenData = await kv.get(`token:${token}`);
    if (!tokenData) return null;
    if (tokenData.role !== 'admin' && tokenData.role !== 'agentic') return null;
    return tokenData;
}

module.exports = async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

    try {
        const session = await requireAgenticOrAdmin(req);
        if (!session) {
            return res.status(401).json({ error: 'Password required' });
        }

        const board = readBoard();
        return res.status(200).json(board);
    } catch (err) {
        console.error('build-status error:', err);
        return res.status(500).json({ error: 'Could not load build board' });
    }
};
