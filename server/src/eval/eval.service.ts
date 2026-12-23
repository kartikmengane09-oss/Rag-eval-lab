import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import { DatabaseService, EvalRunRecord } from '../database/database.service';
import { LlmService } from '../llm/llm.service';
import { RETRIEVAL_METHODS, RetrievalMethod } from '../retrieval/dto/ask.dto';
import { DEFAULT_THRESHOLDS, RetrievalService } from '../retrieval/retrieval.service';
import { GOLDEN_SET, GoldenCategory, GoldenQuery, GoldenSplit } from './golden';

export type EvalSplit = GoldenSplit | 'all';

export interface EvalMiss {
  id: string;
  q: string;
  category: GoldenCategory;
  expected: string[];
  gotTop3: string[];
}

export interface CategoryMetrics {
  count: number;
  recall1: number;
  recall3: number;
  recall5: number;
  mrr: number;
  ndcg3: number;
}

export interface MethodEvalReport {
  method: RetrievalMethod;
  provider: string;
  split: EvalSplit;
  queryCount: number;
  answerableCount: number;
  unanswerableCount: number;
  recall1: number;
  recall3: number;
  recall5: number;
  mrr: number;
  ndcg3: number;
  ndcg5: number;
  abstentionAccuracy: number;
  falseAbstentionRate: number;
  answerFaithfulness: number | null;
  faithfulnessNote: string;
  avgLatencyMs: number;
  p95LatencyMs: number;
  costPerQueryUsd: number;
  thresholdUsed: number;
  byCategory: Record<string, CategoryMetrics>;
  misses: EvalMiss[];
}

export interface EvalSummary {
  id: string;
  label: string;
  split: EvalSplit;
  createdAt: string;
  corpusDocCount: number;
  results: MethodEvalReport[];
}

export interface RunEvaluationOptions {
  split?: EvalSplit;
  label?: string;
  methods?: RetrievalMethod[];
  save?: boolean;
  includeFaithfulness?: boolean;
}

function round(n: number, d = 4): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

