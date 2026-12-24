import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { IngestionController } from '../src/ingestion/ingestion.controller';
import { RetrievalController } from '../src/retrieval/retrieval.controller';

test('ask API returns the shared answerability decision and refusal reason', async () => {
  const retrieval = {
    search: async () => ({
      method: 'hybrid', answerable: false, reason: 'No retrieved source passed the configured relevance threshold.',
      hits: [], latencyMs: 2, costUsd: 0, provider: 'local',
    }),
  };
  const llm = {
    generateAnswer: async () => ({
      answer: 'No relevant source found.', citations: [], mode: 'extractive-local', abstained: true,
      costUsd: 0, latencyMs: 1, injectionWarnings: [],
    }),
  };
  const controller = new RetrievalController(retrieval as never, llm as never);
  const result = await controller.ask({ q: 'unknown fact', method: 'hybrid' } as never);
  assert.equal(result.answerable, false);
  assert.equal(result.abstained, true);
  assert.match(result.reason, /No retrieved source/);
});

test('file upload endpoint rejects requests without a file', () => {
  const controller = new IngestionController({} as never);
  assert.throws(() => controller.uploadFile(undefined, {}), BadRequestException);
});
