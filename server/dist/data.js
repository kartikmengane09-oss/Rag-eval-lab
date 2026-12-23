"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.golden = exports.docs = void 0;
exports.docs = [
    { id: 'deploy', text: 'Roll back a bad deployment by redeploying the previous image tag. Never edit running containers.' },
    { id: 'db-pool', text: 'Postgres connection pool exhaustion causes request timeouts. Lower idle timeout or add PgBouncer.' },
    { id: 'oom', text: 'A pod killed with OOMKilled exceeded its memory limit. Profile the heap before raising the limit.' },
    { id: 'auth', text: 'Expired JWT tokens return 401. The client should use the refresh token to get a new access token.' },
    { id: 'rate', text: 'The API returns 429 when a client passes the rate limit. Retry with exponential backoff and jitter.' },
    { id: 'cache', text: 'Stale data after an update usually means the Redis key was not invalidated on write.' },
    { id: 'cors', text: 'Browser CORS errors mean the server did not allow the origin in its response headers.' },
    { id: 'disk', text: 'Disk full on a server is often unrotated logs. Configure logrotate and set retention.' },
    { id: 'dns', text: 'After changing DNS records, old addresses can persist until the TTL expires.' },
    { id: 'queue', text: 'A growing job queue means workers are slower than producers. Scale workers and check for poison messages.' },
];
exports.golden = [
    { q: 'how do I roll back a deployment', expected: 'deploy' },
    { q: 'conection pooling exhausted', expected: 'db-pool' },
    { q: 'container ran out of memory', expected: 'oom' },
    { q: 'getting 401 with an expired token', expected: 'auth' },
    { q: 'too many requests 429', expected: 'rate' },
    { q: 'users see old data after updating', expected: 'cache' },
    { q: 'origin blocked by browser', expected: 'cors' },
    { q: 'logs filled up the disk', expected: 'disk' },
    { q: 'domain still points to the old address', expected: 'dns' },
    { q: 'backlog of jobs keeps increasing', expected: 'queue' },
];
