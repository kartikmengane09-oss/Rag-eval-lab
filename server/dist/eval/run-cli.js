"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
require("reflect-metadata");
const corpus_1 = require("../corpus");
const database_service_1 = require("../database/database.service");
const chunker_service_1 = require("../ingestion/chunker.service");
const ingestion_service_1 = require("../ingestion/ingestion.service");
const pdf_parser_service_1 = require("../ingestion/pdf-parser.service");
const llm_service_1 = require("../llm/llm.service");
const embedding_service_1 = require("../retrieval/embedding.service");
const reranker_service_1 = require("../retrieval/reranker.service");
const retrieval_service_1 = require("../retrieval/retrieval.service");
const eval_service_1 = require("./eval.service");
async function main() {
    const splitArg = process.argv[2];
    const split = splitArg === 'tuning' || splitArg === 'heldout' || splitArg === 'all' ? splitArg : 'test';
    const db = new database_service_1.DatabaseService();
    const embedder = new embedding_service_1.EmbeddingService();
    const chunker = new chunker_service_1.ChunkerService();
    const pdfParser = new pdf_parser_service_1.PdfParserService();
    const ingestion = new ingestion_service_1.IngestionService(db, chunker, pdfParser, embedder);
    const reranker = new reranker_service_1.RerankerService();
    const llm = new llm_service_1.LlmService();
    const retrieval = new retrieval_service_1.RetrievalService(db, embedder, reranker, ingestion, llm);
    const evalService = new eval_service_1.EvalService(retrieval, db, llm);
    for (const d of corpus_1.SEED_CORPUS) {
        await ingestion.ingestText({
            id: d.id,
            title: d.title,
            filename: `${d.id}.md`,
            mimeType: 'text/markdown',
            content: d.text,
            skipIfDuplicate: true,
        });
    }
    const meta = evalService.getGoldenStats();
    console.log(`\nGolden set: ${meta.total} queries | splits: tuning=${meta.bySplit.tuning}, test=${meta.bySplit.test}, heldout=${meta.bySplit.heldout}`);
    console.log('Categories:', JSON.stringify(meta.byCategory));
    console.log(`Embedding provider: ${embedder.getProviderInfo().provider} (${embedder.getProviderInfo().model})`);
    console.log(`Reranker provider: ${reranker.getProviderInfo().provider} (${reranker.getProviderInfo().model})`);
    console.log(`LLM configured: ${llm.isConfigured()}\n`);
    const summary = await evalService.runEvaluation({ split, save: false });
    console.log(`=== Evaluation Results (split=${summary.split}, docs=${summary.corpusDocCount}) ===`);
    console.table(summary.results.map((r) => ({
        method: r.method,
        'recall@1': r.recall1,
        'recall@3': r.recall3,
        'recall@5': r.recall5,
        mrr: r.mrr,
        'nDCG@3': r.ndcg3,
        'nDCG@5': r.ndcg5,
        abstainAcc: r.abstentionAccuracy,
        falseAbstain: r.falseAbstentionRate,
        faithfulness: r.answerFaithfulness ?? 'N/A (no key)',
        avgMs: r.avgLatencyMs,
        p95Ms: r.p95LatencyMs,
        costUsd: r.costPerQueryUsd,
        modelChecks: r.modelChecks.count,
        modelCheckLatencyMs: r.modelChecks.addedLatencyMs,
        modelCheckCostUsd: r.modelChecks.costUsd,
        confidenceIntervals95: r.confidenceIntervals95,
    })));
    const hybrid = summary.results.find((result) => result.method === 'hybrid');
    if (!hybrid)
        throw new Error('Retrieval regression gate could not find hybrid results.');
    const minRecall3 = Number(process.env.RETRIEVAL_REGRESSION_MIN_RECALL3 ?? 0.4);
    const minAbstention = Number(process.env.RETRIEVAL_REGRESSION_MIN_ABSTENTION ?? 0.5);
    if (hybrid.recall3 === null || hybrid.abstentionAccuracy === null) {
        throw new Error('Retrieval regression metrics are unavailable because this split has no answerable or unanswerable questions.');
    }
    if (hybrid.recall3 < minRecall3 || hybrid.abstentionAccuracy < minAbstention) {
        throw new Error(`Retrieval regression: hybrid Recall@3=${hybrid.recall3} (min ${minRecall3}), ` +
            `abstention accuracy=${hybrid.abstentionAccuracy} (min ${minAbstention}).`);
    }
    console.log(`Retrieval regression gate passed (hybrid Recall@3=${hybrid.recall3}, abstention=${hybrid.abstentionAccuracy}).`);
    if (process.argv.includes('--json')) {
        console.log('\nJSON_SUMMARY:' + JSON.stringify(summary));
    }
}
main().catch((err) => {
    console.error(err);
    process.exit(1);
});
//# sourceMappingURL=run-cli.js.map