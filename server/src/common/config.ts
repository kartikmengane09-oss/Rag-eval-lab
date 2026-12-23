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
}

export function loadConfig(): AppConfig {
  const embeddingDim = Number(
    process.env.EMBEDDING_DIM ?? (process.env.OPENAI_API_KEY ? 1536 : 256),
  );
  return {
    port: Number(process.env.PORT ?? 3000),
    databaseUrl: process.env.DATABASE_URL || undefined,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY || undefined,
    anthropicModel: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5-20251001',
    openaiApiKey: process.env.OPENAI_API_KEY || undefined,
    embeddingModel: process.env.EMBEDDING_MODEL || 'text-embedding-3-small',
    embeddingDim: Number.isFinite(embeddingDim) && embeddingDim > 0 ? embeddingDim : 256,
    cohereApiKey: process.env.COHERE_API_KEY || undefined,
    llmTimeoutMs: Math.max(1000, Number(process.env.LLM_TIMEOUT_MS ?? 15000)),
    maxUploadBytes: Math.max(1024, Number(process.env.MAX_UPLOAD_BYTES ?? 5 * 1024 * 1024)),
    defaultChunkSize: Math.max(50, Number(process.env.DEFAULT_CHUNK_SIZE ?? 400)),
    defaultChunkOverlap: Math.max(0, Number(process.env.DEFAULT_CHUNK_OVERLAP ?? 80)),
    maxAgentSteps: Math.min(8, Math.max(1, Number(process.env.MAX_AGENT_STEPS ?? 5))),
    corsOrigin: process.env.CORS_ORIGIN || '*',
  };
}
