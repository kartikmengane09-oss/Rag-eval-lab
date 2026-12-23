import { Controller, Get } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { LlmService } from '../llm/llm.service';
import { EmbeddingService } from '../retrieval/embedding.service';
import { RerankerService } from '../retrieval/reranker.service';

@Controller('api/health')
export class HealthController {
  constructor(
    private readonly db: DatabaseService,
    private readonly llm: LlmService,
    private readonly embedder: EmbeddingService,
    private readonly reranker: RerankerService,
  ) {}

  @Get()
  async status() {
    const docs = await this.db.listDocuments();
    const chunks = await this.db.listChunks();
    return {
      ok: true,
      storage: this.db.getMode(),
      documentCount: docs.length,
      chunkCount: chunks.length,
      llm: this.llm.getModelInfo(),
      embedding: this.embedder.getProviderInfo(),
      reranker: this.reranker.getProviderInfo(),
      timestamp: new Date().toISOString(),
    };
  }
}
