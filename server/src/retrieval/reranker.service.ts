import { Injectable, Logger } from '@nestjs/common';
import { loadConfig } from '../common/config';
import { assertSpendBudget, recordSpend } from '../common/spend-budget';

export interface RerankCandidate {
  id: string;
  documentId: string;
  title?: string;
  text: string;
  score: number;
}

export interface RerankProviderInfo {
  provider: 'cohere' | 'heuristic';
  model: string;
  isExternal: boolean;
}

export interface RerankResult {
  hits: RerankCandidate[];
  provider: 'cohere' | 'heuristic';
  costUsd: number;
}

const STOP = new Set(
  'a an the is are was were of to in on by with and or do does did i how my it its after before for from at as that this be have has can will what why when where'.split(
    ' ',
  ),
);

function tokenizeForRerank(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((t) => !STOP.has(t));
}

function bigramSet(tokens: string[]): Set<string> {
  const s = new Set<string>();
  for (let i = 0; i < tokens.length - 1; i++) {
    s.add(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return s;
}

@Injectable()
export class RerankerService {
  private readonly logger = new Logger(RerankerService.name);

  getProviderInfo(): RerankProviderInfo {
    const cfg = loadConfig();
    if (cfg.cohereApiKey) {
      return { provider: 'cohere', model: 'rerank-english-v3.0', isExternal: true };
    }
    return {
      provider: 'heuristic',
      model: 'lexical-coverage-proximity',
      isExternal: false,
    };
  }

  async rerank(query: string, candidates: RerankCandidate[], k = 3): Promise<RerankResult> {
    if (candidates.length === 0) {
      return { hits: [], provider: this.getProviderInfo().provider, costUsd: 0 };
    }

    const cfg = loadConfig();
    if (cfg.cohereApiKey) {
      assertSpendBudget(cfg.maxDailySpendUsd);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), cfg.llmTimeoutMs);
      try {
        const res = await fetch('https://api.cohere.com/v2/rerank', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${cfg.cohereApiKey}`,
          },
          body: JSON.stringify({
            model: 'rerank-english-v3.0',
            query,
            documents: candidates.map((c) => c.text),
            top_n: Math.min(k, candidates.length),
          }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`Cohere rerank HTTP ${res.status}`);
        const data = (await res.json()) as {
          results?: Array<{ index: number; relevance_score?: number }>;
        };
        if (!Array.isArray(data?.results)) {
          throw new Error('Malformed Cohere rerank response');
        }
        const hits = data.results
          .map((r) => {
            const c = candidates[r.index];
            if (!c) return null;
            return { ...c, score: Number(r.relevance_score ?? 0) };
          })
          .filter((x): x is RerankCandidate => x !== null)
          .slice(0, k);
        // Cohere Rerank pricing estimate: ~$0.002 per search
        recordSpend(0.002);
        return { hits, provider: 'cohere', costUsd: 0.002 };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Cohere rerank failed (${msg}); falling back to heuristic reranker.`);
      } finally {
        clearTimeout(timer);
      }
    }

    return {
      hits: this.heuristicRerank(query, candidates, k),
      provider: 'heuristic',
      costUsd: 0,
    };
  }

  /**
   * Deterministic cross-feature reranker combining:
   * - base retrieval score (normalized)
   * - exact query token coverage ratio
   * - prefix/fuzzy overlap ratio (typo tolerance)
   * - adjacent bigram phrase bonus
   * - title match bonus
   */
  heuristicRerank(query: string, candidates: RerankCandidate[], k = 3): RerankCandidate[] {
    const qTokens = [...new Set(tokenizeForRerank(query))];
    if (qTokens.length === 0) return [];

    const qBigrams = bigramSet(tokenizeForRerank(query));
    const maxBase = Math.max(...candidates.map((c) => c.score), 1e-6);

    const scored = candidates.map((c) => {
      const docTokens = tokenizeForRerank(`${c.title ?? ''} ${c.text}`);
      const docSet = new Set(docTokens);
      const docBigrams = bigramSet(docTokens);

      let exactHits = 0;
      let prefixHits = 0;
      for (const qt of qTokens) {
        if (docSet.has(qt)) {
          exactHits++;
        } else if (
          qt.length >= 4 &&
          docTokens.some(
            (dt) => dt.startsWith(qt.slice(0, 4)) || qt.startsWith(dt.slice(0, 4)),
          )
        ) {
          prefixHits++;
        }
      }

      const coverage = exactHits / qTokens.length;
      const prefixCoverage = prefixHits / qTokens.length;

      let bigramHits = 0;
      for (const bg of qBigrams) {
        if (docBigrams.has(bg)) bigramHits++;
      }
      const phraseBonus = qBigrams.size > 0 ? bigramHits / qBigrams.size : 0;

      const titleLower = (c.title ?? '').toLowerCase();
      const titleHits = qTokens.filter((t) => titleLower.includes(t)).length;
      const titleBonus = titleHits / qTokens.length;

      const normBase = c.score / maxBase;
      const lexicalEvidence = exactHits + prefixHits + bigramHits;
      const finalScore =
        lexicalEvidence === 0
          ? 0.2 * normBase
          : 0.45 * normBase +
            0.3 * coverage +
            0.1 * prefixCoverage +
            0.1 * phraseBonus +
            0.05 * titleBonus;

      return { ...c, score: +finalScore.toFixed(6) };
    });

    return scored
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .slice(0, k);
  }
}
