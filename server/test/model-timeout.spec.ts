import test from 'node:test';
import assert from 'node:assert/strict';
import { BadGatewayException } from '@nestjs/common';
import { LlmService } from '../src/llm/llm.service';

test('LLM timeout is surfaced as a gateway error, not an extractive fallback', async () => {
  const originalFetch = globalThis.fetch;
  process.env.ANTHROPIC_API_KEY = 'test-key';
  process.env.LLM_TIMEOUT_MS = '1000';
  globalThis.fetch = ((_url: RequestInfo | URL, init?: RequestInit) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      reject(error);
    });
  })) as typeof fetch;

  try {
    const service = new LlmService();
    await assert.rejects(
      service.generateAnswer('Explain connection pooling', [{ id: 'db-pool', documentId: 'db-pool', text: 'PgBouncer pools connections.', score: 1 }]),
      (error: unknown) => error instanceof BadGatewayException && /timed out/.test(error.message),
    );
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.LLM_TIMEOUT_MS;
  }
});
