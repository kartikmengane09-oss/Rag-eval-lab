import type { EvalSummary as SharedEvalSummary } from '@rag-eval/contracts';
import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import { DatabaseService, EvalRunRecord } from '../database/database.service';
import { LlmService } from '../llm/llm.service';
import { RETRIEVAL_METHODS, RetrievalMethod } from '../retrieval/dto/ask.dto';
import { DEFAULT_THRESHOLDS, RetrievalService } from '../retrieval/retrieval.service';
import { RETRIEVAL_CONFIG_VERSION } from '../retrieval/retrieval.config';
import { ALL_GOLDEN, GOLDEN_SET, GoldenCategory, GoldenQuery, GoldenSplit } from './golden';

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
  recall1: number | null;
  recall3: number | null;
  recall5: number | null;
  mrr: number | null;
  ndcg3: number | null;
  precision3: number | null;
  map5: number | null;
  hitRate3: number | null;
}

export interface MethodEvalReport {
  method: RetrievalMethod;
  provider: string;
  split: EvalSplit;
  queryCount: number;
  answerableCount: number;
  unanswerableCount: number;
  recall1: number | null;
  recall3: number | null;
  recall5: number | null;
  mrr: number | null;
  ndcg3: number | null;
  ndcg5: number | null;
  precision3: number | null;
  map5: number | null;
  hitRate3: number | null;
  abstentionAccuracy: number | null;
  falseAbstentionRate: number | null;
  answerFaithfulness: number | null;
  faithfulnessNote: string;
  avgLatencyMs: number;
  p95LatencyMs: number;
  costPerQueryUsd: number;
  thresholdUsed: number;
  byCategory: Record<string, CategoryMetrics>;
  misses: EvalMiss[];
  wrongRefusalsByCategory: Record<string, EvalMiss[]>;
  confidenceIntervals95: { hitRate3: { lower: number; upper: number } | null; correctRefusalRate: { lower: number; upper: number } | null };
  modelChecks: { count: number; addedLatencyMs: number; costUsd: number };
  abstentionByCategory: Record<string, { count: number; correctRefusals: number; wrongRefusals: number; correctRefusalRate: number | null; confidenceInterval95: { lower: number; upper: number } | null }>;
}

export type EvalSummary = SharedEvalSummary;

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

function wilsonInterval(successes: number, total: number): { lower: number; upper: number } | null {
  if (total <= 0) return null;
  const z = 1.96;
  const p = successes / total;
  const denominator = 1 + (z * z) / total;
  const center = (p + (z * z) / (2 * total)) / denominator;
  const margin = (z * Math.sqrt((p * (1 - p) / total) + (z * z) / (4 * total * total))) / denominator;
  return { lower: round(Math.max(0, center - margin), 3), upper: round(Math.min(1, center + margin), 3) };
}

function computeRecall(retrievedDocIds: string[], expected: string[], k: number): number {
  if (expected.length === 0) return 0;
  const top = new Set(retrievedDocIds.slice(0, k));
  const hits = expected.filter((id) => top.has(id)).length;
  return hits / expected.length;
}

function computePrecision(retrievedDocIds: string[], expected: string[], k: number): number {
  if (k <= 0) return 0;
  const relevant = new Set(expected);
  return retrievedDocIds.slice(0, k).filter((id) => relevant.has(id)).length / k;
}

