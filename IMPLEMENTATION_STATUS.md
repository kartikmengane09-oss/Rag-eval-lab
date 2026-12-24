# Implementation status — delivery from the uploaded archive

This file distinguishes code changes from acceptance checks that could not be run in the current environment.

## Implemented in this pass

- Hybrid retrieval now keeps the top five fused candidates and reranks them.
- Answerability is a three-outcome flow: strong lexical **or** neural embedding evidence accepts; uniformly weak signals refuse; borderline passages are adjudicated by the configured model.
- Answerability signals include word coverage, trigram similarity, BM25, embedding cosine similarity, reranker score and top-document agreement.
- A model timeout, malformed response or provider error fails closed with `model_check_failed`; missing provider configuration returns `model_check_unavailable`.
- `/api/methods` exposes model-adjudication count, added latency and cost. Evaluation reports expose those metrics, 95% Wilson intervals, category-level retrieval metrics and category-level refusal statistics.
- Threshold tuning now searches word-coverage and embedding boundaries on the tuning split only. Trigram similarity is retained as a diagnostic signal, not a mandatory gate.
- Added 98 newly authored held-out questions alongside the prior 12, for 110 held-out questions total. These are still tied to the bundled synthetic corpus, not a real external documentation set.
- LLM-as-judge faithfulness sampling increased to up to 30 answerable questions. Added a blank 30-row human citation audit template; no human audit results are claimed.
- Added a process-local daily paid-provider spending guard (`MAX_DAILY_SPEND_USD`), Nginx edge rate limiting, 5 MB body cap and reverse-proxy client IP handling. Existing admin-key upload/delete protection remains.
- Added model-timeout fail-closed test coverage and updated README with known limitations, evaluation instructions and a two-minute demo outline.

## Verification performed

- TypeScript/TSX syntax transpilation: 53 files, zero syntax diagnostics.
- `npm run typecheck`: attempted; blocked because dependencies are not installed (`TS2688: Cannot find type definition file for 'node'`).
- npm lockfile generation: attempted for server and web; npm registry access timed out. Neither lockfile was generated.
- Docker availability: Docker CLI is not installed in this environment, so fresh-clone Compose/Postgres verification could not run.
- Git availability: uploaded archive has no `.git` directory or configured remote, so commits, pushes and GitHub Actions status cannot be performed from this archive.

## Acceptance items still blocked or incomplete

1. Generate and commit `server/package-lock.json` and `web/package-lock.json` on a machine with npm registry access.
2. Run typecheck, unit tests, production builds and the CI regression job after dependencies are installed; confirm the GitHub Actions run is green.
3. Supply an authorized real documentation corpus, independently label question/source relevance, tune only on tuning data, and run the 110-question held-out set once after freezing settings.
4. Measure whether wrong refusals are at most 10% and correct refusals at least 85%. No target is claimed without the frozen evaluation output.
5. Configure provider keys and measure neural embedding/reranker quality, adjudication count, latency and spend under the real corpus.
6. Complete the 30-answer human citation audit using `evaluation/human-faithfulness-audit.csv`.
7. Replace the process-local spend ledger with a shared durable ledger or enforce provider-level account caps before multi-replica production.
8. Run Docker/Postgres from a fresh clone, deploy a public demo, test on a phone, add the demo URL and record the two-minute video.

The current archive cannot establish a green CI run, deployed demo, video, human-reviewed citations or target error rates. Do not mark those complete until the checks are run and their outputs are saved.
