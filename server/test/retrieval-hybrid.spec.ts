import test from 'node:test';
import assert from 'node:assert/strict';
import { RetrievalService } from '../src/retrieval/retrieval.service';
import type { DatabaseService, ChunkRecord } from '../src/database/database.service';
import type { EmbeddingService } from '../src/retrieval/embedding.service';
import type { RerankerService } from '../src/retrieval/reranker.service';
import type { IngestionService } from '../src/ingestion/ingestion.service';

function makeService() {
  const now = new Date().toISOString();
  const chunk: ChunkRecord = {
    id: 'postgres#0', documentId: 'postgres', chunkIndex: 0,
    text: 'Postgres connection pooling prevents connection exhaustion and request timeouts.',
    charStart: 0, charEnd: 78, embedding: [1, 0], metadata: { embeddingProvider: 'local-hashed' }, createdAt: now,
  };
  const db = {
    listDocuments: async () => [{ id: 'postgres', title: 'Postgres connection pooling' }],
    listChunks: async () => [chunk],
    getMode: () => 'in-memory',
  } as unknown as DatabaseService;
  const embedder = {
    embed: async (query: string) => ({ vector: /postgres|connection|pool/i.test(query) ? [1, 0] : [0, 1], provider: 'local-hashed', costUsd: 0 }),
    embedSyncLocal: () => [1, 0],
    getProviderInfo: () => ({ provider: 'local-hashed', model: 'test', dimension: 2, isExternal: false }),
  } as unknown as EmbeddingService;
  const reranker = { rerank: async (_q: string, candidates: Array<{ id: string; documentId: string; text: string; title?: string; score: number }>, k = 5) => ({ hits: candidates.slice(0, k).map((candidate) => ({ ...candidate, score: 0.9 })), provider: 'heuristic', costUsd: 0 }) } as unknown as RerankerService;
  const ingestion = { onIndexChanged: () => undefined } as unknown as IngestionService;
  return new RetrievalService(db, embedder, reranker, ingestion);
}

test('hybrid retrieval returns a grounded hit when lexical and dense channels agree', async () => {
  const service = makeService();
  const result = await service.search('Postgres connection pooling', 'hybrid', 5);
  assert.equal(result.hits[0]?.documentId, 'postgres');
  assert.match(result.provider, /local-hashed/);
});

test('hybrid retrieval abstains when every retrieval channel is below its own threshold', async () => {
  const service = makeService();
  const result = await service.search('quantum banana spacecraft', 'hybrid', 5);
  assert.deepEqual(result.hits, []);
});

test('BM25 uses its configured relevance threshold rather than returning every positive score', async () => {
  const service = makeService();
  const result = await service.search('connection', 'bm25', 5);
  assert.deepEqual(result.hits, []);
});


test('answerability gate exposes stable reason codes and signal values', async () => {
  const service = makeService();
  const result = await service.search('quantum banana spacecraft', 'hybrid', 5);
  assert.equal(result.answerable, false);
  assert.equal(result.reasonCode, 'low_word_coverage');
  assert.equal(result.gateVersion.length > 0, true);
  assert.equal(typeof result.signals.wordCoverage, 'number');
  assert.equal(typeof result.signals.trigramScore, 'number');
});

test('near-miss question is refused when only one key term overlaps', async () => {
  const service = makeService();
  const result = await service.search('Postgres password rotation date', 'hybrid', 5);
  assert.equal(result.answerable, false);
  assert.equal(result.hits.length, 0);
});
