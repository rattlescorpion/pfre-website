# PFRE Website + Omni 360° platform hardening roadmap

This roadmap tracks implementation across the static PFRE website (Vercel), Laravel application/API (Render), and Neon PostgreSQL. All application changes must first land on the Preview branch and pass CI. Production remains out of scope until the owner explicitly approves a production release.

## Verified baseline (2026-12-25)

| Area | Current evidence | Status |
| --- | --- | --- |
| CDN | Vercel serves the static website through its edge CDN; `vercel.json` already defines long-lived image/icon caching and separate private/no-store rules for authenticated CRM routes. | Existing |
| Compression | Render Apache did not enable Brotli. This PR enables Brotli and gzip for text responses; CI builds the Render container. | In progress |
| Redis | A free Render Key Value instance (`omni-360-preview-cache`, Valkey 8.1.13, Singapore) is provisioned with 25 MB RAM, 50 connections and volatile in-memory storage. This is suitable for rebuildable cache only; never use it for sessions or queued jobs. Blueprint wiring and the `CACHE_DRIVER=redis` switch are pending. | Provisioned; wiring pending |
| API pagination | Companies support `page`/`per_page`; other tenant-read endpoints have bounded `limit` values. Project/property search pagination was delivered in earlier Preview work; endpoint-by-endpoint consistency still needs audit. | Partial |
| Rate limiting | Laravel has named API/auth/upload/critical limiters and API routes use `throttle:api`. Login and webhook route coverage needs audit. | Partial |
| RBAC | Website tenant middleware resolves organization membership, roles and permissions from PostgreSQL; route groups enforce permissions. | Existing; audit needed |
| Secure cookies | Shared website session uses a `__Host-` cookie with Secure, HttpOnly and SameSite=Lax attributes. | Existing |
| Health checks | Render health endpoint is configured at `/healthz`. | Existing |
| UI foundation | Design tokens, responsive utility classes, dark styling, Alpine toast store and empty-state styles exist. Coverage across all pages is incomplete. | Partial |
| Automated backups | Encrypted S3-only backup code and disabled-by-default scheduler gate are deployed. No IAM keys, successful S3 test, backup artifact, or scheduler runner exists yet. | Awaiting owner credentials |
| Password hashing | Laravel default remains bcrypt to preserve compatibility with the website's shared password verifier. | Argon2id migration required |
| Database RLS | Preview catalog audit found 0 of 100 public tables with RLS enabled. | Critical security gap |
| Query/index health | Preview has many existing indexes. Current low scan counts are not enough to declare indexes unused. Slow-query statistics are unavailable because `pg_stat_statements` is not installed; installing it requires owner approval. | Needs measurement |

## Delivery sequence

### 1. Performance and delivery
- [x] Enable Brotli and gzip on Render Apache text responses.
- [x] Keep static assets on Vercel's CDN with explicit cache rules; keep authenticated APIs private/no-store.
- [x] Provision a free Render Key Value instance for rebuildable cache; wire its private connection through Render Blueprint and verify the cache driver after deploy. Keep sessions on file and the queue synchronous because free Key Value is volatile.
- [ ] Add tenant-safe cache keys, bounded TTLs, invalidation tests and stampede protection before caching CRM reads.
- [ ] Debounce search inputs and cancel stale in-flight requests.
- [ ] Apply native lazy loading and explicit dimensions/aspect ratios to image-heavy pages.
- [ ] Generate WebP derivatives while retaining original uploads and fallbacks; never overwrite originals.
- [ ] Audit every list endpoint for consistent pagination, stable ordering and maximum page size.
- [ ] Profile N+1 query patterns and add eager loading/batched repository queries with integration tests.
- [ ] Use Neon pooled connection endpoints only after confirming schema/search_path behavior under PgBouncer transaction pooling. Keep direct connections for migrations and backup/restore.
- [ ] Add indexes only from measured query plans on an isolated Preview branch; validate write overhead and existing equivalent indexes before applying.

