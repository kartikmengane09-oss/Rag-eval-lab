import 'dotenv/config';
import 'reflect-metadata';
import { SEED_CORPUS } from '../corpus';
import { DatabaseService } from '../database/database.service';
import { ChunkerService } from '../ingestion/chunker.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { PdfParserService } from '../ingestion/pdf-parser.service';
import { LlmService } from '../llm/llm.service';
import { EmbeddingService } from '../retrieval/embedding.service';
import { RerankerService } from '../retrieval/reranker.service';
import { RetrievalService } from '../retrieval/retrieval.service';
import { EvalService, EvalSplit } from './eval.service';

async function main(): Promise<void> {
  const splitArg = process.argv[2];
  const split: EvalSplit = splitArg === 'tuning' || splitArg === 'heldout' || splitArg === 'all' ? splitArg : 'test';

  const db = new DatabaseService();
  const embedder = new EmbeddingService();
  const chunker = new ChunkerService();
  const pdfParser = new PdfParserService();
  const ingestion = new IngestionService(db, chunker, pdfParser, embedder);
  const reranker = new RerankerService();
  const llm = new LlmService();
  const retrieval = new RetrievalService(db, embedder, reranker, ingestion, llm);
  const evalService = new EvalService(retrieval, db, llm);

  for (const d of SEED_CORPUS) {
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
  console.log(
    `\nGolden set: ${meta.total} queries | splits: tuning=${meta.bySplit.tuning}, test=${meta.bySplit.test}, heldout=${meta.bySplit.heldout}`,
  );
  console.log('Categories:', JSON.stringify(meta.byCategory));
  console.log(
    `Embedding provider: ${embedder.getProviderInfo().provider} (${embedder.getProviderInfo().model})`,
  );
  console.log(
    `Reranker provider: ${reranker.getProviderInfo().provider} (${reranker.getProviderInfo().model})`,
  );
  console.log(`LLM configured: ${llm.isConfigured()}\n`);

  const summary = await evalService.runEvaluation({ split, save: false });
  console.log(`=== Evaluation Results (split=${summary.split}, docs=${summary.corpusDocCount}) ===`);
  console.table(
    summary.results.map((r) => ({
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
    })),
  );

  const hybrid = summary.results.find((result) => result.method === 'hybrid');
  if (!hybrid) throw new Error('Retrieval regression gate could not find hybrid results.');
  const minRecall3 = Number(process.env.RETRIEVAL_REGRESSION_MIN_RECALL3 ?? 0.4);
  const minAbstention = Number(process.env.RETRIEVAL_REGRESSION_MIN_ABSTENTION ?? 0.5);
  if (hybrid.recall3 === null || hybrid.abstentionAccuracy === null) {
    throw new Error('Retrieval regression metrics are unavailable because this split has no answerable or unanswerable questions.');
  }
  if (hybrid.recall3 < minRecall3 || hybrid.abstentionAccuracy < minAbstention) {
    throw new Error(
      `Retrieval regression: hybrid Recall@3=${hybrid.recall3} (min ${minRecall3}), ` +
      `abstention accuracy=${hybrid.abstentionAccuracy} (min ${minAbstention}).`,
    );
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
