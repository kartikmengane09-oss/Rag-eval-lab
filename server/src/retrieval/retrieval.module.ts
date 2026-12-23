import { Module } from '@nestjs/common';
import { IngestionModule } from '../ingestion/ingestion.module';
import { RerankerService } from './reranker.service';
import { RetrievalController } from './retrieval.controller';
import { RetrievalService } from './retrieval.service';

@Module({
  imports: [IngestionModule],
  controllers: [RetrievalController],
  providers: [RetrievalService, RerankerService],
  exports: [RetrievalService, RerankerService],
})
export class RetrievalModule {}
