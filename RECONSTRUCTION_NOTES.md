# Reconstruction and delivery notes

## Confirmed from the uploaded archive

- The backend had most nested TypeScript source files under `server/src/`.
- The original `server/src/main.ts`, `server/src/app.module.ts` and `server/src/corpus.ts` were absent but corresponding compiled JavaScript existed under `server/dist/`; these files were reconstructed from those artifacts.
- The frontend source directory was absent. `web/src/App.tsx`, `web/src/main.tsx` and `web/src/styles.css` are a clean functional reconstruction based on the production bundle and its stylesheet, not the original source.
- Both `dist/` directories have been removed from this prepared tree and are ignored by Git.

## Important implementation changes

- Hybrid retrieval now combines BM25, trigram and dense embedding candidate lists with Reciprocal Rank Fusion.
- Each retrieval channel is filtered using its own score threshold before fusion; RRF scores are not treated as probabilities.
- BM25 and trigram now use the thresholds advertised by the API and evaluation report.
- Dense retrieval filters candidates by the embedding provider recorded in chunk metadata to avoid comparing vectors from different embedding spaces.
- Embedding cache keys use a SHA-256 hash of the complete input window rather than the first 500 characters, and the cache is bounded.
- Embedding dimension is validated against the current `vector(256)` schema.
- Production database mode fails fast when PostgreSQL is unavailable rather than silently switching to ephemeral in-memory storage.
- Multipart upload options are validated and converted to numbers.
- Faithfulness grading samples deterministically across answerable query categories instead of taking the first five eligible rows.
- The application no longer runs the full evaluation suite automatically at startup; evaluation is user-triggered to avoid unexpected provider cost and slow readiness.
- Added an HNSW cosine index for pgvector.

## Not completed in this environment

- `server/package-lock.json` and `web/package-lock.json` could not be generated because this execution environment could not resolve external hosts / reach the npm registry. Run `npm --prefix server install` and `npm --prefix web install` on a machine with registry access, then commit the generated lockfiles. Dockerfiles use `npm ci` when a lockfile exists and fall back to `npm install` only while bootstrapping.
- Dependency installation, full TypeScript typechecking, unit tests, production builds, clean Git clone and runtime startup were not completed because dependencies were not installed and GitHub/npm network access was unavailable.
- The prepared ZIP has no `.git` metadata. Apply these files to your existing clone to preserve its remote and history; do not replace the `.git` directory.
- No original frontend TypeScript/JSX source was recovered. The included React implementation recreates the visible core flows but may not match every interaction in the original bundle.

## Second-pass engineering changes

- Added the shared `@rag-eval/contracts` package for API response types used by both the server and React app. Split the UI into Ask, Agent, Documents and Evaluation components.
- `SearchResult` now carries one `answerable` flag and a reason. The Ask API and evaluator consume that same retrieval decision; the API refusal flag is derived from it.
- Added structured model output validation (`answer`, `citations`, `insufficientEvidence`) and reject citations that were not among retrieved document IDs. Stream responses use the same validated path before emitting text chunks.
- Added native Anthropic tool use for agent query refinement, with a short deterministic keyword fallback when tool use is not configured or fails.
- Embedding provider errors now fail visibly instead of silently falling back. Startup re-embeds stored documents if the active provider differs from the index provider.
- Added a tuning-only threshold generation script, a held-out near-miss split, and version metadata for saved evaluation runs.
- Added ordered SQL migrations, API rate limiting, and an `ADMIN_API_KEY` guard for document mutations.
- Added CI for type checking, tests, builds and test/held-out retrieval regression checks.
- Added tests for the real seed corpus, shared answerability behavior, controller endpoints, malformed structured answers, citation validation, model timeout behavior and prompt injection.

## Verification status for this pass

- TypeScript/TSX syntax transpilation: passed for 50 source/test files.
- Package/tsconfig JSON parsing: passed.
- Docker Compose and CI YAML parsing: passed.
- Full dependency-backed typecheck, test execution, builds, Docker build and runtime checks: not run. The npm registry could not be reached, so dependencies and lockfiles could not be installed/generated. CI is configured with `npm install` until lockfiles are generated; then switch those steps to `npm ci`.
- The repository archive still has no Git metadata; no commit or push was made.
