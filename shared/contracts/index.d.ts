export type RetrievalMethod = 'bm25' | 'trigram' | 'hybrid' | 'embedding' | 'reranked';
export type AnswerMode = 'anthropic' | 'extractive-local';

export interface SourceHit {
  id: string;
  documentId: string;
  title: string;
  text: string;
  score: number;
}

export interface Answerability {
  answerable: boolean;
  reason: string;
  reasonCode?: string;
  signals?: { wordCoverage: number; trigramScore: number; bm25Score: number; embeddingSimilarity: number; rerankerScore: number; topDocumentAgreement: boolean };
  gateVersion?: string;
}

export interface AskResponse extends Answerability {
  q: string;
  method: RetrievalMethod;
  hits: SourceHit[];
  answer: string;
  citations: string[];
  mode: AnswerMode;
  abstained: boolean;
  latencyMs: number;
  retrievalLatencyMs: number;
  llmLatencyMs: number;
  costUsd: number;
  provider: string;
  injectionWarnings: Array<{ sourceId: string; pattern: string; matched: string }>;
}

export interface EvalMiss {
  id: string;
  q: string;
  category: string;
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
  split: 'tuning' | 'test' | 'heldout' | 'all';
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

export interface EvalSummary {
  id: string;
  label: string;
  split: 'tuning' | 'test' | 'heldout' | 'all';
  createdAt: string;
  corpusDocCount: number;
  results: MethodEvalReport[];
}
