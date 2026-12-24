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
var DatabaseService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DatabaseService = void 0;
const common_1 = require("@nestjs/common");
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const pg_1 = require("pg");
const config_1 = require("../common/config");
let DatabaseService = DatabaseService_1 = class DatabaseService {
    logger = new common_1.Logger(DatabaseService_1.name);
    pool = null;
    mode = 'in-memory';
    // In-memory store (used only when DATABASE_URL is unset or unreachable)
    docs = new Map();
    chunks = new Map();
    evalRuns = new Map();
    async onModuleInit() {
        const config = (0, config_1.loadConfig)();
        if (!config.databaseUrl) {
            const message = 'DATABASE_URL is not set.';
            if (config.requireDatabase)
                throw new Error(`${message} Persistent storage is required in this environment.`);
            this.logger.warn(`${message} Running with in-memory storage for local development only.`);
            return;
        }
        try {
            const pool = new pg_1.Pool({
                connectionString: config.databaseUrl,
                connectionTimeoutMillis: 5000,
            });
            await pool.query('SELECT 1');
            await this.runMigrations(pool);
            this.pool = pool;
            this.mode = 'postgres-pgvector';
            this.logger.log('Connected to PostgreSQL with pgvector.');
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.logger.error(`Failed to connect to Postgres (${msg}).`);
            this.pool = null;
            this.mode = 'in-memory';
            if (config.requireDatabase) {
                throw new Error(`PostgreSQL is required but unavailable: ${msg}`);
            }
            this.logger.warn('Falling back to in-memory storage. Data will not persist across restarts.');
        }
    }
    async runMigrations(pool) {
        const directory = path.join(__dirname, 'migrations');
        await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
        if (!fs.existsSync(directory))
            throw new Error(`Migration directory not found: ${directory}`);
        const files = fs.readdirSync(directory).filter((name) => name.endsWith('.sql')).sort();
        for (const name of files) {
            const existing = await pool.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name]);
            if (existing.rowCount)
                continue;
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query(fs.readFileSync(path.join(directory, name), 'utf8'));
                await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
                await client.query('COMMIT');
                this.logger.log(`Applied database migration: ${name}`);
            }
            catch (error) {
                await client.query('ROLLBACK');
                throw error;
            }
            finally {
                client.release();
            }
        }
    }
    async onModuleDestroy() {
        if (this.pool) {
            await this.pool.end();
            this.pool = null;
        }
    }
    getMode() {
        return this.mode;
    }
    async findDocumentByHash(hash) {
        if (this.pool) {
            const { rows } = await this.pool.query('SELECT * FROM documents WHERE content_hash = $1 LIMIT 1', [hash]);
            return rows[0] ? this.mapDocRow(rows[0]) : null;
        }
        for (const d of this.docs.values()) {
            if (d.contentHash === hash)
                return d;
        }
        return null;
    }
    async getDocument(id) {
        if (this.pool) {
            const { rows } = await this.pool.query('SELECT * FROM documents WHERE id = $1 LIMIT 1', [id]);
            return rows[0] ? this.mapDocRow(rows[0]) : null;
        }
        return this.docs.get(id) ?? null;
    }
    async listDocuments() {
        if (this.pool) {
            const { rows } = await this.pool.query('SELECT * FROM documents ORDER BY created_at ASC');
            return rows.map((r) => this.mapDocRow(r));
        }
        return [...this.docs.values()];
    }
    async saveDocumentWithChunks(doc, chunks) {
        if (this.pool) {
            const client = await this.pool.connect();
            try {
                await client.query('BEGIN');
                await client.query(`INSERT INTO documents (id, title, filename, mime_type, content_hash, raw_text, size_bytes, injection_flagged, metadata, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title,
             raw_text = EXCLUDED.raw_text,
             injection_flagged = EXCLUDED.injection_flagged,
             metadata = EXCLUDED.metadata`, [
                    doc.id,
                    doc.title,
                    doc.filename,
                    doc.mimeType,
                    doc.contentHash,
                    doc.rawText,
                    doc.sizeBytes,
                    doc.injectionFlagged,
                    JSON.stringify(doc.metadata),
                    doc.createdAt,
                ]);
                await client.query('DELETE FROM chunks WHERE document_id = $1', [doc.id]);
                for (const c of chunks) {
                    const vecLiteral = c.embedding ? `[${c.embedding.join(',')}]` : null;
                    await client.query(`INSERT INTO chunks (id, document_id, chunk_index, text, char_start, char_end, embedding, metadata, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7::vector,$8,$9)`, [
                        c.id,
                        c.documentId,
                        c.chunkIndex,
                        c.text,
                        c.charStart,
                        c.charEnd,
                        vecLiteral,
                        JSON.stringify(c.metadata),
                        c.createdAt,
                    ]);
                }
                await client.query('COMMIT');
                return;
            }
            catch (err) {
                await client.query('ROLLBACK');
                throw err;
            }
            finally {
                client.release();
            }
        }
        this.docs.set(doc.id, doc);
        for (const [key, existing] of this.chunks.entries()) {
            if (existing.documentId === doc.id)
                this.chunks.delete(key);
        }
        for (const c of chunks) {
            this.chunks.set(c.id, c);
        }
    }
    async deleteDocument(id) {
        if (this.pool) {
            const result = await this.pool.query('DELETE FROM documents WHERE id = $1', [id]);
            return (result.rowCount ?? 0) > 0;
        }
        const existed = this.docs.delete(id);
        for (const [key, c] of this.chunks.entries()) {
            if (c.documentId === id)
                this.chunks.delete(key);
        }
        return existed;
    }
    async listChunks() {
        if (this.pool) {
            const { rows } = await this.pool.query('SELECT * FROM chunks ORDER BY document_id ASC, chunk_index ASC');
            return rows.map((r) => this.mapChunkRow(r));
        }
        return [...this.chunks.values()];
    }
    async vectorSearchPg(embedding, k, provider) {
        if (!this.pool)
            return [];
        const vecLiteral = `[${embedding.join(',')}]`;
        const { rows } = await this.pool.query(`SELECT *, 1 - (embedding <=> $1::vector) AS cosine_sim
       FROM chunks
       WHERE embedding IS NOT NULL
         AND ($3::text IS NULL OR metadata->>'embeddingProvider' = $3)
       ORDER BY embedding <=> $1::vector
       LIMIT $2`, [vecLiteral, k, provider ?? null]);
        return rows.map((r) => ({
            chunk: this.mapChunkRow(r),
            score: Number(r.cosine_sim),
        }));
    }
    async saveEvalRun(run) {
        if (this.pool) {
            await this.pool.query(`INSERT INTO eval_runs (id, label, split, config, summary, created_at)
         VALUES ($1,$2,$3,$4,$5,$6)`, [
                run.id,
                run.label,
                run.split,
                JSON.stringify(run.config),
                JSON.stringify(run.summary),
                run.createdAt,
            ]);
            return;
        }
        this.evalRuns.set(run.id, run);
    }
    async listEvalRuns() {
        if (this.pool) {
            const { rows } = await this.pool.query('SELECT * FROM eval_runs ORDER BY created_at DESC LIMIT 50');
            return rows.map((r) => ({
                id: r.id,
                label: r.label,
                split: r.split,
                config: r.config,
                summary: r.summary,
                createdAt: new Date(r.created_at).toISOString(),
            }));
        }
        return [...this.evalRuns.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    mapDocRow(r) {
        return {
            id: r.id,
            title: r.title,
            filename: r.filename,
            mimeType: r.mime_type,
            contentHash: r.content_hash,
            rawText: r.raw_text,
            sizeBytes: Number(r.size_bytes),
            injectionFlagged: Boolean(r.injection_flagged),
            metadata: r.metadata ?? {},
            createdAt: new Date(r.created_at).toISOString(),
        };
    }
    mapChunkRow(r) {
        let embedding;
        if (typeof r.embedding === 'string') {
            embedding = r.embedding
                .replace(/^\[|\]$/g, '')
                .split(',')
                .filter(Boolean)
                .map(Number);
        }
        else if (Array.isArray(r.embedding)) {
            embedding = r.embedding.map(Number);
        }
        return {
            id: r.id,
            documentId: r.document_id,
            chunkIndex: Number(r.chunk_index),
            text: r.text,
            charStart: Number(r.char_start),
            charEnd: Number(r.char_end),
            embedding,
            metadata: r.metadata ?? {},
            createdAt: new Date(r.created_at).toISOString(),
        };
    }
};
exports.DatabaseService = DatabaseService;
exports.DatabaseService = DatabaseService = DatabaseService_1 = __decorate([
    (0, common_1.Injectable)()
], DatabaseService);
//# sourceMappingURL=database.service.js.map