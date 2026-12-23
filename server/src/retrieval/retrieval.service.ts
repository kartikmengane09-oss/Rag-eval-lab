import { Injectable } from '@nestjs/common';
import { ChunkRecord, DatabaseService } from '../database/database.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { RETRIEVAL_METHODS, RetrievalMethod } from './dto/ask.dto';
import { cosineSimilarity, EmbeddingService } from './embedding.service';
import { RerankerService } from './reranker.service';

export interface SearchHit {
  id: string;
  documentId: string;
  title: string;
  text: string;
  score: number;
}

export interface SearchResult {
  method: RetrievalMethod;
  hits: SearchHit[];
  latencyMs: number;
  costUsd: number;
  provider: string;
}

interface IndexedEntry {
  chunk: ChunkRecord;
  title: string;
  wordTf: Map<string, number>;
  length: number;
  gramTf: Map<string, number>;
  gramVec: Map<string, number>;
  localVec: number[];
}

const STOP = new Set(
  'a an the is are was were of to in on by with and or do does did i how my it its after before for from at as that this be have has can will what why when where'.split(
    ' ',
  ),
);

export const tokenize = (s: string): string[] =>
  (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((t) => !STOP.has(t));

const trigrams = (s: string): string[] =>
  tokenize(s).flatMap((t) => {
    const p = ` ${t} `;
    return Array.from({ length: Math.max(0, p.length - 2) }, (_, i) => p.slice(i, i + 3));
  });

const countFreq = (xs: string[]): Map<string, number> =>
  xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>());

export const DEFAULT_THRESHOLDS: Record<RetrievalMethod, number> = {
  bm25: 1.5,
  trigram: 0.14,
  hybrid: 0.012,
  embedding: 0.24,
  reranked: 0.36,
};

@Injectable()
export class RetrievalService {
  private entries: IndexedEntry[] = [];
  private docFreq = new Map<string, number>();
  private gramDocFreq = new Map<string, number>();
  private avgLen = 1;
  private dirty = true;

  constructor(
    private readonly db: DatabaseService,
    private readonly embedder: EmbeddingService,
    private readonly reranker: RerankerService,
    ingestion: IngestionService,
  ) {
    ingestion.onIndexChanged(() => {
      this.dirty = true;
    });
  }

  invalidateIndex(): void {
    this.dirty = true;
  }

  getMethods() {
    return {
      methods: RETRIEVAL_METHODS,
      embedding: this.embedder.getProviderInfo(),
      reranker: this.reranker.getProviderInfo(),
      storageMode: this.db.getMode(),
      thresholds: DEFAULT_THRESHOLDS,
    };
  }