### 2. UI and interaction quality
- [ ] Add reusable skeletons for page-specific loading states.
- [ ] Add optimistic updates only to reversible, idempotent mutations; reconcile server responses and rollback on failure.
- [ ] Prevent layout shifts with image dimensions, reserved component space and stable loading placeholders.
- [ ] Complete responsive layouts across desktop, tablet and mobile.
- [ ] Add clear, contextual empty states and next actions.
- [ ] Add reduced-motion-aware page transitions.
- [ ] Complete dark-mode coverage and persistence.
- [ ] Standardize accessible toast messages and inline form validation.
- [ ] Add undo only where a server-side reversible action or archive/restore token exists.

### 3. Identity, authorization and data protection
- [ ] Migrate shared password verification to Argon2id across Laravel and website runtimes with legacy bcrypt verification and rehash-on-success; never change only one runtime.
- [ ] Verify all API keys remain server-side and rotate any key found in client bundles or repository history.
- [ ] Audit every route for least-privilege RBAC, tenant ownership and object-level authorization.
- [ ] Audit raw SQL and dynamic identifiers; use parameter binding and strict identifier allow-lists.
- [ ] Apply endpoint-specific rate limits to login, password enrollment, exports, uploads and webhooks.
- [ ] Verify cookie attributes, session rotation, expiry and logout invalidation end to end.
- [ ] Complete two-factor enrollment, challenge, recovery-code and account-recovery flows.
- [ ] Design and test PostgreSQL RLS policies for every tenant-owned table, plus a safe transaction-scoped tenant context. Do not enable RLS until policies cover all application read/write paths and background jobs.
- [ ] Verify webhook signatures, timestamp tolerance and replay protection for each external provider.
- [ ] Add dependency vulnerability review and a controlled update cadence.

### 4. Scale and resilience
- [ ] Move expensive and retryable work to a durable queue; provision Redis/SQS and a separately managed worker before changing `QUEUE_CONNECTION` from sync.
- [ ] Keep application instances stateless; move sessions, cache and uploaded files to shared managed services.
- [ ] Define horizontal scaling and load-balancing limits for the Render service and database pool.
- [ ] Add bounded retries, timeouts, exponential backoff and circuit breakers around external services.
- [ ] Add idempotency keys and unique database constraints to payment, import, webhook and other retry-sensitive mutations.
- [ ] Load-test realistic tenant workloads before setting a million-user capacity target.

### 5. Reliability and operations
- [ ] Complete S3 IAM setup, first encrypted backup, checksum verification, retention validation and isolated restore drill.
- [ ] Standardize structured JSON logs with request, tenant and trace correlation while excluding secrets and sensitive personal data.
- [ ] Add OpenTelemetry traces and measured p50/p95/p99 latency dashboards.
- [ ] Set explicit connect/read/write timeouts for database and external API calls.
- [ ] Expand integration tests for tenant isolation, RBAC, concurrency, queue retries and webhooks.
- [ ] Define automated rollback gates and database migration compatibility rules.
- [ ] Add error tracking with privacy-safe scrubbing.
- [ ] Add feature flags with safe defaults and audit history.
- [x] Keep Preview deployment separate from Production.
- [ ] Add operational runbooks and on-call alerts for health, queue lag, database saturation and backup age.

## Safety gates

1. Never enable Redis-backed sessions/cache/queues until the Redis endpoint and failure behavior are verified.
2. Never switch shared password hashes to Argon2id until both Laravel and website verifiers support the new format.
3. Never enable RLS without complete policies and tests for web requests, jobs, scheduled commands, exports and restore procedures.
4. Never create or remove database indexes on the live database based only on scan counts. Use isolated query plans and Preview validation.
5. Never claim million-user readiness without load tests, capacity planning and an independently verified scaling architecture.
6. Keep all schema and application changes Preview-only until explicitly approved for Production.
