# RAG Eval Lab

A full-stack lab for inspecting retrieval-augmented generation (RAG) systems. It supports document ingestion, chunking, multiple retrieval strategies, reranking, cited answers, a bounded retrieval agent, and a golden-set evaluation workflow.

> **Repository recovery note:** The backend source was restored from the supplied source tree and the missing bootstrap/seed-corpus files were reconstructed from the matching compiled artifacts. The React frontend under `web/src/` is a clean functional reconstruction based on the shipped production bundle; it is not the original authoring source. Treat it as recovered implementation, not byte-for-byte original code.

## Architecture

```text
Browser (React + Vite)
        │ /api/*
        ▼
NestJS API
 ├── Documents / ingestion ── PDF/text extraction ── chunking
 ├── Embeddings ── OpenAI text-embedding-3-small OR local hashed n-grams
 ├── Retrieval ── BM25 + character trigrams + dense vectors
 ├── Fusion ── Reciprocal Rank Fusion (RRF)
 ├── Reranking ── Cohere OR local lexical heuristic
 ├── Generation ── Anthropic OR extractive local response
 ├── Agent ── bounded search/refine/read/answer workflow
 └── Evaluation ── golden set, Recall@K, MRR, nDCG, abstention, latency, cost
        │
        ▼
PostgreSQL + pgvector
```

### Retrieval methods

- **BM25:** lexical term ranking with inverse document frequency and length normalization.
- **Trigram:** character n-gram similarity to tolerate small spelling variations.
- **Embedding:** dense vector similarity using OpenAI embeddings when configured; otherwise a deterministic local hashed n-gram representation. The local fallback is not a neural semantic embedding model.
- **Hybrid:** candidate generation from BM25, trigram and dense retrieval, followed by RRF. Each channel is thresholded in its own score space before fusion, and the fused result is checked against the configured hybrid threshold.
- **Reranked:** combines candidate lists and applies Cohere reranking when configured, otherwise a transparent lexical heuristic. The heuristic is not a cross-encoder.

### Evaluation

The 144-query golden set contains 30 exact, 30 paraphrase, 24 typo, 18 multi-document and 42 unanswerable questions. The 132 previously seen questions are split into 72 tuning and 60 test queries; the old 12 near-misses are moved into tuning. A newly written 12-question mixed set (6 answerable, 6 unanswerable) is held out. Reports include Recall@1/3/5, Precision@3, MAP@5, HitRate@3, MRR, nDCG@3/5, abstention accuracy, false-abstention rate, average/p95 latency and estimated cost. Faithfulness grading is optional and requires an Anthropic API key; it uses a deterministic category-stratified sample.

The included corpus and golden set are a development benchmark, not an independent public benchmark. Do not claim generalization from this dataset alone. For meaningful claims, add an unseen corpus, independently label relevance, freeze the test split and report repeated-run variance.

## Requirements

- Node.js 20 or newer
- npm 10 or newer
- Docker Desktop / Docker Engine only for the Compose deployment

## Local development

1. Copy `.env.example` to `.env` and add provider keys if desired.
2. Install each workspace's dependencies (this first install also creates the missing npm lockfiles; commit both generated lockfiles):

   ```bash
   npm run install:all
   ```

3. Start PostgreSQL with pgvector separately, or leave `DATABASE_URL` empty for ephemeral in-memory development mode.
4. Start the API and frontend in separate terminals:

   ```bash
   npm run dev:server
   npm run dev:web
   ```

5. Open `http://localhost:5173`. The Vite dev server proxies `/api` to `http://localhost:3000` by default.

For persistent local storage, set `DATABASE_URL`. Set `REQUIRE_DATABASE=true` to make a missing/unavailable database fail startup rather than silently falling back to memory. Production mode requires persistent storage by default; set `REQUIRE_DATABASE=false` only if ephemeral storage is intentional.

## Docker Compose

1. Copy `.env.example` to `.env`.
2. Set strong `POSTGRES_PASSWORD` and `ADMIN_API_KEY` values in `.env`.
3. Optionally add `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` and `COHERE_API_KEY`.
4. Build and start:

   ```bash
   docker compose up --build
   ```

