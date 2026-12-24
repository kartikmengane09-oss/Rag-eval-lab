/** Tuned on the golden tuning split. Do not tune against held-out queries. */
export const RETRIEVAL_THRESHOLDS = {
  bm25: 1.5,
  trigram: 0.14,
  hybrid: 0, // RRF is a ranking score; answerability is decided by the gate below.
  embedding: 0.24,
  reranked: 0.36,
  answerabilityWordCoverage: 0.34,
  answerabilityTrigram: 0.10, // diagnostic only; not a hard gate
  answerabilityEmbedding: 0.28,
} as const;

export const RETRIEVAL_CONFIG_VERSION = '2026-12-25.1';
