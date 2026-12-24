"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IngestionService = void 0;
const common_1 = require("@nestjs/common");
const crypto = __importStar(require("crypto"));
const config_1 = require("../common/config");
const security_1 = require("../common/security");
const database_service_1 = require("../database/database.service");
const embedding_service_1 = require("../retrieval/embedding.service");
const chunker_service_1 = require("./chunker.service");
const pdf_parser_service_1 = require("./pdf-parser.service");
let IngestionService = class IngestionService {
    db;
    chunker;
    pdfParser;
    embedder;
    onIndexChangedCallbacks = [];
    constructor(db, chunker, pdfParser, embedder) {
        this.db = db;
        this.chunker = chunker;
        this.pdfParser = pdfParser;
        this.embedder = embedder;
    }
    onIndexChanged(cb) {
        this.onIndexChangedCallbacks.push(cb);
    }
    notifyIndexChanged() {
        for (const cb of this.onIndexChangedCallbacks)
            cb();
    }
    async ingestBuffer(params) {
        const cfg = (0, config_1.loadConfig)();
        if (!params.buffer || params.buffer.length === 0) {
            throw new common_1.BadRequestException('File is empty.');
        }
        if (params.buffer.length > cfg.maxUploadBytes) {
            throw new common_1.BadRequestException(`File exceeds max upload size of ${cfg.maxUploadBytes} bytes.`);
        }
        const safeName = (0, security_1.sanitizeFilename)(params.filename || 'upload.txt');
        const { text, detectedMime } = await this.pdfParser.extractText(params.buffer, safeName, params.mimeType);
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
    async ingestText(params) {
        const cfg = (0, config_1.loadConfig)();
        const trimmed = (params.content ?? '').trim();
        if (!trimmed) {
            throw new common_1.BadRequestException('Document content cannot be empty.');
        }
        const sizeBytes = params.sizeBytes ?? Buffer.byteLength(trimmed, 'utf8');
        if (sizeBytes > cfg.maxUploadBytes) {
            throw new common_1.BadRequestException(`Document exceeds max size of ${cfg.maxUploadBytes} bytes.`);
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
            throw new common_1.ConflictException(`Duplicate upload detected. Identical content already exists as document "${existing.id}".`);
        }
        const chunkSize = params.chunkSize ?? cfg.defaultChunkSize;
        const chunkOverlap = params.chunkOverlap ?? cfg.defaultChunkOverlap;
        const rawChunks = this.chunker.chunk(trimmed, chunkSize, chunkOverlap);
        if (rawChunks.length === 0) {
            throw new common_1.BadRequestException('Document produced zero chunks.');
        }
        const injectionScan = (0, security_1.detectPromptInjection)(trimmed);
        const docId = (params.id?.trim() || this.slugify(params.title || params.filename))
            .replace(/[^a-zA-Z0-9_-]/g, '-')
            .slice(0, 64) || `doc-${contentHash.slice(0, 8)}`;
        const now = new Date().toISOString();
        const doc = {
            id: docId,
            title: params.title.trim().slice(0, 200) || docId,
            filename: (0, security_1.sanitizeFilename)(params.filename),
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
        const storedChunks = [];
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
    async reembedDocumentsIfProviderChanged() {
        const provider = this.embedder.getProviderInfo().provider;
        const documents = await this.db.listDocuments();
        const chunks = await this.db.listChunks();
        let updated = 0;
        for (const document of documents) {
            const existing = chunks.filter((chunk) => chunk.documentId === document.id);
            if (existing.length > 0 && existing.every((chunk) => chunk.metadata.embeddingProvider === provider))
                continue;
            const chunkSize = Number(document.metadata.chunkSize ?? (0, config_1.loadConfig)().defaultChunkSize);
            const chunkOverlap = Number(document.metadata.chunkOverlap ?? (0, config_1.loadConfig)().defaultChunkOverlap);
            const pieces = this.chunker.chunk(document.rawText, chunkSize, chunkOverlap);
            const rebuilt = [];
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
        if (updated > 0)
            this.notifyIndexChanged();
        return updated;
    }
    async listDocuments() {
        const [docs, chunks] = await Promise.all([this.db.listDocuments(), this.db.listChunks()]);
        const counts = new Map();
        for (const c of chunks) {
            counts.set(c.documentId, (counts.get(c.documentId) ?? 0) + 1);
        }
        return docs.map((d) => ({
            ...this.stripRawText(d),
            preview: d.rawText.slice(0, 220),
            chunkCount: counts.get(d.id) ?? 0,
        }));
    }
    async getDocument(id) {
        const doc = await this.db.getDocument(id);
        if (!doc) {
            throw new common_1.NotFoundException(`Document "${id}" not found.`);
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
    async deleteDocument(id) {
        const deleted = await this.db.deleteDocument(id);
        if (!deleted) {
            throw new common_1.NotFoundException(`Document "${id}" not found.`);
        }
        this.notifyIndexChanged();
        return { deleted: true, id };
    }
    slugify(s) {
        return s
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 40);
    }
    stripRawText(doc) {
        const { rawText: _, ...rest } = doc;
        return rest;
    }
};
exports.IngestionService = IngestionService;
exports.IngestionService = IngestionService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [database_service_1.DatabaseService,
        chunker_service_1.ChunkerService,
        pdf_parser_service_1.PdfParserService,
        embedding_service_1.EmbeddingService])
], IngestionService);
//# sourceMappingURL=ingestion.service.js.map