function percentile(xs: number[], p: number): number {
  if (xs.length === 0) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function computeRecall(retrievedDocIds: string[], expected: string[], k: number): number {
  if (expected.length === 0) return 0;
  const top = new Set(retrievedDocIds.slice(0, k));
  const hits = expected.filter((id) => top.has(id)).length;
  return hits / expected.length;
}

function computeMrr(retrievedDocIds: string[], expected: string[]): number {
  const exp = new Set(expected);
  const pos = retrievedDocIds.findIndex((id) => exp.has(id));
  return pos >= 0 ? 1 / (pos + 1) : 0;
}

function computeNdcg(retrievedDocIds: string[], expected: string[], k: number): number {
  if (expected.length === 0) return 0;
  const exp = new Set(expected);
  let dcg = 0;
  const top = retrievedDocIds.slice(0, k);
  for (let i = 0; i < top.length; i++) {
    if (exp.has(top[i])) dcg += 1 / Math.log2(i + 2);
  }
  const idealHits = Math.min(k, expected.length);
  let idcg = 0;
  for (let i = 0; i < idealHits; i++) idcg += 1 / Math.log2(i + 2);
  return idcg > 0 ? dcg / idcg : 0;
}

@Injectable()
export class EvalService {
  constructor(
    private readonly retrieval: RetrievalService,
    private readonly db: DatabaseService,
    private readonly llm: LlmService,
  ) {}

  getGoldenStats() {
    const bySplit: Record<GoldenSplit, number> = { tuning: 0, test: 0 };
    const byCategory: Record<string, number> = {};
    for (const q of GOLDEN_SET) {
      bySplit[q.split]++;
      byCategory[q.category] = (byCategory[q.category] ?? 0) + 1;
    }
    return { total: GOLDEN_SET.length, bySplit, byCategory };
  }

  async runEvaluation(options: RunEvaluationOptions = {}): Promise<EvalSummary> {
    const split: EvalSplit = options.split ?? 'test';
    const methods: RetrievalMethod[] =
      options.methods && options.methods.length > 0 ? options.methods : [...RETRIEVAL_METHODS];
    const queries = split === 'all' ? GOLDEN_SET : GOLDEN_SET.filter((q) => q.split === split);
    const docs = await this.db.listDocuments();
    await this.retrieval.ensureIndex();

    const results: MethodEvalReport[] = [];
    for (const method of methods) {
      const threshold = DEFAULT_THRESHOLDS[method];
      const report = await this.evaluateMethod(
        method,
        queries,
        split,
        threshold,
        Boolean(options.includeFaithfulness),
      );
      results.push(report);
    }

    const summary: EvalSummary = {
      id: `run-${crypto.randomBytes(4).toString('hex')}`,
      label: options.label?.trim() || `${split} eval (${new Date().toISOString().slice(11, 19)})`,
      split,
      createdAt: new Date().toISOString(),
      corpusDocCount: docs.length,
      results,
    };

    if (options.save !== false) {
      const record: EvalRunRecord = {
        id: summary.id,
        label: summary.label,
        split: summary.split,
        config: { methods, thresholds: DEFAULT_THRESHOLDS, storageMode: this.db.getMode() },
        summary,
        createdAt: summary.createdAt,
      };
      await this.db.saveEvalRun(record);
    }

    return summary;
  }

  async listRuns(): Promise<EvalSummary[]> {
    const rows = await this.db.listEvalRuns();
    return rows.map((r) => r.summary as EvalSummary);
  }

  private async evaluateMethod(
    method: RetrievalMethod,
    queries: GoldenQuery[],
    split: EvalSplit,
    threshold: number,
    includeFaithfulness: boolean,
  ): Promise<MethodEvalReport> {
    let r1 = 0;
    let r3 = 0;
    let r5 = 0;
    let mrr = 0;
    let ndcg3 = 0;
    let ndcg5 = 0;
    let answerable = 0;
    let unanswerable = 0;
    let trueAbstain = 0;
    let falseAbstain = 0;
    let totalCost = 0;
    let provider = 'local';

    const latencies: number[] = [];
    const misses: EvalMiss[] = [];
    const catAcc = new Map<
      GoldenCategory,
      { n: number; r1: number; r3: number; r5: number; mrr: number; ndcg3: number }
    >();
    const faithfulnessScores: number[] = [];
    let faithfulnessNote = 'Requires ANTHROPIC_API_KEY for LLM-as-judge faithfulness grading.';

    for (const item of queries) {
      const res = await this.retrieval.search(item.q, method, 10);
      provider = res.provider;
      latencies.push(res.latencyMs);
      totalCost += res.costUsd;

      // Deduplicate by documentId so multi-chunk docs don't inflate rank metrics.
      const dedupDocIds: string[] = [];
      const seen = new Set<string>();
      for (const h of res.hits) {
        if (!seen.has(h.documentId)) {
          seen.add(h.documentId);
          dedupDocIds.push(h.documentId);
        }
      }

      const topScore = res.hits[0]?.score ?? 0;
      const wouldAbstain = res.hits.length === 0 || topScore < threshold;

      if (item.category === 'unanswerable') {
        unanswerable++;
        if (wouldAbstain) trueAbstain++;
        else {
          misses.push({
            id: item.id,
            q: item.q,
            category: item.category,
            expected: [],
            gotTop3: dedupDocIds.slice(0, 3),
          });
        }
        continue;
      }

      answerable++;
      if (wouldAbstain) falseAbstain++;

      const qr1 = computeRecall(dedupDocIds, item.expected, 1);
      const qr3 = computeRecall(dedupDocIds, item.expected, 3);
      const qr5 = computeRecall(dedupDocIds, item.expected, 5);
      const qmrr = computeMrr(dedupDocIds, item.expected);
      const qndcg3 = computeNdcg(dedupDocIds, item.expected, 3);
      const qndcg5 = computeNdcg(dedupDocIds, item.expected, 5);

      r1 += qr1;
      r3 += qr3;
      r5 += qr5;
      mrr += qmrr;
      ndcg3 += qndcg3;
      ndcg5 += qndcg5;

      const acc = catAcc.get(item.category) ?? {
        n: 0,
        r1: 0,
        r3: 0,
        r5: 0,
        mrr: 0,
        ndcg3: 0,
      };
      acc.n++;
      acc.r1 += qr1;
      acc.r3 += qr3;
      acc.r5 += qr5;
      acc.mrr += qmrr;
      acc.ndcg3 += qndcg3;
      catAcc.set(item.category, acc);

      if (qr3 < 1) {
        misses.push({
          id: item.id,
          q: item.q,
          category: item.category,
          expected: item.expected,
          gotTop3: dedupDocIds.slice(0, 3),
        });
      }

      if (
        includeFaithfulness &&
        this.llm.isConfigured() &&
        faithfulnessScores.length < 5 &&
        res.hits.length > 0
      ) {
        const llmRes = await this.llm.generateAnswer(item.q, res.hits.slice(0, 3));
        const judge = await this.llm.judgeFaithfulness(item.q, llmRes.answer, res.hits.slice(0, 3));
        totalCost += llmRes.costUsd + judge.costUsd;
        if (judge.score !== null) {
          faithfulnessScores.push(judge.score);
          faithfulnessNote = `LLM-as-judge over ${faithfulnessScores.length} sampled queries.`;
        }
      }
    }

    const byCategory: Record<string, CategoryMetrics> = {};
    for (const [cat, a] of catAcc.entries()) {
      byCategory[cat] = {
        count: a.n,
        recall1: round(a.r1 / a.n, 3),
        recall3: round(a.r3 / a.n, 3),
        recall5: round(a.r5 / a.n, 3),
        mrr: round(a.mrr / a.n, 3),
        ndcg3: round(a.ndcg3 / a.n, 3),
      };
    }

    const avgLatency = latencies.reduce((s, x) => s + x, 0) / (latencies.length || 1);

    return {
      method,
      provider,
      split,
      queryCount: queries.length,
      answerableCount: answerable,
      unanswerableCount: unanswerable,
      recall1: round(r1 / (answerable || 1), 3),
      recall3: round(r3 / (answerable || 1), 3),
      recall5: round(r5 / (answerable || 1), 3),
      mrr: round(mrr / (answerable || 1), 3),
      ndcg3: round(ndcg3 / (answerable || 1), 3),
      ndcg5: round(ndcg5 / (answerable || 1), 3),
      abstentionAccuracy: round(trueAbstain / (unanswerable || 1), 3),
      falseAbstentionRate: round(falseAbstain / (answerable || 1), 3),
      answerFaithfulness:
        faithfulnessScores.length > 0
          ? round(
              faithfulnessScores.reduce((s, x) => s + x, 0) / faithfulnessScores.length,
              3,
            )
          : null,
      faithfulnessNote,
      avgLatencyMs: round(avgLatency, 3),
      p95LatencyMs: round(percentile(latencies, 95), 3),
      costPerQueryUsd: round(totalCost / (queries.length || 1), 6),
      thresholdUsed: threshold,
      byCategory,
      misses: misses.slice(0, 12),
    };
  }
}
