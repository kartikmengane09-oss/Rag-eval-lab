import 'dotenv/config';
import 'reflect-metadata';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { SEED_CORPUS } from '../corpus';
import { LlmService } from '../llm/llm.service';
import { DatabaseService } from '../database/database.service';
import { ChunkerService } from '../ingestion/chunker.service';
import { IngestionService } from '../ingestion/ingestion.service';
import { PdfParserService } from '../ingestion/pdf-parser.service';
import { EmbeddingService } from '../retrieval/embedding.service';
import { RetrievalService } from '../retrieval/retrieval.service';
import { RerankerService } from '../retrieval/reranker.service';
import { GOLDEN_SET } from './golden';

// Tune only word coverage and embedding similarity on the tuning split. Never inspect test/heldout here.
const WORD_COVERAGE = [0.2, 0.25, 0.3, 0.34, 0.4, 0.5, 0.6];
const EMBEDDING = [0.18, 0.22, 0.26, 0.28, 0.32, 0.36];

async function main(): Promise<void> {
  const db = new DatabaseService();
  const embedder = new EmbeddingService();
  const ingestion = new IngestionService(db, new ChunkerService(), new PdfParserService(), embedder);
  const retrieval = new RetrievalService(db, embedder, new RerankerService(), ingestion, new LlmService());
  for (const document of SEED_CORPUS) {
    await ingestion.ingestText({
      id: document.id, title: document.title, filename: `${document.id}.md`,
      mimeType: 'text/markdown', content: document.text, skipIfDuplicate: true,
    });
  }

  const queries = GOLDEN_SET.filter((query) => query.split === 'tuning');
  let best = {
    wordCoverage: WORD_COVERAGE[0],
    embedding: EMBEDDING[0],
    balancedAccuracy: -1,
    answerableRecall: 0,
    correctRefusalRate: 0,
    wrongRefusalRate: 0,
    correctRefusals: 0,
    missedAnswerable: 0,
    falseAnswers: 0,
    wrongRefusalsByCategory: {} as Record<string, string[]>,
  };
  for (const wordCoverage of WORD_COVERAGE) {
    for (const embedding of EMBEDDING) {
      retrieval.setAnswerabilityThresholds({ wordCoverage, embedding });
      let truePositive = 0, falseNegative = 0, trueNegative = 0, falsePositive = 0;
      const wrongRefusalsByCategory: Record<string, string[]> = {};
      for (const query of queries) {
        const answerable = query.category !== 'unanswerable';
        const result = await retrieval.search(query.q, 'hybrid', 5);
        if (answerable && result.answerable) truePositive++;
        else if (answerable) {
          falseNegative++;
          (wrongRefusalsByCategory[query.category] ??= []).push(`${query.id}: ${query.q}`);
        } else if (!result.answerable) trueNegative++;
        else falsePositive++;
      }
      const answerableRecall = truePositive + falseNegative > 0
        ? truePositive / (truePositive + falseNegative) : 0;
      const correctRefusalRate = trueNegative + falsePositive > 0
        ? trueNegative / (trueNegative + falsePositive) : 0;
      const wrongRefusalRate = falseNegative + truePositive > 0
        ? falseNegative / (falseNegative + truePositive) : 0;
      const balancedAccuracy = (answerableRecall + correctRefusalRate) / 2;
      if (balancedAccuracy > best.balancedAccuracy) best = {
        wordCoverage, embedding, balancedAccuracy, answerableRecall, correctRefusalRate, wrongRefusalRate,
        correctRefusals: trueNegative, missedAnswerable: falseNegative, falseAnswers: falsePositive,
        wrongRefusalsByCategory,
      };
    }
  }

  const target = path.join(__dirname, '..', 'retrieval', 'retrieval.config.ts');
  const output = `/** Generated from the tuning split only. Review before committing. */
export const RETRIEVAL_THRESHOLDS = {
  bm25: 1.5,
  trigram: 0.14,
  hybrid: 0,
  embedding: 0.24,
  reranked: 0.36,
  answerabilityWordCoverage: ${best.wordCoverage},
  answerabilityTrigram: 0.10, // diagnostic only
  answerabilityEmbedding: ${best.embedding},
} as const;

export const RETRIEVAL_CONFIG_VERSION = 'tuned-${new Date().toISOString().slice(0, 10)}';
`;
  fs.writeFileSync(target, output);
  console.log(JSON.stringify({
    ...best,
    tuningQueries: queries.length,
    definitions: {
      answerableRecall: 'answerable questions accepted / all answerable questions',
      correctRefusalRate: 'unanswerable questions refused / all unanswerable questions',
      wrongRefusalRate: 'answerable questions refused / all answerable questions',
      falseAnswers: 'unanswerable questions accepted',
    },
  }, null, 2));
  console.log(`Updated ${target}. Thresholds were selected using tuning only; now run the test split once.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
