# PFRE Website + Omni 360° platform hardening roadmap

This roadmap tracks implementation across the static PFRE website (Vercel), Laravel application/API (Render), and Neon PostgreSQL. All application changes must first land on the Preview branch and pass CI. Production remains out of scope until the owner explicitly approves a production release.

## Verified baseline (rechecked 2026-12-27)

| Area | Current evidence | Status |
| --- | --- | --- |
| CDN | Vercel serves the static website through its edge CDN; `vercel.json` already defines long-lived image/icon caching and separate private/no-store rules for authenticated CRM routes. | Existing |
| Compression | Render Preview Apache enables Brotli with gzip fallback for CSS, JavaScript and SVG; dynamic HTML/JSON are excluded. Deployment is live. | Deployed to Preview |
| Redis | A free Render Key Value instance (`omni-360-preview-cache`, Valkey 8.1.13, Singapore) is provisioned with 25 MB RAM, 50 connections and volatile in-memory storage. Render Blueprint supplies its private connection and sets `CACHE_DRIVER=redis`; sessions remain file-backed and queue remains sync. The combined readiness endpoint `/healthz/ready` passed the Render Preview deployment health check using the Neon pooler and Valkey cache. | Wired and verified in Preview |
| API pagination | Companies support `page`/`per_page`; Projects, Properties, Contacts and CRM Leads support optional `page`/`per_page` while preserving the legacy bounded `limit` response for older clients. | Implemented for primary lists |
| Rate limiting | Laravel has named API/auth/upload/critical limiters and API routes use `throttle:api`. Login and webhook route coverage needs audit. | Partial |
| RBAC | Website tenant middleware resolves organization membership, roles and permissions from PostgreSQL; route groups enforce permissions. | Existing; audit needed |
| Secure cookies | Shared website session uses a `__Host-` cookie with Secure, HttpOnly and SameSite=Lax attributes. | Existing |
| Health checks | Render uses `/healthz/ready`; database and cache probes both return success in Preview. | Deployed and verified |
| UI foundation | Search debounce and native lazy loading are deployed; duplicate dark-mode event binding is fixed and toast text is rendered safely. Skeleton loading states and reduced-motion-aware cross-document transitions are deployed on Contacts, Projects, Properties and Inventory. Shared styles include responsive skeletons, empty states and form-error states. Optimistic updates, undo flows, explicit image dimensions and complete page-by-page responsive/dark-mode audit remain follow-ups. | Partial; improvements deployed |
| Automated backups | Encrypted S3-only backup code and disabled-by-default scheduler gate are deployed. No IAM keys, successful S3 test, backup artifact, or scheduler runner exists yet. | Awaiting owner credentials |
| Password hashing | Laravel default remains bcrypt to preserve compatibility with the website's shared password verifier. | Argon2id migration required |
| Database RLS | Preview has 100 public tables and 0 RLS-enabled tables. Laravel `TenantDatabaseContext` and covered Node handlers establish transaction-local organization/membership GUCs behind a disabled-by-default flag; PR #118 adds fail-closed assertions in shared Contact 360/Omni Import helpers. No policies or dedicated `NOBYPASSRLS` web/scheduler roles exist. The checked-in Preview deployment has no scheduler runner. | Context groundwork merged; RLS blocked on legacy route redesign, scheduler runner/role and runtime role |
| Query/index health | Five additive tenant-leading list indexes are merged in a Laravel migration and were applied directly to the Neon Preview branch `br-jolly-morning-bev7eorj` with owner approval on 2026-12-25. A catalog query confirmed all five indexes are present, valid and ready. Production was not changed. Slow-query statistics are unavailable because `pg_stat_statements` is not installed. | Applied and verified in Preview |
| Query optimization | PropertyRepository replaced 11 correlated scalar subqueries with one tenant-safe LEFT JOIN; backend integration tests pass. | Deployed to Preview |
| Observability | Structured JSON request logs include request ID, route, method, status and duration without request bodies, query strings, credentials, tenant IDs or personal data. | Deployed to Preview |
| Dependency maintenance | Dependabot weekly dependency update configuration is merged. | Implemented |

## Delivery sequence

**2026-12-27 update:** The five owner-approved Preview indexes remain applied and valid. PR #118 completed the shared Contact 360/Omni Import helper caller assertions. The current Render Preview deployment is live, but the Render Blueprint has no Cron Job/background worker and the GitHub workflows have no scheduled invocation; the two CRM reminder commands are not shown to be running. The next RLS gates are legacy route redesign, a verified scheduler runner and role, verified least-privilege web runtime identity, and two-organization policy tests. Do not enable RLS or change credentials before those gates pass.

