import { Module } from '@nestjs/common';
import { EmbeddingService } from '../retrieval/embedding.service';
import { ChunkerService } from './chunker.service';
import { IngestionController } from './ingestion.controller';
import { IngestionService } from './ingestion.service';
import { AdminKeyGuard } from '../common/admin-key.guard';
import { PdfParserService } from './pdf-parser.service';

@Module({
  controllers: [IngestionController],
  providers: [IngestionService, ChunkerService, PdfParserService, EmbeddingService, AdminKeyGuard],
  exports: [IngestionService, ChunkerService, PdfParserService, EmbeddingService],
})
export class IngestionModule {}
