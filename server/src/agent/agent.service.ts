import { Injectable } from '@nestjs/common';
import { loadConfig } from '../common/config';
import { detectPromptInjection } from '../common/security';
import { DatabaseService } from '../database/database.service';
import { InjectionWarning, LlmService, LlmSource } from '../llm/llm.service';
import { RetrievalMethod } from '../retrieval/dto/ask.dto';
import { RetrievalService } from '../retrieval/retrieval.service';

export interface AgentRunOptions {
  method?: RetrievalMethod;
  maxSteps?: number;
}

export interface AgentTraceStep {
  step: number;
  thought: string;
  tool: 'search' | 'refine_query' | 'read_document' | 'finish';
  input: Record<string, unknown>;
  outputSummary: string;
  latencyMs: number;
}

export interface AgentRunResult {
  question: string;
  answer: string;
  mode: 'anthropic' | 'extractive-local';
  abstained: boolean;
  stepsUsed: number;
  maxSteps: number;
  stoppedReason: 'no_relevant_source' | 'step_limit' | 'answered';
  citations: LlmSource[];
  trace: AgentTraceStep[];
  injectionWarnings: InjectionWarning[];
  latencyMs: number;
  costUsd: number;
}

const STOP = new Set(
  'a an the is are was were of to in on by with and or do does did i how my it its after before for from at as that this be have has can will what why when where about'.split(
    ' ',
  ),
);

function refineQueryLocal(original: string, alreadyTried: string[]): string {
  const words = (original.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
    (w) => w.length > 2 && !STOP.has(w),
  );
  const synonyms: Record<string, string[]> = {
    ram: ['memory', 'oomkilled'],
    crash: ['killed', 'oomkilled', 'timeout'],
    slow: ['latency', 'index', 'backlog'],
    old: ['stale', 'expired', 'ttl'],
    undo: ['rollback', 'previous'],
    hack: ['injection', 'untrusted'],
    hijack: ['injection', 'prompt'],
    duplicate: ['idempotency', 'hash'],
    cert: ['tls', 'certificate'],
    bill: ['cost', 'tokens'],
    spending: ['cost', 'tokens'],
  };

  const expanded = new Set(words);
  for (const w of words) {
    for (const syn of synonyms[w] ?? []) expanded.add(syn);
  }
  const candidate = [...expanded].join(' ');
  if (candidate && !alreadyTried.includes(candidate)) return candidate;

  // Fallback: top 3 longest keywords
  const core = [...words]
    .sort((a, b) => b.length - a.length)
    .slice(0, 3)
    .join(' ');
  return core || original;
}

@Injectable()
export class AgentService {
  constructor(
    private readonly retrieval: RetrievalService,
    private readonly db: DatabaseService,
    private readonly llm: LlmService,
  ) {}

