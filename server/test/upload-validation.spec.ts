import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException } from '@nestjs/common';
import { IngestionService } from '../src/ingestion/ingestion.service';

test('ingestion rejects empty and oversized uploads before parsing', async () => {
  process.env.MAX_UPLOAD_BYTES = '1024';
  const service = new IngestionService({} as never, {} as never, {} as never, {} as never);
  try {
    await assert.rejects(
      service.ingestBuffer({ buffer: Buffer.alloc(0), filename: 'empty.txt' }),
      BadRequestException,
    );
    await assert.rejects(
      service.ingestBuffer({ buffer: Buffer.alloc(1025), filename: 'large.txt' }),
      BadRequestException,
    );
  } finally {
    delete process.env.MAX_UPLOAD_BYTES;
  }
});
