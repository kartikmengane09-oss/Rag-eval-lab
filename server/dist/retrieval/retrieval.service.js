"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RetrievalService = exports.DEFAULT_THRESHOLDS = exports.tokenize = void 0;
const common_1 = require("@nestjs/common");
const database_service_1 = require("../database/database.service");
const ingestion_service_1 = require("../ingestion/ingestion.service");
const ask_dto_1 = require("./dto/ask.dto");
const embedding_service_1 = require("./embedding.service");
const reranker_service_1 = require("./reranker.service");
const STOP = new Set('a an the is are was were of to in on by with and or do does did i how my it its after before for from at as that this be have has can will what why when where'.split(' '));
const tokenize = (s) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(t => !STOP.has(t));
exports.tokenize = tokenize;
const trigrams = (s) => (0, exports.tokenize)(s).flatMap(t => {
    const p = ` ${t} `;
    return Array.from({ length: Math.max(0, p.length - 2) }, (_, i) => p.slice(i, i + 3));
});
const countFreq = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
exports.DEFAULT_THRESHOLDS = {
    bm25: 1.5,
    trigram: 0.14,
    hybrid: 0.012,
    embedding: 0.24,
    reranked: 0.36,
};
let RetrievalService = class RetrievalService {
    db;
    embedder;
    reranker;
    entries = [];
    docFreq = new Map();
    gramDocFreq = new Map();
    avgLen = 1;
    dirty = true;
    constructor(db, embedder, reranker, ingestion) {
        this.db = db;
        this.embedder = embedder;
        this.reranker = reranker;
        ingestion.onIndexChanged(() => {
            this.dirty = true;
        });
    }
    invalidateIndex() {
        this.dirty = true;
    }
    getMethods() {
        return {
            methods: ask_dto_1.RETRIEVAL_METHODS,
            embedding: this.embedder.getProviderInfo(),
            reranker: this.reranker.getProviderInfo(),
            storageMode: this.db.getMode(),
            thresholds: exports.DEFAULT_THRESHOLDS,
        };
    }
    async ensureIndex() {
        if (!this.dirty && this.entries.length > 0)
            return;
        const [docs, chunks] = await Promise.all([this.db.listDocuments(), this.db.listChunks()]);
        const titleById = new Map(docs.map(d => [d.id, d.title]));
        const rawEntries = chunks.map(chunk => {
            const title = titleById.get(chunk.documentId) ?? chunk.documentId;
            const fullText = `${title} ${chunk.text}`;
            const toks = (0, exports.tokenize)(fullText);
            const gs = trigrams(fullText);
            return {
                chunk,
                title,
                wordTf: countFreq(toks),
                length: toks.length || 1,
                gramTf: countFreq(gs),
                localVec: chunk.embedding && chunk.embedding.length > 0
                    ? chunk.embedding
                    : this.embedder.embedSyncLocal(chunk.text),
            };
        });
        const df = new Map();
        const gdf = new Map();
        let totalLen = 0;
        for (const e of rawEntries) {
            totalLen += e.length;
            for (const t of e.wordTf.keys())
                df.set(t, (df.get(t) ?? 0) + 1);
            for (const g of e.gramTf.keys())
                gdf.set(g, (gdf.get(g) ?? 0) + 1);
        }
        const n = rawEntries.length || 1;
        const toGramVec = (tf) => {
            const v = new Map();
            for (const [g, f] of tf) {
                v.set(g, f * Math.log(1 + n / (1 + (gdf.get(g) ?? 0))));
            }
            let norm = 0;
            for (const x of v.values())
                norm += x * x;
            norm = Math.sqrt(norm) || 1;
            for (const [g, x] of v)
                v.set(g, x / norm);
            return v;
        };
        this.docFreq = df;
        this.gramDocFreq = gdf;
        this.avgLen = totalLen / n;
        this.entries = rawEntries.map(e => ({ ...e, gramVec: toGramVec(e.gramTf) }));
        this.dirty = false;
    }
    async search(query, method = 'hybrid', k = 3, minOverride) {
        const start = performance.now();
        await this.ensureIndex();
        const q = (query ?? '').trim();
        if (!q || this.entries.length === 0 || (0, exports.tokenize)(q).length === 0) {
            return {
                method,
                hits: [],
                latencyMs: +(performance.now() - start).toFixed(3),
                costUsd: 0,
                provider: this.providerFor(method),
            };
        }
        let costUsd = 0;
        let provider = this.providerFor(method);
        let hits = [];
        if (method === 'bm25') {
            hits = this.rankScores(this.bm25Scores(q), minOverride ?? 0).slice(0, k);
        }
        else if (method === 'trigram') {
            hits = this.rankScores(this.trigramScores(q), minOverride ?? 0.08).slice(0, k);
        }
        else if (method === 'hybrid') {
            const bList = this.rankScores(this.bm25Scores(q), 0);
            const tList = this.rankScores(this.trigramScores(q), 0.08);
            hits = this.rrfFuse([bList, tList], k);
            if (minOverride !== undefined)
                hits = hits.filter(h => h.score >= minOverride);
        }
        else if (method === 'embedding') {
            const emb = await this.embedder.embed(q);
            costUsd = emb.costUsd;
            provider = emb.provider;
            if (this.db.getMode() === 'postgres-pgvector') {
                const pgHits = await this.db.vectorSearchPg(emb.vector, k * 2);
                const docs = await this.db.listDocuments();
                const titleMap = new Map(docs.map(d => [d.id, d.title]));
                hits = pgHits
                    .map(r => ({
                    id: r.chunk.id,
                    documentId: r.chunk.documentId,
                    title: titleMap.get(r.chunk.documentId) ?? r.chunk.documentId,
                    text: r.chunk.text,
                    score: +r.score.toFixed(6),
                }))
                    .filter(h => h.score >= (minOverride ?? exports.DEFAULT_THRESHOLDS.embedding))
                    .slice(0, k);
            }
            else {
                const scores = this.entries.map(e => (0, embedding_service_1.cosineSimilarity)(emb.vector, e.localVec));
                hits = this.rankScores(scores, minOverride ?? exports.DEFAULT_THRESHOLDS.embedding).slice(0, k);
            }
        }
        else if (method === 'reranked') {
            // Candidate generation: RRF over BM25 + Trigram + Embedding
            const bList = this.rankScores(this.bm25Scores(q), 0).slice(0, 15);
            const tList = this.rankScores(this.trigramScores(q), 0.08).slice(0, 15);
            const emb = await this.embedder.embed(q);
            costUsd += emb.costUsd;
            const eScores = this.entries.map(e => (0, embedding_service_1.cosineSimilarity)(emb.vector, e.localVec));
            const eList = this.rankScores(eScores, exports.DEFAULT_THRESHOLDS.embedding).slice(0, 15);
            const candidates = this.rrfFuse([bList, tList, eList], 12);
            const reranked = await this.reranker.rerank(q, candidates.map(c => ({ id: c.id, documentId: c.documentId, text: c.text, score: c.score, title: c.title })), k);
            costUsd += reranked.costUsd;
            provider = `${emb.provider}+${reranked.provider}`;
            const minScore = minOverride ?? exports.DEFAULT_THRESHOLDS.reranked;
            hits = reranked.hits
                .filter(h => h.score >= minScore)
                .map(h => ({
                id: h.id,
                documentId: h.documentId,
                title: h.title ?? h.documentId,
                text: h.text,
                score: +h.score.toFixed(6),
            }));
        }
        return {
            method,
            hits,
            latencyMs: +(performance.now() - start).toFixed(3),
            costUsd: +costUsd.toFixed(6),
            provider,
        };
    }
    /**
     * Synchronous fast search used by evaluation loops when running local methods.
     */
    async searchAllMethods(query, k = 3) {
        return Promise.all(ask_dto_1.RETRIEVAL_METHODS.map(m => this.search(query, m, k)));
    }
    bm25Scores(q) {
        const terms = [...new Set((0, exports.tokenize)(q))];
        const n = this.entries.length;
        return this.entries.map(e => terms.reduce((sum, t) => {
            const f = e.wordTf.get(t) ?? 0;
            if (!f)
                return sum;
            const df = this.docFreq.get(t) ?? 0;
            const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
            return sum + (idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * e.length) / this.avgLen));
        }, 0));
    }
    trigramScores(q) {
        const n = this.entries.length || 1;
        const tf = countFreq(trigrams(q));
        const qv = new Map();
        for (const [g, f] of tf) {
            qv.set(g, f * Math.log(1 + n / (1 + (this.gramDocFreq.get(g) ?? 0))));
        }
        let norm = 0;
        for (const x of qv.values())
            norm += x * x;
        norm = Math.sqrt(norm) || 1;
        for (const [g, x] of qv)
            qv.set(g, x / norm);
        return this.entries.map(e => {
            let s = 0;
            for (const [g, x] of qv)
                s += x * (e.gramVec.get(g) ?? 0);
            return s;
        });
    }
    rankScores(scores, min) {
        return scores
            .map((score, i) => ({
            id: this.entries[i].chunk.id,
            documentId: this.entries[i].chunk.documentId,
            title: this.entries[i].title,
            text: this.entries[i].chunk.text,
            score: +score.toFixed(6),
        }))
            .filter(h => h.score > min)
            .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
    }
    rrfFuse(lists, k, rrfK = 60) {
        const byId = new Map();
        for (const list of lists) {
            list.forEach((h, rank) => {
                const existing = byId.get(h.id);
                const add = 1 / (rrfK + rank + 1);
                if (existing) {
                    existing.score += add;
                }
                else {
                    byId.set(h.id, { hit: h, score: add });
                }
            });
        }
        return [...byId.values()]
            .sort((a, b) => b.score - a.score || a.hit.id.localeCompare(b.hit.id))
            .slice(0, k)
            .map(x => ({ ...x.hit, score: +x.score.toFixed(6) }));
    }
    providerFor(method) {
        if (method === 'embedding')
            return this.embedder.getProviderInfo().provider;
        if (method === 'reranked')
            return `${this.embedder.getProviderInfo().provider}+${this.reranker.getProviderInfo().provider}`;
        return 'local';
    }
};
exports.RetrievalService = RetrievalService;
exports.RetrievalService = RetrievalService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [database_service_1.DatabaseService,
        embedding_service_1.EmbeddingService,
        reranker_service_1.RerankerService,
        ingestion_service_1.IngestionService])
], RetrievalService);
