"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tokens = exports.methods = void 0;
exports.search = search;
exports.evaluate = evaluate;
const data_1 = require("./data");
exports.methods = ['bm25', 'trigram', 'hybrid'];
const STOP = new Set('a an the is are was of to in on by with and or do i how my it its after'.split(' '));
const tokens = (s) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(t => !STOP.has(t));
exports.tokens = tokens;
const grams = (s) => (0, exports.tokens)(s).flatMap(t => {
    const p = ` ${t} `;
    return Array.from({ length: p.length - 2 }, (_, i) => p.slice(i, i + 3));
});
const count = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
const words = data_1.docs.map(d => count((0, exports.tokens)(d.text)));
const lengths = data_1.docs.map(d => (0, exports.tokens)(d.text).length);
const avg = lengths.reduce((a, b) => a + b, 0) / data_1.docs.length;
function bm25(q) {
    const terms = [...new Set((0, exports.tokens)(q))];
    return words.map((tf, i) => terms.reduce((sum, t) => {
        const f = tf.get(t) ?? 0;
        if (!f)
            return sum;
        const df = words.filter(w => w.has(t)).length;
        const idf = Math.log(1 + (data_1.docs.length - df + 0.5) / (df + 0.5));
        return sum + (idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * lengths[i]) / avg));
    }, 0));
}
const docGrams = data_1.docs.map(d => count(grams(d.text)));
function vector(tf) {
    const v = new Map();
    for (const [g, f] of tf)
        v.set(g, f * Math.log(1 + data_1.docs.length / (1 + docGrams.filter(d => d.has(g)).length)));
    const norm = Math.hypot(...v.values()) || 1;
    for (const [g, x] of v)
        v.set(g, x / norm);
    return v;
}
const docVectors = docGrams.map(vector);
function trigram(q) {
    const query = vector(count(grams(q)));
    return docVectors.map(d => [...query].reduce((s, [g, x]) => s + x * (d.get(g) ?? 0), 0));
}
const rank = (scores, min) => scores.map((score, i) => ({ ...data_1.docs[i], score }))
    .filter(h => h.score > min)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
function search(q, method = 'hybrid', k = 3) {
    if (method === 'bm25')
        return rank(bm25(q), 0).slice(0, k);
    if (method === 'trigram')
        return rank(trigram(q), 0.08).slice(0, k);
    // Reciprocal rank fusion: combines ranks, so the two score scales never mix.
    const fused = data_1.docs.map(() => 0);
    for (const list of [rank(bm25(q), 0), rank(trigram(q), 0.08)])
        list.forEach((h, r) => (fused[data_1.docs.findIndex(d => d.id === h.id)] += 1 / (60 + r + 1)));
    return rank(fused, 0).slice(0, k);
}
function evaluate() {
    return exports.methods.map(method => {
        let at1 = 0, at3 = 0, mrr = 0;
        const misses = [];
        for (const { q, expected } of data_1.golden) {
            const pos = search(q, method, data_1.docs.length).findIndex(h => h.id === expected);
            if (pos === 0)
                at1++;
            else
                misses.push(q);
            if (pos >= 0)
                mrr += 1 / (pos + 1);
            if (pos >= 0 && pos < 3)
                at3++;
        }
        const n = data_1.golden.length;
        return { method, recall1: at1 / n, recall3: at3 / n, mrr: +(mrr / n).toFixed(3), misses };
    });
}
