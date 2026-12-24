import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { loadConfig } from '../common/config';
import { detectPromptInjection, InjectionSignal, sanitizeFilename } from '../common/security';
import { ChunkRecord, DatabaseService, DocumentRecord } from '../database/database.service';
import { EmbeddingService } from '../retrieval/embedding.service';
import { ChunkerService } from './chunker.service';
import { PdfParserService } from './pdf-parser.service';

export interface IngestBufferParams {
  id?: string;
  buffer: Buffer;
  filename: string;
  mimeType?: string;
  title?: string;
  chunkSize?: number;
  chunkOverlap?: number;
  skipIfDuplicate?: boolean;
}

export interface IngestTextParams {
  id?: string;
  title: string;
  filename: string;
  mimeType?: string;
  content: string;
  sizeBytes?: number;
  chunkSize?: number;
  chunkOverlap?: number;
  skipIfDuplicate?: boolean;
}

export interface ChunkSummary {
  id: string;
  chunkIndex: number;
  text: string;
  charStart: number;
  charEnd: number;
}

export interface IngestResult {
  document: Omit<DocumentRecord, 'rawText'> & { chunkCount: number };
  chunks: ChunkSummary[];
  duplicate: boolean;
  injectionWarnings: InjectionSignal[];
  embeddingProvider: string;
}

@Injectable()
export class IngestionService {
  private readonly onIndexChangedCallbacks: Array<() => void> = [];

  constructor(
    private readonly db: DatabaseService,
    private readonly chunker: ChunkerService,
    private readonly pdfParser: PdfParserService,
    private readonly embedder: EmbeddingService,
  ) {}

  onIndexChanged(cb: () => void): void {
    this.onIndexChangedCallbacks.push(cb);
  }

  private notifyIndexChanged(): void {
    for (const cb of this.onIndexChangedCallbacks) cb();
  }

  async ingestBuffer(params: IngestBufferParams): Promise<IngestResult> {
    const cfg = loadConfig();
    if (!params.buffer || params.buffer.length === 0) {
      throw new BadRequestException('File is empty.');
    }
    if (params.buffer.length > cfg.maxUploadBytes) {
      throw new BadRequestException(`File exceeds max upload size of ${cfg.maxUploadBytes} bytes.`);
    }

    const safeName = sanitizeFilename(params.filename || 'upload.txt');
    const { text, detectedMime } = await this.pdfParser.extractText(
      params.buffer,
      safeName,
      params.mimeType,
    );

    return this.ingestText({
      id: params.id,
      title: params.title || safeName.replace(/\.[^.]+$/, ''),
      filename: safeName,
      mimeType: detectedMime,
      content: text,
      sizeBytes: params.buffer.length,
      chunkSize: params.chunkSize,
      chunkOverlap: params.chunkOverlap,
      skipIfDuplicate: params.skipIfDuplicate,
    });
  }

  async ingestText(params: IngestTextParams): Promise<IngestResult> {
    const cfg = loadConfig();
    const trimmed = (params.content ?? '').trim();
    if (!trimmed) {
      throw new BadRequestException('Document content cannot be empty.');
    }

    const sizeBytes = params.sizeBytes ?? Buffer.byteLength(trimmed, 'utf8');
    if (sizeBytes > cfg.maxUploadBytes) {
      throw new BadRequestException(`Document exceeds max size of ${cfg.maxUploadBytes} bytes.`);
    }

    const contentHash = crypto.createHash('sha256').update(trimmed).digest('hex');
    const existing = await this.db.findDocumentByHash(contentHash);
    if (existing) {
      if (params.skipIfDuplicate) {
        const allChunks = (await this.db.listChunks()).filter((c) => c.documentId === existing.id);
        return {
          document: { ...this.stripRawText(existing), chunkCount: allChunks.length },
          chunks: allChunks.map((c) => ({
            id: c.id,
            chunkIndex: c.chunkIndex,
            text: c.text,
            charStart: c.charStart,
            charEnd: c.charEnd,
          })),
          duplicate: true,
          injectionWarnings: [],
          embeddingProvider: this.embedder.getProviderInfo().provider,
        };
      }
      throw new ConflictException(
        `Duplicate upload detected. Identical content already exists as document "${existing.id}".`,
      );
    }

    const chunkSize = params.chunkSize ?? cfg.defaultChunkSize;
    const chunkOverlap = params.chunkOverlap ?? cfg.defaultChunkOverlap;
    const rawChunks = this.chunker.chunk(trimmed, chunkSize, chunkOverlap);
    if (rawChunks.length === 0) {
      throw new BadRequestException('Document produced zero chunks.');
    }

    const injectionScan = detectPromptInjection(trimmed);
    const docId =
      (params.id?.trim() || this.slugify(params.title || params.filename))
        .replace(/[^a-zA-Z0-9_-]/g, '-')
        .slice(0, 64) || `doc-${contentHash.slice(0, 8)}`;

    const now = new Date().toISOString();
    const doc: DocumentRecord = {
      id: docId,
      title: params.title.trim().slice(0, 200) || docId,
      filename: sanitizeFilename(params.filename),
      mimeType: params.mimeType || 'text/plain',
      contentHash,
      rawText: trimmed,
      sizeBytes,
      injectionFlagged: injectionScan.flagged,
      metadata: {
        chunkSize,
        chunkOverlap,
        injectionSignals: injectionScan.signals,
      },
      createdAt: now,
    };

    const storedChunks: ChunkRecord[] = [];
    let lastProvider = this.embedder.getProviderInfo().provider;
    for (const rc of rawChunks) {
      const { vector, provider } = await this.embedder.embed(rc.text);
      lastProvider = provider;
      storedChunks.push({
        id: rawChunks.length === 1 ? docId : `${docId}#c${rc.index}`,
        documentId: docId,
        chunkIndex: rc.index,
        text: rc.text,
        charStart: rc.charStart,
        charEnd: rc.charEnd,
        embedding: vector,
        metadata: {
          title: doc.title,
          injectionFlagged: injectionScan.flagged,
          embeddingProvider: provider,
        },
        createdAt: now,
      });
    }

    await this.db.saveDocumentWithChunks(doc, storedChunks);
    this.notifyIndexChanged();

    return {
      document: { ...this.stripRawText(doc), chunkCount: storedChunks.length },
      chunks: storedChunks.map((c) => ({
        id: c.id,
        chunkIndex: c.chunkIndex,
        text: c.text,
        charStart: c.charStart,
        charEnd: c.charEnd,
      })),
      duplicate: false,
      injectionWarnings: injectionScan.signals,
      embeddingProvider: lastProvider,
    };
  }