5. Open `http://localhost:8080`.

Compose starts PostgreSQL with pgvector, waits for its health check, starts the API with persistent storage required, and serves the React application through Nginx. Nginx proxies `/api/` to the API and supports SPA route fallback. Database data is persisted in the `postgres_data` volume.

To stop the stack, run `docker compose down`. To delete the database volume as well, run `docker compose down -v` (destructive).

## Environment variables

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | API port | `3000` |
| `DATABASE_URL` | PostgreSQL connection string | unset |
| `REQUIRE_DATABASE` | Fail startup if DB is unavailable | production defaults to true |
| `CORS_ORIGIN` | Comma-separated allowed origins | `http://localhost:5173` |
| `ADMIN_API_KEY` | Protect document create/upload/delete endpoints | required in production |
| `ANTHROPIC_API_KEY` | Answer generation and faithfulness judge | unset |
| `ANTHROPIC_MODEL` | Anthropic model ID | `claude-haiku-4-5-20251001` |
| `OPENAI_API_KEY` | Neural embedding provider | unset |
| `EMBEDDING_MODEL` | Embedding model | `text-embedding-3-small` |
| `EMBEDDING_DIM` | Vector width; must match schema | `256` |
| `COHERE_API_KEY` | External reranker | unset |
| `LLM_TIMEOUT_MS` | External model timeout | `15000` |
| `MAX_UPLOAD_BYTES` | Upload size limit | `5242880` |
| `DEFAULT_CHUNK_SIZE` | Chunk size in characters | `400` |
| `DEFAULT_CHUNK_OVERLAP` | Chunk overlap in characters | `80` |
| `MAX_AGENT_STEPS` | Agent loop limit | `5` |

The initial database migration stores `vector(256)`. Migrations are applied in filename order and recorded in `schema_migrations`. `EMBEDDING_DIM` is deliberately validated as 256 to prevent runtime dimension mismatches. If changing dimensions, migrate the column and re-embed all stored chunks before changing the configured width.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Service, storage and provider status |
| `GET` | `/api/methods` | Retrieval methods, providers and thresholds |
| `GET` | `/api/documents` | List indexed documents |
| `POST` | `/api/documents` | Ingest text/Markdown JSON |
| `POST` | `/api/documents/upload` | Upload PDF/text/Markdown |
| `GET` | `/api/documents/:id` | Read a document and its chunks |
| `DELETE` | `/api/documents/:id` | Delete a document |
| `POST` | `/api/ask` | Retrieve and generate a cited answer |
| `POST` | `/api/compare` | Compare retrieval methods |
| `POST` | `/api/ask/stream` | Stream retrieval and answer events using SSE |
| `POST` | `/api/agent/ask` | Run the bounded retrieval agent |
| `GET` | `/api/evals` | Run a non-persisted evaluation summary |
| `GET` | `/api/evals/meta` | Golden-set metadata |
| `GET` | `/api/evals/runs` | Saved evaluation snapshots |
| `POST` | `/api/evals/run` | Run and persist an evaluation |

## Quality checks

```powershell
.\scripts\verify-local.ps1
```

The verification script installs dependencies (creating the two lockfiles), typechecks both apps, runs backend tests, and builds both apps. It stops at the first failure. To run interactively afterward, use `npm run dev:server` and `npm run dev:web` in separate terminals.

The backend tests use Node's built-in test runner through `tsx`. They include hybrid relevance/abstention checks. Run the checks after installing dependencies; they have not been represented as passing merely because configuration files exist.

## Engineering limitations and security notes

- Local hashed vectors and the heuristic reranker are deterministic fallbacks, not neural models. Provider names are surfaced by the API so results can be interpreted correctly.
- Prompt-injection scanning is heuristic defense-in-depth, not a security guarantee. Retrieved content remains untrusted.
- The current demo API does not implement user authentication or document-level authorization. Do not expose it directly to the public internet without adding an identity layer, authorization policy, abuse controls and audit logging.
- Configure a restrictive `CORS_ORIGIN`, enforce TLS at the edge, keep provider keys server-side, and use a strong database password.
- Faithfulness is an LLM-as-judge estimate, not ground truth. It should be interpreted alongside human review and citation checks.
- The golden dataset is authored around the bundled corpus. Report it as an internal regression benchmark, not proof of broad RAG quality.


