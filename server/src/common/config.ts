export interface AppConfig {
  port: number;
  databaseUrl?: string;
  anthropicApiKey?: string;
  anthropicModel: string;
  openaiApiKey?: string;
  embeddingModel: string;
  embeddingDim: number;
  cohereApiKey?: string;
  llmTimeoutMs: number;
  maxUploadBytes: number;
  defaultChunkSize: number;
  defaultChunkOverlap: number;
  maxAgentSteps: number;
  corsOrigin: string;
  requireDatabase: boolean;
  adminApiKey?: string;
  maxDailySpendUsd: number;
}

export function loadConfig(): AppConfig {
  // The initial database migration uses vector(256); keep the API aligned.
  const embeddingDim = Number(process.env.EMBEDDING_DIM ?? 256);
  if (embeddingDim !== 256) {
    throw new Error('EMBEDDING_DIM must be 256 because the current pgvector schema uses vector(256).');
  }
  const requireDatabase =
    process.env.REQUIRE_DATABASE === 'true' ||
    (process.env.NODE_ENV === 'production' && process.env.REQUIRE_DATABASE !== 'false');
  return {
    port: Number(process.env.PORT ?? 3000),
    databaseUrl: process.env.DATABASE_URL || undefined,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || undefined,
    anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5-20251001',
    openaiApiKey: process.env.OPENAI_API_KEY || undefined,
    embeddingModel: process.env.EMBEDDING_MODEL || 'text-embedding-3-small',
    embeddingDim,
    cohereApiKey: process.env.COHERE_API_KEY || undefined,
    llmTimeoutMs: Math.max(1000, Number(process.env.LLM_TIMEOUT_MS ?? 15000)),
    maxUploadBytes: Math.max(1024, Number(process.env.MAX_UPLOAD_BYTES ?? 5 * 1024 * 1024)),
    defaultChunkSize: Math.max(50, Number(process.env.DEFAULT_CHUNK_SIZE ?? 400)),
    defaultChunkOverlap: Math.max(0, Number(process.env.DEFAULT_CHUNK_OVERLAP ?? 80)),
    maxAgentSteps: Math.min(8, Math.max(1, Number(process.env.MAX_AGENT_STEPS ?? 5))),
    corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    requireDatabase,
    adminApiKey: process.env.ADMIN_API_KEY || undefined,
    maxDailySpendUsd: Math.max(0, Number(process.env.MAX_DAILY_SPEND_USD ?? 5)),
  };
}