  async ensureIndex(): Promise<void> {
    if (!this.dirty && this.entries.length > 0) return;

    const [docs, chunks] = await Promise.all([this.db.listDocuments(), this.db.listChunks()]);
    const titleById = new Map(docs.map((d) => [d.id, d.title]));

    const rawEntries = chunks.map((chunk) => {
      const title = titleById.get(chunk.documentId) ?? chunk.documentId;
      const fullText = `${title} ${chunk.text}`;
      const toks = tokenize(fullText);
      const gs = trigrams(fullText);
      return {
        chunk,
        title,
        wordTf: countFreq(toks),
        length: toks.length || 1,
        gramTf: countFreq(gs),
        localVec:
          chunk.embedding && chunk.embedding.length > 0
            ? chunk.embedding
            : this.embedder.embedSyncLocal(chunk.text),
      };
    });

    const df = new Map<string, number>();
    const gdf = new Map<string, number>();
    let totalLen = 0;

    for (const e of rawEntries) {
      totalLen += e.length;
      for (const t of e.wordTf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
      for (const g of e.gramTf.keys()) gdf.set(g, (gdf.get(g) ?? 0) + 1);
    }

    const n = rawEntries.length || 1;
    const toGramVec = (tf: Map<string, number>): Map<string, number> => {
      const v = new Map<string, number>();
      for (const [g, f] of tf) {
        v.set(g, f * Math.log(1 + n / (1 + (gdf.get(g) ?? 0))));
      }
      let norm = 0;
      for (const x of v.values()) norm += x * x;
      norm = Math.sqrt(norm) || 1;
      for (const [g, x] of v) v.set(g, x / norm);
      return v;
    };

    this.docFreq = df;
    this.gramDocFreq = gdf;
    this.avgLen = totalLen / n;
    this.entries = rawEntries.map((e) => ({ ...e, gramVec: toGramVec(e.gramTf) }));
    this.dirty = false;
  }

  async search(
    query: string,
    method: RetrievalMethod = 'hybrid',
    k = 3,
    minOverride?: number,
  ): Promise<SearchResult> {
    const start = performance.now();
    await this.ensureIndex();
    const q = (query ?? '').trim();

    if (!q || this.entries.length === 0 || tokenize(q).length === 0) {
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
    let hits: SearchHit[] = [];

    if (method === 'bm25') {
      hits = this.rankScores(this.bm25Scores(q), minOverride ?? 0).slice(0, k);
    } else if (method === 'trigram') {
      hits = this.rankScores(this.trigramScores(q), minOverride ?? 0.08).slice(0, k);
    } else if (method === 'hybrid') {
      const bList = this.rankScores(this.bm25Scores(q), 0);
      const tList = this.rankScores(this.trigramScores(q), 0.08);
      hits = this.rrfFuse([bList, tList], k);
      if (minOverride !== undefined) hits = hits.filter((h) => h.score >= minOverride);
    } else if (method === 'embedding') {
      const emb = await this.embedder.embed(q);
      costUsd = emb.costUsd;
      provider = emb.provider;
      if (this.db.getMode() === 'postgres-pgvector') {
        const pgHits = await this.db.vectorSearchPg(emb.vector, k * 2);
        const docs = await this.db.listDocuments();
        const titleMap = new Map(docs.map((d) => [d.id, d.title]));
        hits = pgHits
          .map((r) => ({
            id: r.chunk.id,
            documentId: r.chunk.documentId,
            title: titleMap.get(r.chunk.documentId) ?? r.chunk.documentId,
            text: r.chunk.text,
            score: +r.score.toFixed(6),
          }))
          .filter((h) => h.score >= (minOverride ?? DEFAULT_THRESHOLDS.embedding))
          .slice(0, k);
      } else {
        const scores = this.entries.map((e) => cosineSimilarity(emb.vector, e.localVec));
        hits = this.rankScores(scores, minOverride ?? DEFAULT_THRESHOLDS.embedding).slice(0, k);
      }
    } else if (method === 'reranked') {
      // Candidate generation: RRF over BM25 + Trigram + Embedding
      const bList = this.rankScores(this.bm25Scores(q), 0).slice(0, 15);
      const tList = this.rankScores(this.trigramScores(q), 0.08).slice(0, 15);
      const emb = await this.embedder.embed(q);
      costUsd += emb.costUsd;
      const eScores = this.entries.map((e) => cosineSimilarity(emb.vector, e.localVec));
      const eList = this.rankScores(eScores, DEFAULT_THRESHOLDS.embedding).slice(0, 15);
      const candidates = this.rrfFuse([bList, tList, eList], 12);
      const reranked = await this.reranker.rerank(
        q,
        candidates.map((c) => ({
          id: c.id,
          documentId: c.documentId,
          text: c.text,
          score: c.score,
          title: c.title,
        })),
        k,
      );
      costUsd += reranked.costUsd;
      provider = `${emb.provider}+${reranked.provider}`;
      const minScore = minOverride ?? DEFAULT_THRESHOLDS.reranked;
      hits = reranked.hits
        .filter((h) => h.score >= minScore)
        .map((h) => ({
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
  async searchAllMethods(query: string, k = 3): Promise<SearchResult[]> {
    return Promise.all(RETRIEVAL_METHODS.map((m) => this.search(query, m, k)));
  }

  private bm25Scores(q: string): number[] {
    const terms = [...new Set(tokenize(q))];
    const n = this.entries.length;
    return this.entries.map((e) =>
      terms.reduce((sum, t) => {
        const f = e.wordTf.get(t) ?? 0;
        if (!f) return sum;
        const df = this.docFreq.get(t) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        return sum + (idf * f * 2.2) / (f + 1.2 * (0.25 + (0.75 * e.length) / this.avgLen));
      }, 0),
    );
  }

  private trigramScores(q: string): number[] {
    const n = this.entries.length || 1;
    const tf = countFreq(trigrams(q));
    const qv = new Map<string, number>();
    for (const [g, f] of tf) {
      qv.set(g, f * Math.log(1 + n / (1 + (this.gramDocFreq.get(g) ?? 0))));
    }
    let norm = 0;
    for (const x of qv.values()) norm += x * x;
    norm = Math.sqrt(norm) || 1;
    for (const [g, x] of qv) qv.set(g, x / norm);
    return this.entries.map((e) => {
      let s = 0;
      for (const [g, x] of qv) s += x * (e.gramVec.get(g) ?? 0);
      return s;
    });
  }

  private rankScores(scores: number[], min: number): SearchHit[] {
    return scores
      .map((score, i) => ({
        id: this.entries[i].chunk.id,
        documentId: this.entries[i].chunk.documentId,
        title: this.entries[i].title,
        text: this.entries[i].chunk.text,
        score: +score.toFixed(6),
      }))
      .filter((h) => h.score > min)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  }

  private rrfFuse(lists: SearchHit[][], k: number, rrfK = 60): SearchHit[] {
    const byId = new Map<string, { hit: SearchHit; score: number }>();
    for (const list of lists) {
      list.forEach((h, rank) => {
        const existing = byId.get(h.id);
        const add = 1 / (rrfK + rank + 1);
        if (existing) {
          existing.score += add;
        } else {
          byId.set(h.id, { hit: h, score: add });
        }
      });
    }
    return [...byId.values()]
      .sort((a, b) => b.score - a.score || a.hit.id.localeCompare(b.hit.id))
      .slice(0, k)
      .map((x) => ({ ...x.hit, score: +x.score.toFixed(6) }));
  }

  private providerFor(method: RetrievalMethod): string {
    if (method === 'embedding') return this.embedder.getProviderInfo().provider;
    if (method === 'reranked') {
      return `${this.embedder.getProviderInfo().provider}+${this.reranker.getProviderInfo().provider}`;
    }
    return 'local';
  }
}