## Engineering guardrails

- Shared API contracts live in `shared/contracts` and are imported by both the API and web app.
- Retrieval returns `answerable` and a human-readable `reason`; the API and evaluator use this same decision.
- Thresholds are centralised in `server/src/retrieval/retrieval.config.ts`. Tune them on the `tuning` split only. The `heldout` split contains near-miss questions and must not be used for tuning.
- Evaluation snapshots record the retrieval config version, commit, corpus version, LLM model and embedding provider. Set `GIT_COMMIT` and `CORPUS_VERSION` in CI/deployments for traceable runs.
- Model answers must follow a JSON schema (`answer`, `citations`, `insufficientEvidence`). Citation IDs are checked against retrieved document IDs.
- Embedding provider failures are surfaced. When the configured provider changes, existing documents are re-embedded before retrieval starts; vectors from different providers are never fused.
- Database changes are applied from ordered SQL files in `server/src/database/migrations/`.
- API requests are rate limited per server process and client IP (use a shared gateway limiter for multi-replica deployments). Set `ADMIN_API_KEY` in production; upload and delete endpoints then require `X-Admin-Key`. The Documents page has an in-memory key field and does not persist the secret.
- The agent uses an Anthropic tool call for query refinement when configured; a small keyword-only fallback is used when model tool use is unavailable.

### CI and lockfiles

The CI workflow runs type checking, tests, builds and the `test`-split retrieval regression command. It does not run the held-out split. Lockfiles must be generated and committed before CI can pass: run `npm --prefix server install` and `npm --prefix web install` with registry access, then commit both generated lockfiles. The current archive does not include lockfiles.


### Threshold tuning

Run `npm --prefix server run tune-thresholds` to evaluate a small threshold grid against the golden `tuning` split. The script writes the selected thresholds to `server/src/retrieval/retrieval.config.ts`. Review the diff, then run the `test` evaluation once. Keep `heldout` untouched until the final frozen experiment; never tune against either split.

The `/api/ask/stream` endpoint validates the complete structured model response before emitting its text in chunks. It preserves the same schema and citation checks as `/api/ask`; it is not provider-token streaming.


### Answerability gate

Retrieval ranking and answerability are separate. The shared gate evaluates the strongest indexed chunk using (1) fuzzy coverage of the question's content words and (2) raw trigram similarity. It returns `answerable`, a reason code, signal values and a gate/config version. Hybrid RRF scores are used only for ranking; they are not treated as confidence values. The gate is applied to every retrieval method, including Ask, stream, compare, agent and evaluation.

Tune only with:

```bash
npm --prefix server run tune-thresholds
```

The tuner reads only the tuning split and writes the two gate thresholds. Freeze the resulting config before running `test` once. The thresholds currently in source are starting values, not measured performance claims. The tuner reports answerable recall, correct-refusal rate, wrong-refusal rate and wrong refusals grouped by category. Do not claim the 85% correct-refusal / 10% wrong-refusal targets unless the evaluation output demonstrates them.


## Updated implementation and verification notes

### Retrieval and answerability (implementation)

- Hybrid retrieval fuses BM25, trigram and dense candidate lists, keeps the top five candidates, then reranks those passages.
- The answerability decision records word coverage, trigram score, BM25 score, embedding cosine similarity, reranker score and top-document agreement. Strong lexical evidence **or** strong neural embedding evidence can accept a question; trigram is diagnostic rather than a mandatory second gate.
- Borderline candidates are sent to a constrained model adjudicator using only the top-five passages. A malformed response, unavailable model or timeout fails closed with `model_check_failed` / `model_check_unavailable` reason codes.
- `/api/methods` exposes the process-local model-check count, added latency and estimated cost. Evaluation reports include these fields and 95% Wilson intervals for top-three hit rate and correct refusals. Results remain broken down by category.
- `npm --prefix server run tune-thresholds` tunes word-coverage and embedding boundaries on the tuning split only. It never reads test or held-out questions. For meaningful semantic scoring, configure `OPENAI_API_KEY`; local hashed vectors are a lexical fallback and are deliberately not treated as neural semantic evidence.