### 1. Performance and delivery
- [x] Enable Brotli and gzip on Render Apache text responses.
- [x] Keep static assets on Vercel's CDN with explicit cache rules; keep authenticated APIs private/no-store.
- [x] Provision a free Render Key Value instance for rebuildable cache; wire its private connection through Render Blueprint and verify the cache driver after deploy. Keep sessions on file and the queue synchronous because free Key Value is volatile.
- [ ] Add tenant-safe cache keys, bounded TTLs, invalidation tests and stampede protection before caching CRM reads.
- [x] Debounce search inputs by 250 ms across the main PFRE/Omni workspace pages. Cancellation of stale in-flight API requests remains a follow-up.
- [x] Apply native lazy loading and asynchronous decoding to off-screen and dynamically inserted images; initially visible and hero images remain eager. Explicit dimensions/aspect ratios and WebP derivatives remain follow-ups.
- [ ] Generate WebP derivatives only after a tenant-scoped property-media upload path exists; retain original uploads and fallbacks, and never overwrite originals.
- [x] Audit current upload paths: no active property-media/image upload controller or route was found; the legacy `property_media` migration has no `organization_id` and no associated controller. The active Leave & Licence upload is private legal-document storage (PDF/JPEG/PNG), not a public property-image pipeline. Do not run WebP conversion on private agreement documents.
- [x] Add optional pagination, stable ordering and a 100-row maximum to primary tenant read lists; nested list endpoints still need audit.
- [x] Replace the identified repeated PropertyRepository scalar project lookups with one tenant-safe join; continue auditing other query paths for N+1 patterns.
- [x] Configure the Preview web service to use Neon's pooled endpoint for ordinary web traffic; Render's `/healthz/ready` check verifies the pooled database connection and Redis cache. Backups use a separate direct endpoint.
- [x] Apply the five reviewed tenant-list indexes to Neon Preview after owner approval; catalog verification confirms all five are valid and ready. Production remains untouched.

### 2. UI and interaction quality
- [x] Add reusable skeletons for page-specific loading states on Contacts, Projects, Properties and Inventory.
- [ ] Add optimistic updates only to reversible, idempotent mutations; reconcile server responses and rollback on failure.
- [ ] Prevent layout shifts with image dimensions, reserved component space and stable loading placeholders; skeleton placeholders are in place but image sizing remains.
- [ ] Complete responsive layouts across desktop, tablet and mobile; shared responsive skeleton/empty-state styles are deployed, full page audit remains.
- [x] Add clear, contextual empty-state styling; page-specific action coverage remains to audit.
- [x] Add reduced-motion-aware page transitions.
- [ ] Complete dark-mode coverage and persistence; the duplicate toggle handler is fixed, full page coverage remains.
- [x] Standardize safe toast text rendering and shared inline form-error styling; complete page-by-page accessibility audit remains.
- [ ] Add undo only where a server-side reversible action or archive/restore token exists.

### 3. Identity, authorization and data protection
- [ ] Migrate shared password verification to Argon2id across Laravel and website runtimes with legacy bcrypt verification and rehash-on-success; never change only one runtime.
- [ ] Verify all API keys remain server-side and rotate any key found in client bundles or repository history.
- [ ] Audit every route for least-privilege RBAC, tenant ownership and object-level authorization.
- [ ] Audit raw SQL and dynamic identifiers; use parameter binding and strict identifier allow-lists.
- [ ] Apply endpoint-specific rate limits to login, password enrollment, exports, uploads and webhooks.
- [ ] Verify cookie attributes, session rotation, expiry and logout invalidation end to end.
- [ ] Complete two-factor enrollment, challenge, recovery-code and account-recovery flows.
- [ ] Complete tenant-aware coverage for all Node/Vercel and Laravel routes, imports/exports, streaming paths, and scheduled jobs; the transaction-local context groundwork is merged behind a disabled flag.
- [ ] Provision separate least-privilege Preview web-runtime and scheduler-runtime roles, verify grants/connection targets, and add two-organization RLS policy tests. Do not enable RLS until policies cover all application read/write paths and background jobs.
- [ ] Verify webhook signatures, timestamp tolerance and replay protection for each external provider.
- [x] Add weekly Dependabot dependency update review configuration.

### 4. Scale and resilience
- [ ] Move expensive and retryable work to a durable queue; provision Redis/SQS and a separately managed worker before changing `QUEUE_CONNECTION` from sync.
- [ ] Keep application instances stateless; move sessions, cache and uploaded files to shared managed services.
- [ ] Define horizontal scaling and load-balancing limits for the Render service and database pool.
- [ ] Add bounded retries, timeouts, exponential backoff and circuit breakers around external services.
- [ ] Add idempotency keys and unique database constraints to payment, import, webhook and other retry-sensitive mutations.
- [ ] Load-test realistic tenant workloads before setting a million-user capacity target.

### 5. Reliability and operations
- [ ] Complete S3 IAM setup, first encrypted backup, checksum verification, retention validation and isolated restore drill.
- [x] Standardize structured JSON logs with request IDs, method, route, status and duration; request bodies, query strings, credentials, tenant IDs and personal data are excluded.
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


### Upload and image-derivative audit (2026-12-27)

The repository currently has no active tenant-scoped property-media upload route to attach a WebP derivative pipeline to. The legacy `property_media` migration stores `property_id` and file metadata but has no `organization_id`, and no matching media controller appears in the current Laravel controller tree. The shared `FileUploadValidator` accepts several image MIME types but is only a validator; it does not create derivatives. The active Leave & Licence document upload stores private legal documents and accepts PDF, JPEG and PNG; those files must remain unmodified and private.

**Decision:** defer WebP implementation until the normalized, organization-scoped Property 360 media upload API and storage contract exist. At that point generate bounded WebP display derivatives asynchronously or during upload, preserve the original, validate actual image content and dimensions, and store variant metadata under the same organization/property boundary. Do not create a parallel upload route solely to enable image conversion.
