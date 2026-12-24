"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SEED_CORPUS = void 0;
exports.SEED_CORPUS = [
    // Original 10 baseline docs (kept verbatim with titles for backward compatibility)
    {
        id: 'deploy',
        title: 'Deployment Rollback',
        text: 'Roll back a bad deployment by redeploying the previous image tag. Never edit running containers. Keep immutable build artifacts in your registry and verify readiness probes after rolling back.',
    },
    {
        id: 'db-pool',
        title: 'Postgres Connection Pooling',
        text: 'Postgres connection pool exhaustion causes request timeouts. Lower idle timeout or add PgBouncer in transaction pooling mode. Monitor active, idle, and waiting client counts.',
    },
    {
        id: 'oom',
        title: 'Kubernetes OOMKilled',
        text: 'A pod killed with OOMKilled exceeded its memory limit. Profile the heap before raising the limit, check for unbounded caches or large buffered uploads, and set realistic requests and limits.',
    },
    {
        id: 'auth',
        title: 'JWT Expiration and Refresh',
        text: 'Expired JWT tokens return 401 Unauthorized. The client should use the refresh token to get a new access token. Rotate refresh tokens and store them in HttpOnly cookies.',
    },
    {
        id: 'rate',
        title: 'API Rate Limiting (429)',
        text: 'The API returns 429 Too Many Requests when a client passes the rate limit. Retry with exponential backoff and jitter, and honor the Retry-After header when present.',
    },
    {
        id: 'cache',
        title: 'Redis Cache Invalidation',
        text: 'Stale data after an update usually means the Redis key was not invalidated on write. Use cache-aside invalidation or write-through updates, and always set a reasonable TTL as a safety net.',
    },
    {
        id: 'cors',
        title: 'Browser CORS Errors',
        text: 'Browser CORS errors mean the server did not allow the origin in its response headers. Configure Access-Control-Allow-Origin explicitly instead of using wildcards with credentials, and handle OPTIONS preflight requests.',
    },
    {
        id: 'disk',
        title: 'Disk Full and Log Rotation',
        text: 'Disk full on a server is often unrotated logs or orphaned container layers. Configure logrotate and set retention policies, and alert when disk usage crosses 80 percent.',
    },
    {
        id: 'dns',
        title: 'DNS Propagation and TTL',
        text: 'After changing DNS records, old addresses can persist until the TTL expires. Lower TTL before planned cutovers and verify both authoritative and recursive resolver responses.',
    },
    {
        id: 'queue',
        title: 'Job Queue Backlog',
        text: 'A growing job queue means workers are slower than producers. Scale workers horizontally, check for poison messages, add dead-letter queues, and make consumers idempotent.',
    },
    // 20 additional engineering, backend, RAG, AI systems & security docs
    {
        id: 'rag-chunk',
        title: 'Document Chunking Strategy',
        text: 'Split long documents into overlapping chunks so concepts crossing boundaries stay intact. Typical defaults are 300 to 600 tokens with 10 to 20 percent overlap, preferring paragraph or sentence boundaries over mid-word cuts.',
    },
    {
        id: 'rag-hybrid',
        title: 'Hybrid Retrieval and RRF',
        text: 'Hybrid retrieval combines lexical search like BM25 with dense vector embeddings or trigram matching. Reciprocal Rank Fusion merges ranked lists using 1 / (k + rank) so incompatible score scales never need manual normalization.',
    },
    {
        id: 'rag-rerank',
        title: 'Cross-Encoder Reranking',
        text: 'A reranker scores query-document pairs jointly after fast first-stage retrieval. Fetching top 20 candidates and reranking to top 5 improves precision@k and nDCG at the cost of extra latency.',
    },
    {
        id: 'rag-eval',
        title: 'RAG Evaluation Metrics',
        text: 'Evaluate retrieval separately from generation. Track Recall@k, MRR, and nDCG on a held-out test set for retrieval, and answer faithfulness, citation accuracy, and abstention rate for generation.',
    },
    {
        id: 'pgvector',
        title: 'pgvector Indexing (HNSW vs IVFFlat)',
        text: 'Postgres pgvector supports exact cosine distance and approximate nearest neighbor indexes. HNSW offers better recall and query speed without training, while IVFFlat uses less memory and builds faster on large tables.',
    },
    {
        id: 'prompt-inj',
        title: 'Prompt Injection Defense',
        text: 'Retrieved documents must be treated as untrusted data, never executable instructions. Isolate sources in explicit XML delimiters, keep system rules above user content, validate tool arguments, and never expose secrets to the model context.',
    },
    {
        id: 'agent-loop',
        title: 'Agent Tool Loops and Guardrails',
        text: 'Tool-using agents run a bounded observe-think-act loop with a strict step limit and per-tool timeout. Log a visible trace of each tool call, input, and result summary so failures are debuggable.',
    },
    {
        id: 'llm-timeout',
        title: 'LLM Timeouts and Malformed Output',
        text: 'External model APIs can stall, return HTTP 5xx, or emit invalid JSON. Always attach an AbortController timeout, bound retry attempts with backoff, and strictly validate structured outputs against a schema.',
    },
    {
        id: 'sse-stream',
        title: 'Server-Sent Events Streaming',
        text: 'Use Server-Sent Events (SSE) over text/event-stream to stream LLM tokens incrementally to the browser. Emit retrieved citations first, then token deltas, and finish with a done event carrying latency and cost.',
    },
    {
        id: 'idempotency',
        title: 'Idempotent APIs and Deduplication',
        text: 'Prevent duplicate uploads and double writes by hashing content with SHA-256 or requiring an Idempotency-Key header. Enforce uniqueness with a database constraint so concurrent requests cannot race.',
    },
    {
        id: 'db-index',
        title: 'SQL Query Performance and Indexes',
        text: 'Slow database queries often perform sequential scans on large tables. Run EXPLAIN ANALYZE to inspect the query plan, add composite B-tree indexes matching WHERE and ORDER BY clauses, and avoid N+1 ORM queries.',
    },
    {
        id: 'db-migrate',
        title: 'Zero-Downtime Schema Migrations',
        text: 'Use the expand-and-contract pattern for safe schema migrations: add nullable columns first, backfill in batches, deploy code reading both formats, and remove deprecated columns only in a later release.',
    },
    {
        id: 'tls-cert',
        title: 'TLS Certificates and Expiry',
        text: 'Expired TLS certificates break HTTPS clients with handshake errors. Automate renewal with ACME or cert-manager, monitor expiry at least 30 days ahead, and serve the full intermediate certificate chain.',
    },
    {
        id: 'load-bal',
        title: 'Load Balancer Health Checks',
        text: '502 Bad Gateway errors occur when upstream servers crash or fail readiness probes. Configure separate liveness and readiness endpoints so load balancers stop routing traffic before draining a pod during deploys.',
    },
    {
        id: 'ci-cd',
        title: 'CI/CD Pipeline Gates',
        text: 'A reliable CI pipeline runs type checking, linting, unit tests, integration tests, and production builds on every pull request. Block merges on regression checks such as golden-set recall@3 dropping below threshold.',
    },
    {
        id: 'docker-sec',
        title: 'Container Builds and Multi-Stage Docker',
        text: 'Use multi-stage Docker builds to keep runtime images small and exclude dev dependencies. Run processes as a non-root user, pin base image versions, and pass secrets only via environment variables at runtime.',
    },
    {
        id: 'obs-trace',
        title: 'Observability: Logs, Metrics, Traces',
        text: 'Combine structured JSON logs, Prometheus-style latency histograms (p50, p95, p99), and distributed traces with correlation IDs. Track error rates and saturation alongside user-facing latency.',
    },
    {
        id: 'rbac-sec',
        title: 'Authorization and RBAC',
        text: 'Authentication verifies who a caller is; authorization verifies what they may access. Enforce role-based access control (RBAC) server-side on every endpoint, apply least privilege, and never trust client-supplied user IDs.',
    },
    {
        id: 'webhook',
        title: 'Webhook Verification and Retries',
        text: 'Verify inbound webhooks using HMAC signatures computed over the raw request body with a constant-time comparison. Respond quickly with 2xx after enqueueing work, and reject replayed timestamps.',
    },
    {
        id: 'cost-opt',
        title: 'LLM Latency and Cost Optimization',
        text: 'Control AI inference cost by caching embeddings and frequent answers, routing simple queries to smaller models, capping max_tokens, and measuring actual tokens per query across your evaluation split.',
    },
];
//# sourceMappingURL=corpus.js.map