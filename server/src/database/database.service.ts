import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { Pool } from 'pg';
import { loadConfig } from '../common/config';

export type StorageMode = 'in-memory' | 'postgres-pgvector';

export interface DocumentRecord {
  id: string;
  title: string;
  filename: string;
  mimeType: string;
  contentHash: string;
  rawText: string;
  sizeBytes: number;
  injectionFlagged: boolean;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ChunkRecord {
  id: string;
  documentId: string;
  chunkIndex: number;
  text: string;
  charStart: number;
  charEnd: number;
  embedding?: number[];
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface EvalRunRecord {
  id: string;
  label: string;
  split: string;
  config: Record<string, unknown>;
  summary: unknown;
  createdAt: string;
}

export interface VectorSearchResult {
  chunk: ChunkRecord;
  score: number;
}

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private pool: Pool | null = null;
  private mode: StorageMode = 'in-memory';

  // In-memory store (used only when DATABASE_URL is unset or unreachable)
  private readonly docs = new Map<string, DocumentRecord>();
  private readonly chunks = new Map<string, ChunkRecord>();
  private readonly evalRuns = new Map<string, EvalRunRecord>();

  async onModuleInit(): Promise<void> {
    const config = loadConfig();
    if (!config.databaseUrl) {
      const message = 'DATABASE_URL is not set.';
      if (config.requireDatabase) throw new Error(`${message} Persistent storage is required in this environment.`);
      this.logger.warn(`${message} Running with in-memory storage for local development only.`);
      return;
    }

    try {
      const pool = new Pool({
        connectionString: config.databaseUrl,
        connectionTimeoutMillis: 5000,
      });
      await pool.query('SELECT 1');
      await this.runMigrations(pool);
      this.pool = pool;
      this.mode = 'postgres-pgvector';
      this.logger.log('Connected to PostgreSQL with pgvector.');
    } catch (err) {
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

  private async runMigrations(pool: Pool): Promise<void> {
    const directory = path.join(__dirname, 'migrations');
    await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    if (!fs.existsSync(directory)) throw new Error(`Migration directory not found: ${directory}`);

    const files = fs.readdirSync(directory).filter((name) => name.endsWith('.sql')).sort();
    for (const name of files) {
      const existing = await pool.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name]);
      if (existing.rowCount) continue;

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(fs.readFileSync(path.join(directory, name), 'utf8'));
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
        await client.query('COMMIT');
        this.logger.log(`Applied database migration: ${name}`);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  getMode(): StorageMode {
    return this.mode;
  }

  async findDocumentByHash(hash: string): Promise<DocumentRecord | null> {
    if (this.pool) {
      const { rows } = await this.pool.query(
        'SELECT * FROM documents WHERE content_hash = $1 LIMIT 1',
        [hash],
      );
      return rows[0] ? this.mapDocRow(rows[0]) : null;
    }
    for (const d of this.docs.values()) {
      if (d.contentHash === hash) return d;
    }
    return null;
  }

  async getDocument(id: string): Promise<DocumentRecord | null> {
    if (this.pool) {
      const { rows } = await this.pool.query(
        'SELECT * FROM documents WHERE id = $1 LIMIT 1',
        [id],
      );
      return rows[0] ? this.mapDocRow(rows[0]) : null;
    }
    return this.docs.get(id) ?? null;
  }

  async listDocuments(): Promise<DocumentRecord[]> {
    if (this.pool) {
      const { rows } = await this.pool.query('SELECT * FROM documents ORDER BY created_at ASC');
      return rows.map((r) => this.mapDocRow(r));
    }
    return [...this.docs.values()];
  }

  async saveDocumentWithChunks(doc: DocumentRecord, chunks: ChunkRecord[]): Promise<void> {
    if (this.pool) {
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO documents (id, title, filename, mime_type, content_hash, raw_text, size_bytes, injection_flagged, metadata, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           ON CONFLICT (id) DO UPDATE SET
             title = EXCLUDED.title,
             raw_text = EXCLUDED.raw_text,
             injection_flagged = EXCLUDED.injection_flagged,
             metadata = EXCLUDED.metadata`,
          [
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
          ],
        );
        await client.query('DELETE FROM chunks WHERE document_id = $1', [doc.id]);
        for (const c of chunks) {
          const vecLiteral = c.embedding ? `[${c.embedding.join(',')}]` : null;
          await client.query(
            `INSERT INTO chunks (id, document_id, chunk_index, text, char_start, char_end, embedding, metadata, created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7::vector,$8,$9)`,
            [
              c.id,
              c.documentId,
              c.chunkIndex,
              c.text,
              c.charStart,
              c.charEnd,
              vecLiteral,
              JSON.stringify(c.metadata),
              c.createdAt,
            ],
          );
        }
        await client.query('COMMIT');
        return;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    this.docs.set(doc.id, doc);
    for (const [key, existing] of this.chunks.entries()) {
      if (existing.documentId === doc.id) this.chunks.delete(key);
    }
    for (const c of chunks) {
      this.chunks.set(c.id, c);
    }
  }

  async deleteDocument(id: string): Promise<boolean> {
    if (this.pool) {
      const result = await this.pool.query('DELETE FROM documents WHERE id = $1', [id]);
      return (result.rowCount ?? 0) > 0;
    }
    const existed = this.docs.delete(id);
    for (const [key, c] of this.chunks.entries()) {
      if (c.documentId === id) this.chunks.delete(key);
    }
    return existed;
  }

  async listChunks(): Promise<ChunkRecord[]> {
    if (this.pool) {
      const { rows } = await this.pool.query(
        'SELECT * FROM chunks ORDER BY document_id ASC, chunk_index ASC',
      );
      return rows.map((r) => this.mapChunkRow(r));
    }
    return [...this.chunks.values()];
  }

  async vectorSearchPg(embedding: number[], k: number, provider?: string): Promise<VectorSearchResult[]> {
    if (!this.pool) return [];
    const vecLiteral = `[${embedding.join(',')}]`;
    const { rows } = await this.pool.query(
      `SELECT *, 1 - (embedding <=> $1::vector) AS cosine_sim
       FROM chunks
       WHERE embedding IS NOT NULL
         AND ($3::text IS NULL OR metadata->>'embeddingProvider' = $3)
       ORDER BY embedding <=> $1::vector
       LIMIT $2`,
      [vecLiteral, k, provider ?? null],
    );
    return rows.map((r) => ({
      chunk: this.mapChunkRow(r),
      score: Number(r.cosine_sim),
    }));
  }

  async saveEvalRun(run: EvalRunRecord): Promise<void> {
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO eval_runs (id, label, split, config, summary, created_at)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          run.id,
          run.label,
          run.split,
          JSON.stringify(run.config),
          JSON.stringify(run.summary),
          run.createdAt,
        ],
      );
      return;
    }
    this.evalRuns.set(run.id, run);
  }

  async listEvalRuns(): Promise<EvalRunRecord[]> {
    if (this.pool) {
      const { rows } = await this.pool.query(
        'SELECT * FROM eval_runs ORDER BY created_at DESC LIMIT 50',
      );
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

  private mapDocRow(r: Record<string, any>): DocumentRecord {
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

  private mapChunkRow(r: Record<string, any>): ChunkRecord {
    let embedding: number[] | undefined;
    if (typeof r.embedding === 'string') {
      embedding = r.embedding
        .replace(/^\[|\]$/g, '')
        .split(',')
        .filter(Boolean)
        .map(Number);
    } else if (Array.isArray(r.embedding)) {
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
}
