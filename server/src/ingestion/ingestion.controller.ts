import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { loadConfig } from '../common/config';
import { UploadFileOptionsDto, UploadTextDto } from './dto/ingest.dto';
import { IngestionService } from './ingestion.service';
import { AdminKeyGuard } from '../common/admin-key.guard';

interface UploadedFilePayload {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
}


@Controller('api/documents')
export class IngestionController {
  constructor(private readonly ingestion: IngestionService) {}

  @Get()
  list() {
    return this.ingestion.listDocuments();
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.ingestion.getDocument(id);
  }

  @Post()
  @UseGuards(AdminKeyGuard)
  uploadJson(@Body() dto: UploadTextDto) {
    return this.ingestion.ingestText({
      id: dto.id,
      title: dto.title,
      filename: dto.filename,
      content: dto.content,
      chunkSize: dto.chunkSize,
      chunkOverlap: dto.chunkOverlap,
    });
  }

  @Post('upload')
  @UseGuards(AdminKeyGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: loadConfig().maxUploadBytes },
    }),
  )
  uploadFile(
    @UploadedFile() file: UploadedFilePayload | undefined,
    @Body() options: UploadFileOptionsDto,
  ) {
    if (!file) {
      throw new BadRequestException(
        'No file uploaded. Send multipart form-data with field name "file".',
      );
    }
    return this.ingestion.ingestBuffer({
      buffer: file.buffer,
      filename: file.originalname,
      mimeType: file.mimetype,
      title: options.title,
      chunkSize: options.chunkSize,
      chunkOverlap: options.chunkOverlap,
    });
  }

  @Delete(':id')
  @UseGuards(AdminKeyGuard)
  remove(@Param('id') id: string) {
    return this.ingestion.deleteDocument(id);
  }
}