  async reembedDocumentsIfProviderChanged(): Promise<number> {
    const provider = this.embedder.getProviderInfo().provider;
    const documents = await this.db.listDocuments();
    const chunks = await this.db.listChunks();
    let updated = 0;

    for (const document of documents) {
      const existing = chunks.filter((chunk) => chunk.documentId === document.id);
      if (existing.length > 0 && existing.every((chunk) => chunk.metadata.embeddingProvider === provider)) continue;

      const chunkSize = Number(document.metadata.chunkSize ?? loadConfig().defaultChunkSize);
      const chunkOverlap = Number(document.metadata.chunkOverlap ?? loadConfig().defaultChunkOverlap);
      const pieces = this.chunker.chunk(document.rawText, chunkSize, chunkOverlap);
      const rebuilt: ChunkRecord[] = [];
      for (const piece of pieces) {
        const embedded = await this.embedder.embed(piece.text);
        if (embedded.provider !== provider) {
          throw new Error(`Embedding provider changed during re-indexing (${provider} -> ${embedded.provider}).`);
        }
        rebuilt.push({
          id: pieces.length === 1 ? document.id : `${document.id}#c${piece.index}`,
          documentId: document.id,
          chunkIndex: piece.index,
          text: piece.text,
          charStart: piece.charStart,
          charEnd: piece.charEnd,
          embedding: embedded.vector,
          metadata: { ...piece, title: document.title, embeddingProvider: provider, injectionFlagged: document.injectionFlagged },
          createdAt: new Date().toISOString(),
        });
      }
      await this.db.saveDocumentWithChunks(document, rebuilt);
      updated++;
    }

    if (updated > 0) this.notifyIndexChanged();
    return updated;
  }

  async listDocuments() {
    const [docs, chunks] = await Promise.all([this.db.listDocuments(), this.db.listChunks()]);
    const counts = new Map<string, number>();
    for (const c of chunks) {
      counts.set(c.documentId, (counts.get(c.documentId) ?? 0) + 1);
    }
    return docs.map((d) => ({
      ...this.stripRawText(d),
      preview: d.rawText.slice(0, 220),
      chunkCount: counts.get(d.id) ?? 0,
    }));
  }

  async getDocument(id: string) {
    const doc = await this.db.getDocument(id);
    if (!doc) {
      throw new NotFoundException(`Document "${id}" not found.`);
    }
    const chunks = (await this.db.listChunks())
      .filter((c) => c.documentId === id)
      .sort((a, b) => a.chunkIndex - b.chunkIndex)
      .map((c) => ({
        id: c.id,
        chunkIndex: c.chunkIndex,
        text: c.text,
        charStart: c.charStart,
        charEnd: c.charEnd,
      }));
    return { ...doc, chunks };
  }

  async deleteDocument(id: string): Promise<{ deleted: true; id: string }> {
    const deleted = await this.db.deleteDocument(id);
    if (!deleted) {
      throw new NotFoundException(`Document "${id}" not found.`);
    }
    this.notifyIndexChanged();
    return { deleted: true, id };
  }

  private slugify(s: string): string {
    return s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
  }

  private stripRawText(doc: DocumentRecord): Omit<DocumentRecord, 'rawText'> {
    const { rawText: _, ...rest } = doc;
    return rest;
  }
}
