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
var EmbeddingService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.EmbeddingService = void 0;
exports.cosineSimilarity = cosineSimilarity;
const common_1 = require("@nestjs/common");
const crypto = __importStar(require("crypto"));
const config_1 = require("../common/config");
const spend_budget_1 = require("../common/spend-budget");
/**
 * Deterministic lightweight hashed n-gram embedding fallback used ONLY when OPENAI_API_KEY
 * is not configured. It allows testing vector storage (pgvector), cosine similarity,
 * and hybrid/rerank pipelines without faking an external neural embedding API.
 */
function localHashedEmbed(text, dim) {
    const vec = new Float64Array(dim);
    const cleaned = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
    const tokens = cleaned.split(/\s+/).filter(Boolean);
    if (tokens.length === 0)
        return Array.from(vec);
    const features = [];
    for (const t of tokens) {
        features.push({ feat: `w:${t}`, weight: 1.5 });
        // Stem-like prefix for lightweight morphological overlap
        if (t.length >= 4)
            features.push({ feat: `p:${t.slice(0, 4)}`, weight: 0.7 });
        // Character trigrams for typo resilience
        const padded = ` ${t} `;
        for (let i = 0; i <= padded.length - 3; i++) {
            features.push({ feat: `g:${padded.slice(i, i + 3)}`, weight: 0.4 });
        }
    }
    for (let i = 0; i < tokens.length - 1; i++) {
        features.push({ feat: `b:${tokens[i]}_${tokens[i + 1]}`, weight: 0.9 });
    }
    for (const { feat, weight } of features) {
        // FNV-1a 32-bit signed projection (signed random projection / hashing trick)
        let h = 2166136261;
        for (let i = 0; i < feat.length; i++) {
            h ^= feat.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        const idx = Math.abs(h) % dim;
        const sign = (h & 1) === 0 ? 1 : -1;
        vec[idx] += sign * weight;
    }
    let norm = 0;
    for (let i = 0; i < dim; i++)
        norm += vec[i] * vec[i];
    norm = Math.sqrt(norm) || 1;
    return Array.from(vec, (x) => +(x / norm).toFixed(6));
}
function cosineSimilarity(a, b) {
    const len = Math.min(a.length, b.length);
    if (len === 0)
        return 0;
    let dot = 0;
    let na = 0;
    let nb = 0;
    for (let i = 0; i < len; i++) {
        dot += a[i] * b[i];
        na += a[i] * a[i];
        nb += b[i] * b[i];
    }
    const denom = Math.sqrt(na) * Math.sqrt(nb);
    return denom > 0 ? dot / denom : 0;
}
let EmbeddingService = EmbeddingService_1 = class EmbeddingService {
    logger = new common_1.Logger(EmbeddingService_1.name);
    cache = new Map();
    getProviderInfo() {
        const cfg = (0, config_1.loadConfig)();
        if (cfg.openaiApiKey) {
            return {
                provider: 'openai',
                model: cfg.embeddingModel,
                dimension: cfg.embeddingDim,
                isExternal: true,
            };
        }
        return {
            provider: 'local-hashed',
            model: 'local-signed-ngram-hash',
            dimension: cfg.embeddingDim,
            isExternal: false,
        };
    }
    async embed(text) {
        const cfg = (0, config_1.loadConfig)();
        const normalizedInput = text.slice(0, 8000);
        const inputHash = crypto.createHash('sha256').update(text).digest('hex');
        const cacheKey = `${cfg.openaiApiKey ? 'oai' : 'loc'}:${cfg.embeddingModel}:${cfg.embeddingDim}:${inputHash}`;
        const cached = this.cache.get(cacheKey);
        if (cached) {
            return { vector: cached.vector, provider: cached.provider, costUsd: 0 };
        }
        if (!cfg.openaiApiKey) {
            const vector = localHashedEmbed(text, cfg.embeddingDim);
            this.cache.set(cacheKey, { vector, provider: 'local-hashed' });
            this.evictOldestCacheEntry();
            return { vector, provider: 'local-hashed', costUsd: 0 };
        }
        (0, spend_budget_1.assertSpendBudget)(cfg.maxDailySpendUsd);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), cfg.llmTimeoutMs);
        try {
            const res = await fetch('https://api.openai.com/v1/embeddings', {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${cfg.openaiApiKey}`,
                },
                body: JSON.stringify({
                    model: cfg.embeddingModel,
                    input: text.slice(0, 8000),
                    dimensions: cfg.embeddingDim,
                }),
                signal: controller.signal,
            });
            if (!res.ok) {
                throw new Error(`OpenAI embeddings returned HTTP ${res.status}`);
            }
            const data = (await res.json());
            const vector = data?.data?.[0]?.embedding;
            if (!Array.isArray(vector) || vector.length === 0) {
                throw new Error('Malformed embedding response from OpenAI');
            }
            const promptTokens = Number(data?.usage?.prompt_tokens ?? Math.ceil(text.length / 4));
            // text-embedding-3-small pricing: $0.02 / 1M tokens
            const costUsd = (promptTokens / 1_000_000) * 0.02;
            (0, spend_budget_1.recordSpend)(costUsd);
            this.cache.set(cacheKey, { vector, provider: 'openai' });
            this.evictOldestCacheEntry();
            return { vector, provider: 'openai', costUsd };
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            this.logger.error(`Embedding provider failed: ${msg}`);
            throw new common_1.BadGatewayException(`Embedding provider failed; no fallback vector was mixed into this index: ${msg}`);
        }
        finally {
            clearTimeout(timer);
        }
    }
    embedSyncLocal(text) {
        const cfg = (0, config_1.loadConfig)();
        return localHashedEmbed(text, cfg.embeddingDim);
    }
    evictOldestCacheEntry() {
        const maxEntries = 1000;
        if (this.cache.size <= maxEntries)
            return;
        const oldestKey = this.cache.keys().next().value;
        if (oldestKey)
            this.cache.delete(oldestKey);
    }
};
exports.EmbeddingService = EmbeddingService;
exports.EmbeddingService = EmbeddingService = EmbeddingService_1 = __decorate([
    (0, common_1.Injectable)()
], EmbeddingService);
//# sourceMappingURL=embedding.service.js.map