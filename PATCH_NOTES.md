# Patch notes

Applied from the review feedback:

- Replaced the nonexistent NestJS `TooManyRequestsException` with `HttpException` and HTTP status 429 in `server/src/common/spend-budget.ts`.
- Changed `real-corpus.spec.ts` to import `RerankerService` as a runtime class, instantiate it, and assert `reasonCode === 'model_check_unavailable'` for the unrelated query.

## Verification limitations

- Server and web `package-lock.json` files are not included. Generating them with npm was attempted, but the npm registry request timed out; offline generation also failed because the required package metadata is not cached. No fabricated lockfiles were added.
- `npm test` was attempted but could not start because dependencies are not installed (`tsx: not found`).
- This ZIP does not contain `.git` metadata or a GitHub remote, so changes cannot be committed or GitHub Actions triggered from this artifact.
