import test from 'node:test';
import assert from 'node:assert/strict';
import { BadGatewayException } from '@nestjs/common';
import { parseStructuredAnswer } from '../src/llm/llm.service';

test('structured answer accepts only citations from retrieved documents', () => {
  const result = parseStructuredAnswer(
    JSON.stringify({ answer: 'Use PgBouncer.', citations: ['db-pool'], insufficientEvidence: false }),
    ['db-pool', 'db-index'],
  );
  assert.deepEqual(result.citations, ['db-pool']);
  assert.equal(result.insufficientEvidence, false);
});

test('structured answer rejects hallucinated citation IDs', () => {
  assert.throws(
    () => parseStructuredAnswer(JSON.stringify({ answer: 'Claim.', citations: ['secret-doc'], insufficientEvidence: false }), ['db-pool']),
    BadGatewayException,
  );
});

test('structured answer rejects malformed schema', () => {
  assert.throws(() => parseStructuredAnswer('{"answer":"No citations"}', ['db-pool']), BadGatewayException);
});
