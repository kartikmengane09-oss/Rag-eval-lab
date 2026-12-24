import type { Answerability } from '@rag-eval/contracts';
import { Injectable, Optional } from '@nestjs/common';
import { LlmService } from '../llm/llm.service';
import { ChunkRecord, DatabaseService } from '../database/database.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { RETRIEVAL_METHODS, RetrievalMethod } from './dto/ask.dto';
import { cosineSimilarity, EmbeddingService } from './embedding.service';
import { RerankerService } from './reranker.service';
import { RETRIEVAL_CONFIG_VERSION, RETRIEVAL_THRESHOLDS } from './retrieval.config';

export interface SearchHit {
  id: string;
  documentId: string;
  title: string;
  text: string;
  score: number;
}

export interface AnswerabilityDecision extends Answerability {
  reasonCode: 'empty_query' | 'no_corpus' | 'low_word_coverage' | 'low_trigram_similarity' | 'model_accepted' | 'model_refused' | 'model_check_unavailable' | 'model_check_failed' | 'accepted';
  signals: { wordCoverage: number; trigramScore: number; bm25Score: number; embeddingSimilarity: number; rerankerScore: number; topDocumentAgreement: boolean };
  gateVersion: string;
}

export interface SearchResult extends AnswerabilityDecision {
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

export const DEFAULT_THRESHOLDS = RETRIEVAL_THRESHOLDS;

@Injectable()
export class RetrievalService {
  private entries: IndexedEntry[] = [];
  private docFreq = new Map<string, number>();
  private gramDocFreq = new Map<string, number>();
  private avgLen = 1;
  private dirty = true;
  private modelCheckCount = 0;
  private modelCheckLatencyMs = 0;
  private modelCheckCostUsd = 0;
  private gateThresholds: { wordCoverage: number; embedding: number } = {
    wordCoverage: RETRIEVAL_THRESHOLDS.answerabilityWordCoverage,
    embedding: RETRIEVAL_THRESHOLDS.answerabilityEmbedding,
  };

  constructor(
    private readonly db: DatabaseService,
    private readonly embedder: EmbeddingService,
    private readonly reranker: RerankerService,
    ingestion: IngestionService,
    @Optional() private readonly llm?: LlmService,
  ) {
    ingestion.onIndexChanged(() => {
      this.dirty = true;
    });
  }

