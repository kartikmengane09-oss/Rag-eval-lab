# Implementation status — Heizen AI Systems Internship

This archive contains a partial implementation of the requested plan. It is not a verified release.

## Implemented in this pass

- Added a separate answerability decision inside `RetrievalService`; ranking scores and answerability are no longer conflated.
- The gate uses two signals: fuzzy content-word coverage and raw trigram similarity.
- Hybrid RRF scores are ranking-only; the old `0.012` fused-score threshold is removed from the decision.
- Search results expose `reasonCode`, signal values and `gateVersion`.
- The gate is applied by the shared retrieval path used by Ask, streaming Ask, compare, agent search and evaluation.
- A model's structured `insufficientEvidence` response is now returned as an abstention instead of a server error.
- The old 12 near-miss questions were moved into tuning; a newly authored 12-question mixed set is held out.
- Evaluation metrics with no applicable denominator return `null`; the UI displays an em dash.
- The threshold tuner now tunes only the two gate thresholds against the tuning split.
- The Ask UI displays refusal reason codes and citations link to the corresponding source hit.

## Not completed / blocked

- `server/package-lock.json` and `web/package-lock.json` are absent. `npm run install:all` timed out while contacting the npm registry. Do not use `npm ci` until these lockfiles are generated and committed.
- Full TypeScript typecheck, unit/integration tests, production builds and Docker builds were not run because dependencies could not be installed.
- No measured refusal accuracy, false-refusal rate, recall, faithfulness or cost results are claimed. The 80% / 10% targets are not yet demonstrated.
- Citation IDs are checked against retrieved IDs, but claim-level entailment/support checking is not implemented.
- No real embedding/reranker comparison or 30-answer human faithfulness audit has been run. External providers require configured keys; the local hashed embedding and heuristic reranker are fallbacks, not neural models.
- The agent still uses a bounded deterministic workflow with model-assisted query refinement; model-selected search/read/finish tool orchestration and explicit time/cost budgets are not complete.
- The CI workflow still uses `npm install` because lockfiles are missing. Its regression thresholds have not been calibrated from a verified baseline.
- Postgres/pgvector integration tests, public-demo spending caps and live deployment verification remain outstanding.
- No Git commits were created. The uploaded archive contains no `.git` directory.

## Checks that did run

- TypeScript/TSX syntax transpilation: 51 source files, zero syntax diagnostics.
- JSON files parsed successfully.
- These checks do not replace `tsc --noEmit`, the test suite or production builds.
