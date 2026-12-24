import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_CORPUS } from '../src/corpus';
import { RetrievalService } from '../src/retrieval/retrieval.service';
import { EmbeddingService } from '../src/retrieval/embedding.service';
import type { ChunkRecord, DatabaseService } from '../src/database/database.service';
import type { RerankerService } from '../src/retrieval/reranker.service';
import type { IngestionService } from '../src/ingestion/ingestion.service';

test('seed corpus: relevant technical question is answerable and unrelated question is refused', async () => {
  delete process.env.OPENAI_API_KEY;
  const embedder = new EmbeddingService();
  const now = new Date().toISOString();
  const chunks: ChunkRecord[] = await Promise.all(SEED_CORPUS.map(async (doc) => ({
    id: doc.id,
    documentId: doc.id,
    chunkIndex: 0,
    text: doc.text,
    charStart: 0,
    charEnd: doc.text.length,
    embedding: (await embedder.embed(doc.text)).vector,
    metadata: { embeddingProvider: 'local-hashed' },
    createdAt: now,
  })));
  const db = {
    listDocuments: async () => SEED_CORPUS.map((doc) => ({ id: doc.id, title: doc.title })),
    listChunks: async () => chunks,
    getMode: () => 'in-memory',
  } as unknown as DatabaseService;
  const ingestion = { onIndexChanged: () => undefined } as unknown as IngestionService;
  const retrieval = new RetrievalService(db, embedder, {} as RerankerService, ingestion);

  const relevant = await retrieval.search('Postgres connection pool exhaustion PgBouncer', 'hybrid', 5);
  const unrelated = await retrieval.search('weather forecast and hiking trails near Banff', 'hybrid', 5);

  assert.equal(relevant.answerable, true);
  assert.equal(unrelated.answerable, false);
  assert.match(unrelated.reason, /No retrieval method returned a candidate above its ranking threshold/);
});