### Held-out evaluation

The held-out fixture now contains 110 newly written questions, including paraphrases and unanswerable near-misses. Run it exactly once after dependencies and a stable corpus are available:

```bash
npm --prefix server run eval -- heldout --json
```

The bundled corpus is still a small synthetic engineering fixture, **not an independently sourced real documentation collection**. Therefore the 110-question set does not satisfy the requested real-documentation benchmark requirement. Replace/augment `server/src/corpus.ts` with documentation you are authorized to evaluate, independently label expected document IDs, freeze the new questions, and then perform the one-time held-out run. The existing `test` set has previously been seen and is only a regression split.

### Faithfulness and human audit

Optional LLM-as-judge faithfulness evaluation samples up to 30 answerable questions using category-stratified selection and requires `ANTHROPIC_API_KEY`. The manual review template is `evaluation/human-faithfulness-audit.csv`; it intentionally contains 30 blank audit rows. A reviewer must populate the question, answer, cited passage and support verdict. No human audit is claimed complete until those rows have been reviewed.

### Deployment safeguards

- The API applies a per-client 120-request/minute process limiter; the Nginx edge applies 60 requests/minute with a small burst. Nginx body size is capped at 5 MB.
- Upload and delete endpoints require `X-Admin-Key` when configured and refuse mutations in production if no admin key is set.
- `MAX_DAILY_SPEND_USD` defaults to USD 5 and pauses paid provider calls after the process-local daily ledger reaches the cap. **This is a per-process safety rail, not a durable cross-replica or provider-account hard cap.** Set provider-side billing limits as well; replace the in-memory ledger with a shared Postgres/Redis ledger before multi-replica production.
- The API trusts one reverse proxy for client IP attribution in the supplied Compose topology. Do not put untrusted proxies in front of it without revisiting `trust proxy`.

### Results and known failures

| Acceptance item | Current status | Evidence / blocker |
|---|---|---|
| Typecheck, unit tests and build | Not verified | Workspace dependencies are not installed in this environment; npm registry installation timed out. |
| Both npm lockfiles | Not generated | Registry metadata unavailable; do not hand-author lockfiles. |
| GitHub Actions green | Not verified | Archive has no `.git` metadata or remote; cannot push or inspect a GitHub run. |
| Wrong-refusal target ≤10% | Not measured | Requires tuning on the authorized real corpus and an untouched held-out run. |
| Correct-refusal target ≥85% | Not measured | Same limitation; no target is claimed. |
| 100+ unseen questions | Partially implemented | 110 new held-out questions added, but corpus is the bundled synthetic fixture, not real docs. |
| 95% confidence intervals | Implemented in report schema | Wilson intervals for top-three hit rate and correct refusal rate. |
| Faithfulness measurement | Implemented, provider-dependent | LLM judge up to 30; requires Anthropic key. |
| 30-answer human citation audit | Template prepared, not completed | `evaluation/human-faithfulness-audit.csv`; human review is required. |
| Fresh-clone Docker + Postgres | Not verified | Docker is unavailable in this environment. |
| Public demo and video | Not delivered | No hosting credentials or recording capability supplied. |

### Two-minute demo recording outline

1. **0:00–0:20** — Show the app, corpus and document ingestion.
2. **0:20–0:50** — Ask an exact question and a reworded paraphrase; show cited passages and the retrieval signals.
3. **0:50–1:15** — Ask an unanswerable near-miss; show refusal reason code. Explain that borderline cases are adjudicated and model timeouts fail closed.
4. **1:15–1:40** — Open evaluation results; show category metrics, confidence intervals, model-check count/latency/cost and faithfulness. Clearly label synthetic-corpus results.
5. **1:40–2:00** — Show Docker Compose, upload protection, rate limits, spend cap and known limitations.

A public demo URL and a recorded video still need to be supplied/created after deployment.
