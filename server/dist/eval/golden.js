"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GOLDEN_SET = void 0;
/**
 * 120-query golden evaluation set covering 30 engineering/AI-systems docs.
 * Stratified 50/50 into deterministic `tuning` (60) and `test` (60) splits.
 *
 * Breakdown:
 * - 30 exact / keyword queries (15 tuning, 15 test)
 * - 30 paraphrase queries (15 tuning, 15 test)
 * - 24 typo queries (12 tuning, 12 test)
 * - 18 multi-document queries (9 tuning, 9 test)
 * - 18 unanswerable queries (9 tuning, 9 test)
 */
const RAW_GOLDEN = [
    // ---- EXACT / KEYWORD (30) ----
    { q: 'how do I roll back a deployment image tag', expected: ['deploy'], category: 'exact' },
    { q: 'Postgres connection pool exhaustion PgBouncer', expected: ['db-pool'], category: 'exact' },
    { q: 'pod killed with OOMKilled memory limit', expected: ['oom'], category: 'exact' },
    { q: 'expired JWT tokens return 401 refresh token', expected: ['auth'], category: 'exact' },
    { q: 'API returns 429 rate limit exponential backoff', expected: ['rate'], category: 'exact' },
    { q: 'Redis key was not invalidated stale data', expected: ['cache'], category: 'exact' },
    { q: 'Browser CORS Access-Control-Allow-Origin preflight', expected: ['cors'], category: 'exact' },
    { q: 'disk full unrotated logs logrotate retention', expected: ['disk'], category: 'exact' },
    { q: 'DNS records TTL expires old addresses', expected: ['dns'], category: 'exact' },
    { q: 'growing job queue poison messages dead-letter', expected: ['queue'], category: 'exact' },
    { q: 'overlapping chunks 300 to 600 tokens sentence boundaries', expected: ['rag-chunk'], category: 'exact' },
    { q: 'Reciprocal Rank Fusion BM25 hybrid retrieval', expected: ['rag-hybrid'], category: 'exact' },
    { q: 'cross-encoder reranker precision nDCG top 20', expected: ['rag-rerank'], category: 'exact' },
    { q: 'RAG evaluation metrics Recall MRR answer faithfulness', expected: ['rag-eval'], category: 'exact' },
    { q: 'pgvector HNSW vs IVFFlat cosine distance', expected: ['pgvector'], category: 'exact' },
    { q: 'prompt injection untrusted data XML delimiters', expected: ['prompt-inj'], category: 'exact' },
    { q: 'agent observe-think-act loop step limit trace', expected: ['agent-loop'], category: 'exact' },
    { q: 'LLM AbortController timeout invalid JSON schema', expected: ['llm-timeout'], category: 'exact' },
    { q: 'Server-Sent Events SSE text/event-stream token deltas', expected: ['sse-stream'], category: 'exact' },
    { q: 'SHA-256 deduplication Idempotency-Key header', expected: ['idempotency'], category: 'exact' },
    { q: 'EXPLAIN ANALYZE composite B-tree index N+1', expected: ['db-index'], category: 'exact' },
    { q: 'expand-and-contract zero-downtime schema migration', expected: ['db-migrate'], category: 'exact' },
    { q: 'expired TLS certificate ACME cert-manager', expected: ['tls-cert'], category: 'exact' },
    { q: '502 Bad Gateway liveness readiness probes', expected: ['load-bal'], category: 'exact' },
    { q: 'CI pipeline regression checks pull request', expected: ['ci-cd'], category: 'exact' },
    { q: 'multi-stage Docker build non-root user', expected: ['docker-sec'], category: 'exact' },
    { q: 'structured JSON logs p95 p99 correlation IDs', expected: ['obs-trace'], category: 'exact' },
    { q: 'RBAC server-side least privilege authorization', expected: ['rbac-sec'], category: 'exact' },
    { q: 'webhook HMAC signature constant-time comparison', expected: ['webhook'], category: 'exact' },
    { q: 'caching embeddings smaller models max_tokens cost', expected: ['cost-opt'], category: 'exact' },
    // ---- PARAPHRASE (30) ----
    { q: 'undo a broken release safely without touching live servers', expected: ['deploy'], category: 'paraphrase' },
    { q: 'too many open database sessions causing timeouts', expected: ['db-pool'], category: 'paraphrase' },
    { q: 'container keeps crashing because RAM ran out', expected: ['oom'], category: 'paraphrase' },
    { q: 'user keeps getting logged out when session key expires', expected: ['auth'], category: 'paraphrase' },
    { q: 'caller is sending traffic too fast and getting throttled', expected: ['rate'], category: 'paraphrase' },
    { q: 'customers still see outdated info right after saving changes', expected: ['cache'], category: 'paraphrase' },
    { q: 'web app in chrome blocked from calling backend domain', expected: ['cors'], category: 'paraphrase' },
    { q: 'server ran out of storage space from old files', expected: ['disk'], category: 'paraphrase' },
    { q: 'website domain still routes to the previous IP', expected: ['dns'], category: 'paraphrase' },
    { q: 'background tasks are piling up faster than we finish them', expected: ['queue'], category: 'paraphrase' },
    { q: 'how big should I slice PDFs so meaning is not cut in half', expected: ['rag-chunk'], category: 'paraphrase' },
    { q: 'merge keyword search and vector search results fairly', expected: ['rag-hybrid'], category: 'paraphrase' },
    { q: 'improve top result ordering after initial search', expected: ['rag-rerank'], category: 'paraphrase' },
    { q: 'measure if our chatbot is grounded and knows when to refuse', expected: ['rag-eval'], category: 'paraphrase' },
    { q: 'choose the right approximate nearest neighbor index in Postgres', expected: ['pgvector'], category: 'paraphrase' },
    { q: 'stop malicious text inside uploaded docs from hijacking the model', expected: ['prompt-inj'], category: 'paraphrase' },
    { q: 'prevent an autonomous workflow from looping forever', expected: ['agent-loop'], category: 'paraphrase' },
    { q: 'handle hanging AI calls and broken JSON replies', expected: ['llm-timeout'], category: 'paraphrase' },
    { q: 'push generated words to the UI as they arrive', expected: ['sse-stream'], category: 'paraphrase' },
    { q: 'avoid storing the same file twice when users double click', expected: ['idempotency'], category: 'paraphrase' },
    { q: 'speed up sluggish table lookups caused by full scans', expected: ['db-index'], category: 'paraphrase' },
    { q: 'rename or add columns in production without downtime', expected: ['db-migrate'], category: 'paraphrase' },
    { q: 'HTTPS suddenly fails because security cert went out of date', expected: ['tls-cert'], category: 'paraphrase' },
    { q: 'stop proxy from sending users to pods that are shutting down', expected: ['load-bal'], category: 'paraphrase' },
    { q: 'automate checks so bad PRs cannot merge to main', expected: ['ci-cd'], category: 'paraphrase' },
    { q: 'shrink container image size and avoid running as admin', expected: ['docker-sec'], category: 'paraphrase' },
    { q: 'follow one slow request across multiple microservices', expected: ['obs-trace'], category: 'paraphrase' },
    { q: 'make sure regular users cannot access admin endpoints', expected: ['rbac-sec'], category: 'paraphrase' },
    { q: 'prove an incoming callback really came from the third party', expected: ['webhook'], category: 'paraphrase' },
    { q: 'bring down monthly AI API spending without hurting quality', expected: ['cost-opt'], category: 'paraphrase' },
    // ---- TYPOS (24) ----
    { q: 'rolback bad deploymnt prevous imge tag', expected: ['deploy'], category: 'typo' },
    { q: 'postgress conection pool exaustion pgbouncer', expected: ['db-pool'], category: 'typo' },
    { q: 'oomkiled pod memry limt heap profle', expected: ['oom'], category: 'typo' },
    { q: 'expird jwt tokn 401 refesh cookie', expected: ['auth'], category: 'typo' },
    { q: 'ratelimit 429 exponetial backof jiter', expected: ['rate'], category: 'typo' },
    { q: 'reddis cahce invalidtion stlae data', expected: ['cache'], category: 'typo' },
    { q: 'brower cors heders preflght orgin', expected: ['cors'], category: 'typo' },
    { q: 'logrotat disk ful unrotatd logs retension', expected: ['disk'], category: 'typo' },
    { q: 'dns propogation ttl expirs recrds', expected: ['dns'], category: 'typo' },
    { q: 'wrkrs queue backlg poisn mesages', expected: ['queue'], category: 'typo' },
    { q: 'chunkng overlp sentnce boundries', expected: ['rag-chunk'], category: 'typo' },
    { q: 'reciprocl rank fuson bm25 hybrd', expected: ['rag-hybrid'], category: 'typo' },
    { q: 'rerankr cross encodr precison ndcg', expected: ['rag-rerank'], category: 'typo' },
    { q: 'pgvectr hnsw ivfflat cosin distnce', expected: ['pgvector'], category: 'typo' },
    { q: 'promt injction untrustd xml delimeter', expected: ['prompt-inj'], category: 'typo' },
    { q: 'agnt tool lop step limt trce', expected: ['agent-loop'], category: 'typo' },
    { q: 'abortcontroler llm timout malfrmed json', expected: ['llm-timeout'], category: 'typo' },
    { q: 'server sent evnts sse streming tokens', expected: ['sse-stream'], category: 'typo' },
    { q: 'idempotncy key sha256 duplcate uplod', expected: ['idempotency'], category: 'typo' },
    { q: 'explian analize btree indx seq scan', expected: ['db-index'], category: 'typo' },
    { q: 'schem migraton expnd contrct backfil', expected: ['db-migrate'], category: 'typo' },
    { q: 'tls certficte acme renewl expry', expected: ['tls-cert'], category: 'typo' },
    { q: 'dockr multstage nonrot secrts', expected: ['docker-sec'], category: 'typo' },
    { q: 'webhok hmac signatre constnt time', expected: ['webhook'], category: 'typo' },
    // ---- MULTI-DOCUMENT (18) ----
    { q: 'combine hybrid retrieval with cross-encoder reranking for higher nDCG', expected: ['rag-hybrid', 'rag-rerank'], category: 'multi_doc' },
    { q: 'chunk documents and store their vectors with pgvector HNSW index', expected: ['rag-chunk', 'pgvector'], category: 'multi_doc' },
    { q: 'defend an agent tool loop against prompt injection in retrieved docs', expected: ['agent-loop', 'prompt-inj'], category: 'multi_doc' },
    { q: 'stream LLM answers with SSE while handling timeouts and bad JSON', expected: ['sse-stream', 'llm-timeout'], category: 'multi_doc' },
    { q: 'evaluate RAG retrieval quality and optimize LLM token costs', expected: ['rag-eval', 'cost-opt'], category: 'multi_doc' },
    { q: 'prevent duplicate webhook processing using idempotency keys and HMAC verification', expected: ['idempotency', 'webhook'], category: 'multi_doc' },
    { q: 'handle database connection pools and slow SQL indexes in Postgres', expected: ['db-pool', 'db-index'], category: 'multi_doc' },
    { q: 'run zero-downtime migrations and roll back bad deployments safely', expected: ['db-migrate', 'deploy'], category: 'multi_doc' },
    { q: 'prevent 502 errors during deploy with readiness probes and log rotation', expected: ['load-bal', 'disk'], category: 'multi_doc' },
    { q: 'secure API endpoints with JWT refresh tokens and server-side RBAC', expected: ['auth', 'rbac-sec'], category: 'multi_doc' },
    { q: 'retry rate limited 429 API calls and enqueue background jobs safely', expected: ['rate', 'queue'], category: 'multi_doc' },
    { q: 'fix browser CORS errors and expired TLS certificates on an API domain', expected: ['cors', 'tls-cert'], category: 'multi_doc' },
    { q: 'build Docker images in CI/CD pipelines with regression eval checks', expected: ['docker-sec', 'ci-cd'], category: 'multi_doc' },
    { q: 'monitor pod OOMKilled crashes with structured logs and p95 latency traces', expected: ['oom', 'obs-trace'], category: 'multi_doc' },
    { q: 'invalidate stale Redis cache entries after DNS cutovers', expected: ['cache', 'dns'], category: 'multi_doc' },
    { q: 'chunking overlap and hybrid RRF fusion for better Recall@3', expected: ['rag-chunk', 'rag-hybrid'], category: 'multi_doc' },
    { q: 'reduce LLM cost by caching embeddings and streaming responses via SSE', expected: ['cost-opt', 'sse-stream'], category: 'multi_doc' },
    { q: 'verify JWT auth and enforce least-privilege RBAC for document uploads', expected: ['auth', 'rbac-sec'], category: 'multi_doc' },
    // ---- UNANSWERABLE (18) ----
    { q: 'what is the weather forecast in Tokyo tomorrow', expected: [], category: 'unanswerable' },
    { q: 'who won the FIFA World Cup in 2018', expected: [], category: 'unanswerable' },
    { q: 'give me a vegetarian pasta recipe with basil', expected: [], category: 'unanswerable' },
    { q: 'how much does an iPhone Pro Max cost in India', expected: [], category: 'unanswerable' },
    { q: 'what is our company vacation policy for interns', expected: [], category: 'unanswerable' },
    { q: 'explain quantum entanglement in string theory', expected: [], category: 'unanswerable' },
    { q: 'how do I tune a six-string acoustic guitar', expected: [], category: 'unanswerable' },
    { q: 'what are the best hiking trails near Banff', expected: [], category: 'unanswerable' },
    { q: 'translate good morning into Japanese katakana', expected: [], category: 'unanswerable' },
    { q: 'compare mortgage interest rates in California', expected: [], category: 'unanswerable' },
    { q: 'what year was the Eiffel Tower painted green', expected: [], category: 'unanswerable' },
    { q: 'how to train a golden retriever puppy to sit', expected: [], category: 'unanswerable' },
    { q: 'recommend a sci-fi novel written in the 1960s', expected: [], category: 'unanswerable' },
    { q: 'what is the nutritional value of avocados', expected: [], category: 'unanswerable' },
    { q: 'how do I fix a flat bicycle tire without levers', expected: [], category: 'unanswerable' },
    { q: 'what is the salary range for a VP of Marketing at Acme', expected: [], category: 'unanswerable' },
    { q: 'when does the next solar eclipse cross Europe', expected: [], category: 'unanswerable' },
    { q: 'write a poem about autumn leaves falling', expected: [], category: 'unanswerable' },
];
// Deterministic alternating stratified split per category (50% tuning, 50% test)
exports.GOLDEN_SET = (() => {
    const counts = {
        exact: 0,
        paraphrase: 0,
        typo: 0,
        multi_doc: 0,
        unanswerable: 0,
    };
    return RAW_GOLDEN.map((item, idx) => {
        const c = counts[item.category]++;
        const split = c % 2 === 0 ? 'tuning' : 'test';
        return {
            ...item,
            id: `q${String(idx + 1).padStart(3, '0')}`,
            split,
        };
    });
})();
