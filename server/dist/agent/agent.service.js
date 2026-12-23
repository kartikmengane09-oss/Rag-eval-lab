"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("../common/config");
const security_1 = require("../common/security");
const database_service_1 = require("../database/database.service");
const llm_service_1 = require("../llm/llm.service");
const retrieval_service_1 = require("../retrieval/retrieval.service");
const STOP = new Set('a an the is are was were of to in on by with and or do does did i how my it its after before for from at as that this be have has can will what why when where about'.split(' '));
function refineQueryLocal(original, alreadyTried) {
    const words = (original.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(w => w.length > 2 && !STOP.has(w));
    const synonyms = {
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
        for (const syn of synonyms[w] ?? [])
            expanded.add(syn);
    }
    const candidate = [...expanded].join(' ');
    if (candidate && !alreadyTried.includes(candidate))
        return candidate;
    // Fallback: top 3 longest keywords
    const core = [...words].sort((a, b) => b.length - a.length).slice(0, 3).join(' ');
    return core || original;
}
let AgentService = class AgentService {
    retrieval;
    db;
    llm;
    constructor(retrieval, db, llm) {
        this.retrieval = retrieval;
        this.db = db;
        this.llm = llm;
    }
    async run(question, options = {}) {
        const startTotal = performance.now();
        const cfg = (0, config_1.loadConfig)();
        const method = options.method ?? 'reranked';
        const maxSteps = Math.min(8, Math.max(1, options.maxSteps ?? cfg.maxAgentSteps));
        const trace = [];
        const collectedSources = new Map();
        const readDocIds = new Set();
        const triedQueries = [];
        const injectionWarnings = [];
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
                const topIds = searchRes.hits.map(h => `${h.documentId} (${h.score.toFixed(3)})`).join(', ');
                trace.push({
                    step,
                    thought: step === 1
                        ? `Search the knowledge base with "${currentQuery}" using ${method} retrieval.`
                        : `Retry search with refined query "${currentQuery}".`,
                    tool: 'search',
                    input: { query: currentQuery, method, k: 4 },
                    outputSummary: searchRes.hits.length > 0
                        ? `Found ${searchRes.hits.length} hit(s): ${topIds}`
                        : 'No hits returned above threshold.',
                    latencyMs: +(performance.now() - stepStart).toFixed(2),
                });
                continue;
            }
            // If we have hits with low confidence or no hits yet, try refining query once.
            const bestScore = Math.max(0, ...[...collectedSources.values()].map(s => s.score));
            const lowConfidence = collectedSources.size === 0 || (method === 'reranked' ? bestScore < 0.48 : bestScore < 0.25);
            if (lowConfidence && triedQueries.length < 2 && step < maxSteps) {
                const refined = refineQueryLocal(question, triedQueries);
                const changed = refined !== currentQuery;
                currentQuery = refined;
                trace.push({
                    step,
                    thought: collectedSources.size === 0
                        ? 'Initial search returned nothing; reformulate query with key technical terms and synonyms.'
                        : `Top hit score (${bestScore.toFixed(3)}) is weak; refine query to check for stronger evidence.`,
                    tool: 'refine_query',
                    input: { originalQuery: question, previousQueries: [...triedQueries] },
                    outputSummary: changed ? `Refined query to "${refined}".` : `Query already normalized ("${refined}").`,
                    latencyMs: +(performance.now() - stepStart).toFixed(2),
                });
                if (!changed) {
                    // Avoid spinning uselessly on the same query.
                    if (collectedSources.size === 0)
                        break;
                }
                continue;
            }
            // Read the top unread document in full to ground the answer and run injection check.
            const unread = [...collectedSources.values()]
                .sort((a, b) => b.score - a.score)
                .find(s => !readDocIds.has(s.documentId));
            if (unread && readDocIds.size < 2 && step < maxSteps) {
                readDocIds.add(unread.documentId);
                const doc = await this.db.getDocument(unread.documentId);
                if (doc) {
                    const scan = (0, security_1.detectPromptInjection)(doc.rawText);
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
            if (!injectionWarnings.some(existing => existing.sourceId === w.sourceId && existing.pattern === w.pattern)) {
                injectionWarnings.push(w);
            }
        }
        const stoppedReason = sources.length === 0
            ? 'no_relevant_source'
            : trace.length >= maxSteps
                ? 'step_limit'
                : 'answered';
        trace.push({
            step: Math.min(trace.length + 1, maxSteps),
            thought: sources.length === 0
                ? 'No supporting documents found after search and query refinement; abstain safely.'
                : `Synthesize cited answer strictly from ${sources.length} untrusted-delimited source(s).`,
            tool: 'finish',
            input: { sourceIds: sources.map(s => s.documentId) },
            outputSummary: sources.length === 0
                ? 'Abstained (no relevant source found).'
                : `Generated ${llmRes.mode} answer citing [${sources.map(s => s.documentId).join(', ')}].`,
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
};
exports.AgentService = AgentService;
exports.AgentService = AgentService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [retrieval_service_1.RetrievalService,
        database_service_1.DatabaseService,
        llm_service_1.LlmService])
], AgentService);