function computeAveragePrecision(retrievedDocIds: string[], expected: string[], k: number): number {
  if (expected.length === 0 || k <= 0) return 0;
  const relevant = new Set(expected);
  let hits = 0;
  let precisionSum = 0;
  for (let index = 0; index < Math.min(k, retrievedDocIds.length); index++) {
    if (relevant.has(retrievedDocIds[index])) {
      hits++;
      precisionSum += hits / (index + 1);
    }
  }
  return precisionSum / Math.min(expected.length, k);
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
    const bySplit: Record<GoldenSplit, number> = { tuning: 0, test: 0, heldout: 0 };
    const byCategory: Record<string, number> = {};
    for (const q of ALL_GOLDEN) {
      bySplit[q.split]++;
      byCategory[q.category] = (byCategory[q.category] ?? 0) + 1;
    }
    return { total: ALL_GOLDEN.length, bySplit, byCategory };
  }

  async runEvaluation(options: RunEvaluationOptions = {}): Promise<EvalSummary> {
    const split: EvalSplit = options.split ?? 'test';
    const methods: RetrievalMethod[] =
      options.methods && options.methods.length > 0 ? options.methods : [...RETRIEVAL_METHODS];
    const queries = (split === 'all' ? ALL_GOLDEN : ALL_GOLDEN.filter((q) => q.split === split));
    const docs = await this.db.listDocuments();
    await this.retrieval.ensureIndex();

    const results: MethodEvalReport[] = [];
    for (const method of methods) {
      const report = await this.evaluateMethod(
        method,
        queries,
        split,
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
        config: { methods, thresholds: DEFAULT_THRESHOLDS, storageMode: this.db.getMode(), retrievalConfigVersion: RETRIEVAL_CONFIG_VERSION, commit: process.env.GIT_COMMIT ?? 'unknown', corpusVersion: process.env.CORPUS_VERSION ?? 'seed-v1', models: { llm: this.llm.getModelInfo().model, embedding: this.retrieval.getMethods().embedding.model, reranker: this.retrieval.getMethods().reranker.model } },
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
    includeFaithfulness: boolean,
  ): Promise<MethodEvalReport> {
    let r1 = 0;
    let r3 = 0;
    let r5 = 0;
    let mrr = 0;
    let ndcg3 = 0;
    let ndcg5 = 0;
    let precision3 = 0;
    let map5 = 0;
    let hitRate3 = 0;
    let answerable = 0;
    let unanswerable = 0;
    let trueAbstain = 0;
    let falseAbstain = 0;
    let totalCost = 0;
    let provider = 'local';

    const latencies: number[] = [];
    const misses: EvalMiss[] = [];
    const wrongRefusalsByCategory: Record<string, EvalMiss[]> = {};
    const catAcc = new Map<
      GoldenCategory,
      { n: number; r1: number; r3: number; r5: number; mrr: number; ndcg3: number; precision3: number; map5: number; hitRate3: number }
    >();
    const faithfulnessScores: number[] = [];
    const abstentionByCategoryRaw: Record<string, { count: number; correctRefusals: number; wrongRefusals: number }> = {};
    let faithfulnessNote = 'Requires ANTHROPIC_API_KEY for LLM-as-judge faithfulness grading.';
    const faithfulnessSampleIds = new Set<string>();
    if (includeFaithfulness && this.llm.isConfigured()) {
      // Pick a deterministic, category-stratified sample instead of the first five
      // records (which are ordered by category and can bias the reported score).
      const groups = new Map<GoldenCategory, GoldenQuery[]>();
      for (const query of queries.filter((candidate) => candidate.category !== 'unanswerable')) {
        const group = groups.get(query.category) ?? [];
        group.push(query);
        groups.set(query.category, group);
      }
      for (const group of groups.values()) {
        if (faithfulnessSampleIds.size >= 30) break;
        if (group.length > 0) faithfulnessSampleIds.add(group[Math.floor((group.length - 1) / 2)].id);
      }
      const remaining = queries.filter(
        (query) => query.category !== 'unanswerable' && !faithfulnessSampleIds.has(query.id),
      );
      while (faithfulnessSampleIds.size < 30 && remaining.length > 0) {
        const index = Math.floor((remaining.length - 1) / 2);
        const [selected] = remaining.splice(index, 1);
        faithfulnessSampleIds.add(selected.id);
      }
      faithfulnessNote = 'Deterministic category-stratified sample of up to 30 answers; requires ANTHROPIC_API_KEY.';
    }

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

      // Evaluation uses the same answerability decision returned by retrieval and the API.
      const wouldAbstain = !res.answerable;
      const abstentionCategory = (abstentionByCategoryRaw[item.category] ??= { count: 0, correctRefusals: 0, wrongRefusals: 0 });
      abstentionCategory.count++;
      if (item.category === 'unanswerable' && wouldAbstain) abstentionCategory.correctRefusals++;
      if (item.category !== 'unanswerable' && wouldAbstain) abstentionCategory.wrongRefusals++;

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
      if (wouldAbstain) {
        falseAbstain++;
        const miss: EvalMiss = {
          id: item.id, q: item.q, category: item.category,
          expected: item.expected, gotTop3: dedupDocIds.slice(0, 3),
        };
        (wrongRefusalsByCategory[item.category] ??= []).push(miss);
      }

      const qr1 = computeRecall(dedupDocIds, item.expected, 1);
      const qr3 = computeRecall(dedupDocIds, item.expected, 3);
      const qr5 = computeRecall(dedupDocIds, item.expected, 5);
      const qmrr = computeMrr(dedupDocIds, item.expected);
      const qndcg3 = computeNdcg(dedupDocIds, item.expected, 3);
      const qndcg5 = computeNdcg(dedupDocIds, item.expected, 5);
      const qPrecision3 = computePrecision(dedupDocIds, item.expected, 3);
      const qMap5 = computeAveragePrecision(dedupDocIds, item.expected, 5);
      const qHitRate3 = qr3 > 0 ? 1 : 0;

      r1 += qr1;
      r3 += qr3;
      r5 += qr5;
      mrr += qmrr;
      ndcg3 += qndcg3;
      ndcg5 += qndcg5;
      precision3 += qPrecision3;
      map5 += qMap5;
      hitRate3 += qHitRate3;

      const acc = catAcc.get(item.category) ?? {
        n: 0,
        r1: 0,
        r3: 0,
        r5: 0,
        mrr: 0,
        ndcg3: 0,
        precision3: 0,
        map5: 0,
        hitRate3: 0,
      };
      acc.n++;
      acc.r1 += qr1;
      acc.r3 += qr3;
      acc.r5 += qr5;
      acc.mrr += qmrr;
      acc.ndcg3 += qndcg3;
      acc.precision3 += qPrecision3;
      acc.map5 += qMap5;
      acc.hitRate3 += qHitRate3;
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

      if (faithfulnessSampleIds.has(item.id) && res.hits.length > 0) {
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
        precision3: round(a.precision3 / a.n, 3),
        map5: round(a.map5 / a.n, 3),
        hitRate3: round(a.hitRate3 / a.n, 3),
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
      recall1: answerable ? round(r1 / answerable, 3) : null,
      recall3: answerable ? round(r3 / answerable, 3) : null,
      recall5: answerable ? round(r5 / answerable, 3) : null,
      mrr: answerable ? round(mrr / answerable, 3) : null,
      ndcg3: answerable ? round(ndcg3 / answerable, 3) : null,
      ndcg5: answerable ? round(ndcg5 / answerable, 3) : null,
      precision3: answerable ? round(precision3 / answerable, 3) : null,
      map5: answerable ? round(map5 / answerable, 3) : null,
      hitRate3: answerable ? round(hitRate3 / answerable, 3) : null,
      abstentionAccuracy: unanswerable ? round(trueAbstain / unanswerable, 3) : null,
      falseAbstentionRate: answerable ? round(falseAbstain / answerable, 3) : null,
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
      thresholdUsed: DEFAULT_THRESHOLDS[method],
      byCategory,
      misses: misses.slice(0, 12),
      wrongRefusalsByCategory,
      confidenceIntervals95: { hitRate3: wilsonInterval(Math.round(hitRate3), answerable), correctRefusalRate: wilsonInterval(trueAbstain, unanswerable) },
      modelChecks: this.retrieval.getMethods().answerabilityModelChecks,
      abstentionByCategory: Object.fromEntries(Object.entries(abstentionByCategoryRaw).map(([category, values]) => [category, { ...values, correctRefusalRate: category === 'unanswerable' ? round(values.correctRefusals / (values.count || 1), 3) : null, confidenceInterval95: category === 'unanswerable' ? wilsonInterval(values.correctRefusals, values.count) : null }])),
    };
  }
}
