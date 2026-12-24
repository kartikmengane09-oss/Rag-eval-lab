import { Logger, MiddlewareConsumer, Module, NestModule, OnApplicationBootstrap } from '@nestjs/common';
import { AgentModule } from './agent/agent.module';
import { SEED_CORPUS } from './corpus';
import { DatabaseModule } from './database/database.module';
import { DatabaseService } from './database/database.service';
import { EvalModule } from './eval/eval.module';
import { HealthController } from './health/health.controller';
import { IngestionModule } from './ingestion/ingestion.module';
import { IngestionService } from './ingestion/ingestion.service';
import { LlmModule } from './llm/llm.module';
import { RetrievalModule } from './retrieval/retrieval.module';
import { RetrievalService } from './retrieval/retrieval.service';
import { RateLimitMiddleware } from './common/rate-limit.middleware';

@Module({
  imports: [DatabaseModule, LlmModule, IngestionModule, RetrievalModule, EvalModule, AgentModule],
  controllers: [HealthController],
  providers: [RateLimitMiddleware],
})
export class AppModule implements OnApplicationBootstrap, NestModule {
  private readonly logger = new Logger(AppModule.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly ingestion: IngestionService,
    private readonly retrieval: RetrievalService,
  ) {}

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RateLimitMiddleware).forRoutes('*');
  }

  async onApplicationBootstrap(): Promise<void> {
    const existing = await this.db.listDocuments();
    if (existing.length > 0) {
      const reindexed = await this.ingestion.reembedDocumentsIfProviderChanged();
      if (reindexed > 0) this.logger.log(`Re-embedded ${reindexed} document(s) for the active embedding provider.`);
      await this.retrieval.ensureIndex();
      return;
    }

    this.logger.log(`Seeding ${SEED_CORPUS.length} baseline engineering documents...`);
    for (const document of SEED_CORPUS) {
      await this.ingestion.ingestText({
        id: document.id,
        title: document.title,
        filename: `${document.id}.md`,
        mimeType: 'text/markdown',
        content: document.text,
        skipIfDuplicate: true,
      });
    }
    await this.retrieval.ensureIndex();
    // Evaluation is intentionally user-triggered. Running a full golden set during
    // startup can incur provider costs and make container readiness unpredictable.
  }
}
