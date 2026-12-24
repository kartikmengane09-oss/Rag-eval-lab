# Phase completion checklist

A source change is not proof that its acceptance test passed.

## Fix 1 — Green build
- [x] Regression assertion checks the stable `reasonCode` (`low_word_coverage`).
- [ ] Generate and commit both workspace lockfiles.
- [ ] Run typecheck, tests and production builds.
- [ ] Push and confirm GitHub Actions passes.

## Fix 2 — Wrong refusals
- [x] Hybrid retrieval fuses lexical, trigram and dense candidates; keeps top five and reranks them.
- [x] Accept strong lexical evidence OR strong neural embedding evidence.
- [x] Refuse when all evidence signals are weak.
- [x] Send borderline passages to model adjudication.
- [x] Fail closed with a reason code on model timeout/failure.
- [x] Expose model-check count, latency and cost.
- [x] Tune word-coverage and embedding boundaries on tuning split only.
- [ ] Measure the <=10% wrong-refusal and >=85% correct-refusal targets on frozen real-documentation evaluation.

## Fix 3 — Trustworthy evaluation
- [x] Add 110 newly authored held-out questions.
- [x] Add 95% Wilson confidence intervals and category-level refusal reporting.
- [ ] Replace synthetic seed fixture with authorized real documentation and independently label relevance.
- [ ] Run the fresh held-out set once after settings are frozen; preserve the output.

## Fix 4 — Grounded answers
- [x] Add optional faithfulness grading over up to 30 stratified answers.
- [x] Add 30-row manual citation audit template.
- [ ] Run model-based faithfulness evaluation with configured provider.
- [ ] Hand-check 30 answers and cited passages; record verdicts.

## Fix 5 — Proof it runs
- [x] Add edge/API rate limits, upload size cap and admin-key protected mutations.
- [x] Add process-local daily paid-provider spend guard.
- [ ] Add durable shared spending ledger/provider account cap for production replicas.
- [ ] Verify Docker + Postgres from a fresh clone.
- [ ] Deploy and health-check public demo.

## Fix 6 — Presentation
- [x] README includes evaluation instructions, known failures/tradeoffs and a two-minute recording outline.
- [ ] Add a real deployed demo URL.
- [ ] Record and attach the two-minute video.