  async run(question: string, options: AgentRunOptions = {}): Promise<AgentRunResult> {
    const startTotal = performance.now();
    const cfg = loadConfig();
    const method: RetrievalMethod = options.method ?? 'reranked';
    const maxSteps = Math.min(8, Math.max(1, options.maxSteps ?? cfg.maxAgentSteps));

    const trace: AgentTraceStep[] = [];
    const collectedSources = new Map<string, LlmSource>();
    const readDocIds = new Set<string>();
    const triedQueries: string[] = [];
    const injectionWarnings: InjectionWarning[] = [];

    let currentQuery = question.trim();
    let totalCost = 0;

    for (let step = 1; step <= maxSteps; step++) {
      // Decide next tool action deterministically so the loop is transparent and bounded.
      const stepStart = performance.now();

      if (step === 1 || (collectedSources.size === 0 && !triedQueries.includes(currentQuery))) {
        triedQueries.push(currentQuery);
        const searchRes = await this.retrieval.search(currentQuery, method, 4);
        totalCost += searchRes.costUsd;

        for (const h of searchRes.hits) {
          if (!collectedSources.has(h.documentId)) {
            collectedSources.set(h.documentId, {
              id: h.documentId,
              documentId: h.documentId,
              text: h.text,
              score: h.score,
            });
          }
        }

        const topIds = searchRes.hits
          .map((h) => `${h.documentId} (${h.score.toFixed(3)})`)
          .join(', ');
        trace.push({
          step,
          thought:
            step === 1
              ? `Search the knowledge base with "${currentQuery}" using ${method} retrieval.`
              : `Retry search with refined query "${currentQuery}".`,
          tool: 'search',
          input: { query: currentQuery, method, k: 4 },
          outputSummary:
            searchRes.hits.length > 0
              ? `Found ${searchRes.hits.length} hit(s): ${topIds}`
              : 'No hits returned above threshold.',
          latencyMs: +(performance.now() - stepStart).toFixed(2),
        });
        continue;
      }

      // If we have hits with low confidence or no hits yet, try refining query once.
      const bestScore = Math.max(0, ...[...collectedSources.values()].map((s) => s.score));
      const lowConfidence =
        collectedSources.size === 0 || (method === 'reranked' ? bestScore < 0.48 : bestScore < 0.25);

      if (lowConfidence && triedQueries.length < 2 && step < maxSteps) {
        const refined = refineQueryLocal(question, triedQueries);
        const changed = refined !== currentQuery;
        currentQuery = refined;
        trace.push({
          step,
          thought:
            collectedSources.size === 0
              ? 'Initial search returned nothing; reformulate query with key technical terms and synonyms.'
              : `Top hit score (${bestScore.toFixed(3)}) is weak; refine query to check for stronger evidence.`,
          tool: 'refine_query',
          input: { originalQuery: question, previousQueries: [...triedQueries] },
          outputSummary: changed
            ? `Refined query to "${refined}".`
            : `Query already normalized ("${refined}").`,
          latencyMs: +(performance.now() - stepStart).toFixed(2),
        });
        if (!changed && collectedSources.size === 0) break;
        continue;
      }

      // Read the top unread document in full to ground the answer and run injection check.
      const unread = [...collectedSources.values()]
        .sort((a, b) => b.score - a.score)
        .find((s) => !readDocIds.has(s.documentId));

      if (unread && readDocIds.size < 2 && step < maxSteps) {
        readDocIds.add(unread.documentId);
        const doc = await this.db.getDocument(unread.documentId);
        if (doc) {
          const scan = detectPromptInjection(doc.rawText);
          for (const sig of scan.signals) {
            injectionWarnings.push({ sourceId: doc.id, ...sig });
          }
          collectedSources.set(doc.id, {
            id: doc.id,
            documentId: doc.id,
            text: doc.rawText,
            score: unread.score,
          });
          trace.push({
            step,
            thought: `Read full document "${doc.id}" to verify complete context and scan for untrusted instructions.`,
            tool: 'read_document',
            input: { documentId: doc.id },
            outputSummary: scan.flagged
              ? `Read "${doc.title}" (${doc.rawText.length} chars). WARNING: ${scan.signals.length} prompt-injection signal(s) flagged; isolated as untrusted data.`
              : `Read "${doc.title}" (${doc.rawText.length} chars). No injection signals detected.`,
            latencyMs: +(performance.now() - stepStart).toFixed(2),
          });
          continue;
        }
      }

      // Ready to synthesize final cited answer.
      break;
    }

    const sources = [...collectedSources.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);

    const finishStart = performance.now();
    const llmRes = await this.llm.generateAnswer(question, sources);
    totalCost += llmRes.costUsd;

    for (const w of llmRes.injectionWarnings) {
      if (
        !injectionWarnings.some(
          (existing) => existing.sourceId === w.sourceId && existing.pattern === w.pattern,
        )
      ) {
        injectionWarnings.push(w);
      }
    }

    const stoppedReason: AgentRunResult['stoppedReason'] =
      sources.length === 0
        ? 'no_relevant_source'
        : trace.length >= maxSteps
          ? 'step_limit'
          : 'answered';

    trace.push({
      step: Math.min(trace.length + 1, maxSteps),
      thought:
        sources.length === 0
          ? 'No supporting documents found after search and query refinement; abstain safely.'
          : `Synthesize cited answer strictly from ${sources.length} untrusted-delimited source(s).`,
      tool: 'finish',
      input: { sourceIds: sources.map((s) => s.documentId) },
      outputSummary:
        sources.length === 0
          ? 'Abstained (no relevant source found).'
          : `Generated ${llmRes.mode} answer citing [${sources.map((s) => s.documentId).join(', ')}].`,
      latencyMs: +(performance.now() - finishStart).toFixed(2),
    });

    return {
      question,
      answer: llmRes.answer,
      mode: llmRes.mode,
      abstained: llmRes.abstained,
      stepsUsed: trace.length,
      maxSteps,
      stoppedReason,
      citations: sources,
      trace,
      injectionWarnings,
      latencyMs: +(performance.now() - startTotal).toFixed(2),
      costUsd: +totalCost.toFixed(6),
    };
  }
}