  setAnswerabilityThresholds(thresholds: { wordCoverage: number; embedding: number }): void {
    this.gateThresholds = { ...thresholds };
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
      configVersion: RETRIEVAL_CONFIG_VERSION,
      answerabilityModelChecks: { count: this.modelCheckCount, addedLatencyMs: +this.modelCheckLatencyMs.toFixed(2), costUsd: +this.modelCheckCostUsd.toFixed(6) },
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
        answerable: false,
        reasonCode: !q ? 'empty_query' : this.entries.length === 0 ? 'no_corpus' : 'empty_query',
        signals: { wordCoverage: 0, trigramScore: 0, bm25Score: 0, embeddingSimilarity: 0, rerankerScore: 0, topDocumentAgreement: false },
        gateVersion: RETRIEVAL_CONFIG_VERSION,
        reason: !q ? 'The question is empty.' : this.entries.length === 0 ? 'The knowledge base has no indexed chunks.' : 'The question contains no searchable terms.',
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
      hits = this.rankScores(this.bm25Scores(q), minOverride ?? DEFAULT_THRESHOLDS.bm25).slice(0, k);
    } else if (method === 'trigram') {
      hits = this.rankScores(this.trigramScores(q), minOverride ?? DEFAULT_THRESHOLDS.trigram).slice(0, k);
    } else if (method === 'hybrid') {
      // Hybrid means lexical + character-level + dense retrieval, not BM25 + trigram alone.
      // Apply thresholds in each channel's own score space before rank fusion. RRF scores
      // are not probabilities and must not be used as cross-channel relevance confidence.
      const [embeddingResult, pgDocuments] = await Promise.all([
        this.embedder.embed(q),
        this.db.getMode() === 'postgres-pgvector' ? this.db.listDocuments() : Promise.resolve([]),
      ]);
      costUsd = embeddingResult.costUsd;
      provider = `${embeddingResult.provider}+bm25+trigram`;

      const bList = this.rankScores(
        this.bm25Scores(q),
        DEFAULT_THRESHOLDS.bm25,
      ).slice(0, 20);
      const tList = this.rankScores(
        this.trigramScores(q),
        DEFAULT_THRESHOLDS.trigram,
      ).slice(0, 20);

      let denseList: SearchHit[];
      if (this.db.getMode() === 'postgres-pgvector') {
        const titleById = new Map(pgDocuments.map((document) => [document.id, document.title]));
        const vectorHits = await this.db.vectorSearchPg(embeddingResult.vector, 20, embeddingResult.provider);
        denseList = vectorHits
          .filter((result) => result.score >= DEFAULT_THRESHOLDS.embedding)
          .map((result) => ({
            id: result.chunk.id,
            documentId: result.chunk.documentId,
            title: titleById.get(result.chunk.documentId) ?? result.chunk.documentId,
            text: result.chunk.text,
            score: +result.score.toFixed(6),
          }));
      } else {
        const denseScores = this.entries.map((entry) =>
          entry.chunk.metadata.embeddingProvider === embeddingResult.provider
            ? cosineSimilarity(embeddingResult.vector, entry.localVec)
            : 0,
        );
        denseList = this.rankScores(denseScores, DEFAULT_THRESHOLDS.embedding).slice(0, 20);
      }

      const channels = [bList, tList, denseList].filter((list) => list.length > 0);
      const candidates = channels.length > 0 ? this.rrfFuse(channels, 5) : [];
      const reranked = await this.reranker.rerank(q, candidates.map((hit) => ({ ...hit })), 5);
      costUsd += reranked.costUsd;
      provider = `${provider}+${reranked.provider}`;
      hits = reranked.hits.map((hit) => ({ ...hit, title: hit.title ?? hit.documentId, score: +hit.score.toFixed(6) }));
    } else if (method === 'embedding') {
      const emb = await this.embedder.embed(q);
      costUsd = emb.costUsd;
      provider = emb.provider;
      if (this.db.getMode() === 'postgres-pgvector') {
        const pgHits = await this.db.vectorSearchPg(emb.vector, k * 2, emb.provider);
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
        const scores = this.entries.map((entry) =>
          entry.chunk.metadata.embeddingProvider === emb.provider
            ? cosineSimilarity(emb.vector, entry.localVec)
            : 0,
        );
        hits = this.rankScores(scores, minOverride ?? DEFAULT_THRESHOLDS.embedding).slice(0, k);
      }
    } else if (method === 'reranked') {
      // Candidate generation: RRF over BM25 + Trigram + Embedding
      const bList = this.rankScores(this.bm25Scores(q), 0).slice(0, 15);
      const tList = this.rankScores(this.trigramScores(q), 0.08).slice(0, 15);
      const emb = await this.embedder.embed(q);
      costUsd += emb.costUsd;
      const eScores = this.entries.map((entry) =>
        entry.chunk.metadata.embeddingProvider === emb.provider
          ? cosineSimilarity(emb.vector, entry.localVec)
          : 0,
      );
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

    const decision = await this.evaluateAnswerability(q, hits, method);
    costUsd += decision.costUsd ?? 0;
    const answerable = decision.answerable && hits.length > 0;
    return {
      method,
      ...decision,
      answerable,
      reason: answerable ? decision.reason : hits.length === 0
        ? 'No retrieval method returned a candidate above its ranking threshold.'
        : decision.reason,
      reasonCode: answerable ? decision.reasonCode : decision.reasonCode === 'accepted' ? 'low_word_coverage' : decision.reasonCode,
      hits: answerable ? hits : [],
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

  /**
   * A small, explicit answerability gate. Ranking chooses order; this gate decides
   * whether the best indexed evidence is sufficiently related to the question.
   * Thresholds are intentionally centralized in retrieval.config.ts.
   */
  private async evaluateAnswerability(query: string, candidates: SearchHit[], method: RetrievalMethod): Promise<AnswerabilityDecision & { costUsd?: number }> {
    const terms = [...new Set(tokenize(query))];
    const emptySignals = { wordCoverage: 0, trigramScore: 0, bm25Score: 0, embeddingSimilarity: 0, rerankerScore: 0, topDocumentAgreement: false };
    if (terms.length === 0) return { answerable: false, reason: 'The question contains no searchable terms.', reasonCode: 'empty_query', signals: emptySignals, gateVersion: RETRIEVAL_CONFIG_VERSION };
    if (this.entries.length === 0) return { answerable: false, reason: 'The knowledge base has no indexed chunks.', reasonCode: 'no_corpus', signals: emptySignals, gateVersion: RETRIEVAL_CONFIG_VERSION };

    const [embedding] = await Promise.all([this.embedder.embed(query)]);
    const bm25 = this.bm25Scores(query);
    const trigram = this.trigramScores(query);
    const candidateIds = new Set(candidates.map((hit) => hit.id));
    let bestIndex = 0;
    let bestCombined = -1;
    let embeddingSimilarity = 0;
    let rerankerScore = 0;
    for (let i = 0; i < this.entries.length; i++) {
      const entry = this.entries[i];
      const dense = embedding.provider === 'openai' && entry.chunk.metadata.embeddingProvider === embedding.provider ? cosineSimilarity(embedding.vector, entry.localVec) : 0;
      const hit = candidates.find((candidate) => candidate.id === entry.chunk.id);
      const rerank = method === 'hybrid' || method === 'reranked' ? (hit?.score ?? 0) : 0;
      const combined = Math.max(dense, rerank, trigram[i], bm25[i] / (bm25[i] + 1));
      if (combined > bestCombined) { bestCombined = combined; bestIndex = i; embeddingSimilarity = dense; rerankerScore = rerank; }
    }
    const bestText = `${this.entries[bestIndex].title} ${this.entries[bestIndex].chunk.text}`;
    const corpusTerms = tokenize(bestText);
    const rareTerms = terms.filter((term) => term.length >= 4);
    const coverageTerms = rareTerms.length > 0 ? rareTerms : terms;
    const matched = coverageTerms.filter((term) => corpusTerms.some((candidate) => candidate === term || (term.length >= 5 && this.editDistanceAtMostOne(term, candidate)))).length;
    const wordCoverage = matched / Math.max(1, coverageTerms.length);
    const signals = {
      wordCoverage: +wordCoverage.toFixed(3),
      trigramScore: +trigram[bestIndex].toFixed(3),
      bm25Score: +bm25[bestIndex].toFixed(3),
      embeddingSimilarity: +embeddingSimilarity.toFixed(3),
      rerankerScore: +rerankerScore.toFixed(3),
      topDocumentAgreement: candidateIds.has(this.entries[bestIndex].chunk.id),
    };
    const lexicalStrong = wordCoverage >= this.gateThresholds.wordCoverage;
    const semanticStrong = embeddingSimilarity >= this.gateThresholds.embedding;
    if (lexicalStrong || semanticStrong) {
      return { answerable: true, reason: lexicalStrong ? 'Strong lexical evidence supports the question.' : 'Strong embedding similarity supports the question.', reasonCode: 'accepted', signals, gateVersion: RETRIEVAL_CONFIG_VERSION, costUsd: embedding.costUsd };
    }

    const allWeak = wordCoverage < this.gateThresholds.wordCoverage * 0.5 && embeddingSimilarity < this.gateThresholds.embedding * 0.5 && signals.trigramScore < 0.05 && rerankerScore < 0.25 && signals.bm25Score < 0.5;
    if (allWeak) {
      return { answerable: false, reason: 'All lexical, semantic and reranker evidence signals are weak.', reasonCode: 'low_word_coverage', signals, gateVersion: RETRIEVAL_CONFIG_VERSION, costUsd: embedding.costUsd };
    }

    if (!this.llm) {
      return { answerable: false, reason: 'Borderline evidence could not be adjudicated because the model service is unavailable.', reasonCode: 'model_check_unavailable', signals, gateVersion: RETRIEVAL_CONFIG_VERSION, costUsd: embedding.costUsd };
    }
    this.modelCheckCount++;
    const adjudication = await this.llm.adjudicateAnswerability(query, candidates.slice(0, 5).map((hit) => ({ id: hit.id, documentId: hit.documentId, text: hit.text, score: hit.score })));
    this.modelCheckLatencyMs += adjudication.latencyMs;
    this.modelCheckCostUsd += adjudication.costUsd;
    return { answerable: adjudication.answerable, reason: adjudication.reason, reasonCode: adjudication.reasonCode as AnswerabilityDecision['reasonCode'], signals, gateVersion: RETRIEVAL_CONFIG_VERSION, costUsd: embedding.costUsd + adjudication.costUsd };
  }

  private editDistanceAtMostOne(a: string, b: string): boolean {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else { i++; j++; }
    }
    return edits + (i < a.length || j < b.length ? 1 : 0) <= 1;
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
