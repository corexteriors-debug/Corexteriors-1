// The deposit to prefill when a sale is marked Deposit in the admin page.
// Rules (Luke, 2026-12-12): relevel 40%, new patio or hardscape 50%, CORE Care 30% of the spring visit or
// $150, whichever is higher, other one-time jobs none. Percentages are of the price with HST.
// Same rules as depositDue() in sales.html and agents/sales/bot/lib/deposit.py.
//
// Returns { amount, why }. amount 0 = no deposit needed. amount null = the sale doesn't say enough
// (CORE Care with no spring visit price, or interlock that may or may not be a relevel), so Luke types it in.
(function (root) {
    const money = v => parseFloat(String(v ?? '').replace(/[$,]/g, '')) || 0;
    const r2 = n => Math.round(n * 100) / 100;

    // lines: [{ name, price }] with prices before HST and discount; total: what the client pays, with HST.
    function depositFromLines(lines, total) {
        lines = (lines || []).filter(l => l && String(l.name || '').trim());
        total = money(total);
        if (!lines.length || !(total > 0)) return { amount: null, why: '' };
        const sum = lines.reduce((t, l) => t + money(l.price), 0);
        // Each line's share of what the client pays, so a discount and the HST come off it evenly.
        const share = l => lines.length === 1 ? total : sum > 0 ? total * money(l.price) / sum : null;
        const relevel = lines.some(l => /re-?level|lift-?out/i.test(l.name));
        const parts = [];
        for (const l of lines) {
            const name = String(l.name);
            if (/core care/i.test(name)) return { amount: null, why: 'CORE Care: 30% of the spring visit or $150, whichever is higher' };
            let rate = 0, why = '';
            if (/re-?level|lift-?out/i.test(name) || (relevel && /interlock.*minimum/i.test(name))) { rate = 0.4; why = '40% of the relevel'; }
            else if (/hardscap|new patio/i.test(name)) { rate = 0.5; why = '50% of the new hardscape'; }
            else if (/interlock|patio|paver/i.test(name) && !/poly|sand|seal|clean|wash|minimum/i.test(name)) {
                return { amount: null, why: "the sale doesn't say if the interlock is a relevel (40%)" };
            }
            if (!rate) continue;
            const s = share(l);
            if (s === null) return { amount: null, why: 'no line prices to work the deposit out from' };
            parts.push([s * rate, why]);
        }
        const why = [...new Set(parts.map(p => p[1]))].join(' + ');
        return { amount: r2(parts.reduce((t, p) => t + p[0], 0)), why };
    }

    // A saved lead. The rep page works the deposit out when the estimate is made and saves it on the lead.
    function leadDeposit(lead) {
        const d = lead && lead.deposit;
        if (d && d.amount !== null && d.amount !== undefined && Number.isFinite(Number(d.amount))) {
            return { amount: r2(Math.max(0, Number(d.amount))), why: String(d.why || '') };
        }
        const lines = Array.isArray(lead?.services) && lead.services.length ? lead.services
            : lead?.serviceType ? [{ name: lead.serviceType, price: lead.subtotal || lead.total }] : [];
        return depositFromLines(lines, lead?.total || lead?.estimatedValue);
    }

    const api = { depositFromLines, leadDeposit };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else Object.assign(root, api);
})(typeof window !== 'undefined' ? window : globalThis);
