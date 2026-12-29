# PostgreSQL Row-Level Security rollout design — Omni 360°

**Status:** RLS design plus disabled-by-default Laravel transaction-context groundwork. No RLS policies are enabled; the context feature flag remains off.

## Verified Preview findings (2026-12-25)

- Neon Preview project: `nameless-morning-40071811`; branch: `br-jolly-morning-bev7eorj`; database: `neondb`.
- Public schema contains 100 ordinary tables; 0 currently have RLS enabled.
- 84 tables contain an `organization_id` column. These are candidates for tenant policy review, not an instruction to enable RLS indiscriminately.
- The SQL connection currently authenticates as `neondb_owner`; catalog metadata reports `BYPASSRLS=true`, `CREATEROLE=true`, and `CREATEDB=true`. This identity is unsuitable for runtime RLS enforcement.
- Laravel's `ResolveWebsiteTenant` middleware verifies the signed `__Host-pfre_session` cookie, resolves one active organization membership, then stores organization and membership IDs in request attributes. `TenantContext` reads the organization ID from those attributes.
- PR #87 added `TenantDatabaseContext` after tenant resolution on authenticated Laravel web routes and the `/api/website/v1` route group. It uses bound `set_config(..., true)` calls inside a Laravel transaction for organization and membership context. `TENANT_RLS_CONTEXT_ENABLED` defaults to false and is not enabled in Render. This middleware does not make RLS active.
- Tenant identity resolution occurs before `TenantDatabaseContext` runs. Shared identity/control-plane tables used to resolve users, memberships, roles and permissions therefore need separate policy classification; do not apply the ordinary organization-equality policy to them without a distinct lookup design.
- The Laravel PostgreSQL connection uses Neon's pooled endpoint for normal web traffic. Neon transaction pooling does not support session-scoped tenant state; any tenant setting must be transaction-local and all protected queries must run inside that same transaction.
- The five tenant-leading list indexes were separately applied and verified on Preview; this design does not change them.


## Runtime coverage audit (2026-12-25)

### Laravel status
- The transaction-context middleware is merged to the Preview branch, but the feature flag remains off. No RLS policies or role/credential changes have been made.
- The middleware currently covers authenticated Laravel web routes and the Laravel website API group only.
- The tenant resolver performs membership and role/permission lookups before the context middleware runs. Shared identity/control-plane tables must be reviewed separately.
- The Render Blueprint and Render Docker entrypoint do not run `php artisan migrate`. A catalog check found no `migrations` table in any schema on Preview. The five list indexes were applied directly and verified, but the Laravel migration is not recorded as executed. Do not insert a migration-history row manually or run the entire legacy migration set until its deployment contract is reviewed.

### Node/Vercel tenant API findings
The current repository audit found these signed-session tenant paths. They are not covered by the Laravel middleware:

| Path | Current database pattern | Work still required |
|---|---|---|
| `api/contacts.js` | `getTenantContext`; lifecycle metadata check remains a global catalog lookup; Contacts 360 reads use `withTenantQuery`; POST/PUT/DELETE transactions set both tenant GUCs after BEGIN (PR #93) | **In this PR:** every tenant-data query uses transaction-local context when enabled; writes preserve their existing multi-statement transaction boundary |
| `api/team-directory.js` | `getTenantContext`; list/create/update/deactivate and notification lookup queries use `withTenantTransaction` (PR #91) | **Merged to Preview source:** each query gets its own tenant transaction when the flag is enabled; external notification calls happen after the lookup transaction |
| `api/add-property.js` | `getTenantContext`; property upsert uses `withTenantTransaction` (PR #90) | **Merged to Preview source:** single insert/upsert runs with transaction-local context when enabled |
| `api/manage-property.js` | `getTenantContext`; list/update/archive/restore queries use `withTenantQuery`, publish/unpublish multi-statement transaction sets both GUCs after BEGIN (PR #94) | **In this PR:** every property management data query uses transaction-local context when enabled |
| `api/projects.js` | `getTenantContext`; GET/POST/PATCH queries use `withTenantTransaction` (PR #89) | **Merged to Preview source:** each project operation runs in its own tenant transaction when enabled |
| `lib/companies-handler.js` | `getTenantContext`, checked-out client and manual write transaction | **Pending:** identify its API entry point, then cover all reads/writes with tenant context |

- `lib/db/tenant-transaction.js` provides `withTenantTransaction(pool, tenant, work)` for one-query handlers, `withTenantQuery(client, tenant, work)` for queries on an existing checked-out client, and `setTenantContextInTransaction(client, tenant)` for an existing multi-statement transaction. With `TENANT_RLS_CONTEXT_ENABLED=true`, these set both GUCs with bound parameters on the same transaction/client. When the flag is off, they do not open transactions or set GUCs. The flag has not been enabled in Vercel or Render.
- The Node migrations cover one SQL statement per transaction in the listed handlers; they do not yet provide a request-wide transaction for multi-query operations.
- `lib/contact-merge-preview-handler.js` sets both tenant GUCs inside its existing repeatable-read, read-only transaction (PR #97). The merge preview is read-only; actual merge writes and undo/snapshot behavior remain unimplemented.
- `lib/contact-identity-documents-handler.js` sets both GUCs in masked-read, create and reveal transactions and wraps contact preflight/denied-access audit queries (PR #98).
- `lib/auth/tenant-context.js` itself resolves the user's active membership with `pool.query` before a tenant organization is known. Treat this as control-plane authentication work and design its access separately; it cannot depend on the tenant GUC it is responsible for resolving.
- Other database-backed API files without a direct `getTenantContext` call were also found: `api/dropdown-master.js`, `api/post-project.js`, `api/project-configurations.js`, `api/project-land-references.js`, `api/project-nearby-places.js`, and `api/properties.js`. Their public-catalogue, global-reference, legacy-authenticated, or tenant-owned access patterns must be classified before policies are applied.
- PR #89, #90 and #91 are merged into the Preview branch, but the associated Vercel Preview builds were rejected with the account's build-rate-limit response. The Node code is merged in source; its Vercel deployment is not confirmed.
- This is a source-level inventory, not a proof that all API routes, imported handlers, scheduled work, or background tasks have been discovered. Continue searching the complete repository and deployment route map.

### Legacy, public-catalogue and project-subresource route classification (2026-12-26)

A follow-up source review of the six previously unclassified API files found the following. These are route-level classifications, not a substitute for table ownership and caller authorization review.

| Path | Observed access pattern | RLS treatment / blocker |
|---|---|---|
| `api/properties.js` | GET-only public property catalogue; reads property rows and checks the `is_deleted` state. No signed tenant context is resolved in this handler. | Treat only as public catalogue if every returned row is explicitly approved for public publication. It must not become a general tenant-table bypass. Prefer a dedicated public view/table or a restricted database role with only approved columns/rows. Confirm publication-state predicates and media/document exposure before RLS. |
| `api/dropdown-master.js` | GET serves active dropdown labels as public catalog metadata; POST is session-authenticated and mutates global dropdown metadata. | Classify `dropdown_master` as global reference/configuration data, not organization-owned data. Restrict writes to a platform-level role; ordinary tenant runtime should not receive global catalogue write privileges. |
| `api/post-project.js` | GET returns all projects as a public listing; mutations require a legacy admin session. Uses the shared `projects` table, with no tenant membership context in this handler. | Potential overlap with Omni tenant-owned projects. Do not treat legacy admin cookie validation as tenant authorization. Decide whether this route is a platform publisher or tenant-project writer; public GET should expose only explicitly published projects through a safe catalogue surface. |
| `api/project-configurations.js` | Authenticated PFRE session; GET/POST/PATCH operate by `project_id` and configuration row ID. No organization membership resolution or tenant GUC is present. | Parent-project authorization is missing from the observed query predicates. Before RLS, resolve the project through its organization and verify caller membership/permission; include organization scope in every read/write and use tenant transaction context. |
| `api/project-land-references.js` | Same legacy authenticated pattern; CRUD uses `project_id` and row ID without an organization predicate. | Same blocker: join/validate the parent project under the caller's active organization, scope every mutation to that project, and set transaction-local context. |
| `api/project-nearby-places.js` | Same legacy authenticated pattern; CRUD uses `project_id` and row ID without an organization predicate. | Same blocker: parent-project membership/permission validation and tenant-scoped CRUD are required before RLS. |

Additional findings:
- The tenant-context helper is now present in the Preview source and is used by the tenant-aware `projects`, `contacts`, `team-directory`, `add-property`, `manage-property`, `companies`, and contact-merge preview paths. Its feature flag remains disabled; a source-level import/use is not proof of deployed runtime coverage.
- The current `api/project-configurations.js`, `api/project-land-references.js`, and `api/project-nearby-places.js` session checks validate an authorized PFRE account but do not establish an active organization membership. The query patterns shown in these handlers are therefore insufficient to prevent a user from referencing another organization's project ID if the project ID can be obtained.
- Do not simply add `getTenantContext` to these handlers until the legacy session identity and Omni membership identity are demonstrably linked. The safe refactor should resolve the same signed Omni session and active membership used by the other tenant APIs, then enforce parent-project ownership in SQL.
- The public listing handlers must use an explicit publication boundary, not an unrestricted table-wide SELECT. Global dropdown metadata should remain outside tenant RLS and receive separate platform-write authorization.
- The `post-project` route's legacy admin role is not equivalent to a tenant membership. Keep it as a separately governed platform publishing workflow or migrate it to organization-scoped project permissions; do not combine both models implicitly.
### PostgreSQL custom setting behavior
- Preview verification confirmed that `set_config('app.current_organization_id', value, true)` is visible inside the transaction and resets to an empty string after the transaction ends on this Neon connection.
- Policies must therefore use `NULLIF(current_setting('app.current_organization_id', true), '')::uuid` (and the equivalent membership expression) so an unset custom setting fails closed without an empty-string UUID cast error.

## Target architecture

### 1. Separate runtime identity from schema ownership

Create a dedicated login role for the Preview application with:
- `LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS`.
- No ownership of tenant tables or schemas.
- Only required schema usage, table DML, sequence usage, and explicitly required function execution.
- No permission to alter tables, policies, roles, or schemas.

Keep a separate migration/administration identity for controlled schema changes. Do not put the owner/admin credential in the normal application runtime environment. Store the new runtime password directly in Neon/Render secret settings; never commit it or send it in chat. Grant default privileges for future application tables and sequences to the runtime role after classifying each new table.

### 2. Establish transaction-local tenant context

After `ResolveWebsiteTenant` has verified the session and resolved the active membership, wrap tenant database work in one Laravel database transaction. The initial Laravel middleware implementation is merged to Preview behind the disabled `TENANT_RLS_CONTEXT_ENABLED` flag. It sets both organization and membership context with bound parameters:

```sql
SELECT set_config('app.current_organization_id', ?, true);
SELECT set_config('app.current_membership_id', ?, true);
```

The third argument `true` makes each setting local to the current transaction. Do not use session-level `SET`, `SET ROLE`, or persistent connection state. The Laravel website API's `AuditMiddleware` can open an outer transaction for mutations; the tenant-context middleware then runs in a nested transaction/savepoint, and the local setting must remain available until the outer transaction commits or rolls back. A PostgreSQL integration test now covers that nested lifetime. The organization ZIP export materializes its CSV files and ZIP before returning the streamed response; its stream callback only reads the completed ZIP. The Leave & Licence document download reads tenant-scoped metadata before the storage download. This review is not proof that every streaming or long-running path is covered. Background jobs and scheduled commands still need their own explicit tenant context and transaction wrapper.

### 3. Tenant policy pattern

For a tenant-owned table with a UUID `organization_id`, the intended baseline policy is conceptually:

```sql
USING (
  organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid
)
WITH CHECK (
  organization_id = NULLIF(current_setting('app.current_organization_id', true), '')::uuid
)
```

Use a fail-closed expression: missing or invalid context must not expose rows. The policy must apply to SELECT, INSERT, UPDATE and DELETE as appropriate. Review ownership joins, foreign keys, child rows without their own organization ID, soft-deleted rows, administrative exports, and global lookup/catalogue tables individually. Do not copy this policy to all 84 candidate tables without classification.

### 4. Table inventory and classification

- Inventory all 100 public tables, columns, primary/foreign keys, views, materialized views, functions, triggers and sequences.
- Classify each table as tenant-owned, global reference data, platform identity/control-plane, public catalogue, or derived/child data.
- For child tables without `organization_id`, either add a safe tenant key or enforce isolation through a carefully tested parent relationship; avoid policy subqueries that introduce recursion.
- Identify every raw SQL query, export, import, report, search index, scheduled command and queue job that touches tenant-owned data.
- Add RLS only after every table has a reviewed policy and every application path has a context source.

## Rollout gates

1. Complete the runtime identity audit: establish which database role Render and Vercel applications actually use, then provision a Preview-only `NOBYPASSRLS` runtime role with least-privilege grants. Do not change active credentials until grants and rollback access are verified.
2. Complete remaining Node/Vercel paths with intentionally different identity models (notably project child CRUD, legacy project publishing and public catalogue routes); validate the merged tenant helper in the deployed Vercel Preview runtime. The tenant-context flag remains disabled.
3. Add two-organization policy tests for missing context, cross-tenant reads/writes, forged organization IDs, soft deletes, exports, imports, jobs and platform administration.
4. Run complete Laravel and Node integration suites against a disposable Preview branch with the non-owner runtime role. Do not use Production for RLS experiments.
5. Add reviewed policies in reversible table-by-table batches only after each table's access model and all callers are covered. Consider `FORCE ROW LEVEL SECURITY` only after ownership and migration workflows are proven.
6. Switch Preview Render to the non-owner runtime login only after grants, credential storage and rollback are verified. Keep a separate owner/migration identity.
7. Monitor denied statements, application errors, tenant-isolation tests and p95 latency before proceeding to additional tables.

## Explicitly out of scope until gates pass

- Do not enable RLS on any table yet.
- Do not alter the active Render `DB_USERNAME` or password.
- Do not grant the current `neondb_owner` role to the runtime application.
- Do not set tenant context at session scope.
- Do not apply any change to Production.

## Current implementation status (rechecked 2026-12-27)

Merged to the Preview branch behind the disabled `TENANT_RLS_CONTEXT_ENABLED` flag:
- Laravel tenant middleware and transaction-local organization/membership settings, including nested transaction coverage.
- Contacts 360, property management, Company 360, contact merge preview, identity-document API, project phases, Omni Import, and Property 360 tenant-context wrappers (PRs #93, #94, #96, #97, #98, #103, #106 and #110).
- Legacy/public project publisher and public catalogue endpoints have been audited as separate platform/public identity models (PR #101). The project phases/approvals/professional-links handler is covered by PR #103. Three older project child endpoints are confirmed to reference tables absent from the Preview schema and remain blocked pending a rewrite against the normalized tables.
- All 16 public tables without `organization_id` have provisional access-model classifications (PR #102).
- Exact machine-readable schema snapshot: `docs/security/NEON_PREVIEW_SCHEMA_INVENTORY.json` (100 public relations, 214 validated foreign-key constraints). It captures relation kind, columns and types, defaults/nullability, constraints with exact source/target FK columns (including composite keys), indexes and validity, triggers, owner, and RLS flags. Regenerate after schema changes.
- Render Preview currently exposes a `DB_USERNAME` environment-variable key, but its value was not read. Neon Preview's non-system login roles currently include `neondb_owner` with `BYPASSRLS=true`; no dedicated application runtime role was found. Do not enable RLS or switch credentials until the actual app connection identity is confirmed and a least-privilege role is provisioned.

This is not authorization proof: the tenant-context flag remains disabled, the Render/Vercel runtime database roles have not been confirmed as non-owner/NOBYPASSRLS, and no RLS policy is enabled. The latest Render Preview deployment containing PR #110 is live; this confirms deployment completion, not RLS readiness.

## Next implementation tasks

1. Complete a machine-readable inventory of all tenant-owned, identity/control-plane, global, public-catalogue and child tables, including columns and foreign-key relationships.
2. Finish and validate Laravel organization-plus-membership context, then complete tenant-aware coverage for all Omni Node/Vercel APIs. The project child CRUD endpoints and legacy project publisher/public catalogue now have explicit blockers and require a deliberate identity/ownership redesign before code changes.
3. Classify the shared identity resolver, legacy/public endpoints, streaming responses, and background jobs. Omni Import staging, batch review, link-existing and contact-commit transactions and Property 360 reads/history writes now set transaction-local context when the feature flag is enabled; continue auditing other import/export and scheduled-job handlers.
4. Provision the least-privilege Preview runtime role and verify grants without changing the active Render credential.
5. Add policy migrations and cross-tenant tests in small, reversible batches.

## Legacy and shared-data route audit (2026-12-27)

The following routes are deliberately not migrated to the transaction-local tenant helper until their ownership model is resolved:

| Route / module | Observed access model | RLS treatment |
|---|---|---|
| `api/post-project.js` | Public GET reads all rows from `projects`; mutations accept a signed session with only the `admin`/`owner` role. The handler does not resolve an active organization membership or bind project IDs to an organization, and it retains a GitHub JSON fallback. | **Blocked.** Replace role-only authorization with organization membership and enforce project ownership for every mutation. Public listing must be separated into an explicitly published catalogue path. |
| `api/project-configurations.js` | Signed role-only session; reads/writes `project_configurations` using caller-supplied `projectId`, without resolving project organization. | **Blocked.** The referenced relation is absent from the current Preview schema snapshot. Rewrite against the normalized project child model and derive tenant ownership from the parent project before adding tenant context. |
| `api/project-land-references.js` | Signed role-only session; reads/writes `project_land_references` using caller-supplied `projectId`, without resolving project organization. | **Blocked.** The referenced relation is absent from the current Preview schema snapshot. Rewrite against the normalized project land-reference model and enforce parent ownership. |
| `api/project-nearby-places.js` | Signed role-only session; reads/writes `project_nearby_places` using caller-supplied `projectId`, without resolving project organization. | **Blocked.** The referenced relation is absent from the current Preview schema snapshot. Rewrite against the normalized project nearby-place model and enforce parent ownership. |
| `api/dropdown-master.js` | Public reads; signed PFRE admin/owner writes to shared dropdown metadata. No organization filter is applied. | Treat as global reference data, not tenant-owned rows. Confirm the final table classification and implement a deliberate platform-admin write policy before RLS. |
| `api/properties.js` public-list path | Public read of non-deleted rows with `publication_status='published'`; separate `property360Handler` handles the authenticated Property 360 path. | Public catalogue reads need an explicit narrowly scoped published-row policy. Keep private Property 360 reads/writes on the tenant-scoped handler. |
| `api/team-directory.js` / `lib/legacy-team-directory-handler.js` | Preview handler uses organization membership and tenant transactions. Production continues to route to the pre-SaaS legacy handler until its separate migration is approved; the legacy table is platform-wide and lacks tenant membership binding. | Keep the legacy Production path outside tenant RLS batches. Do not alter Production as part of this Preview rollout; migrate it separately with an explicit platform/organization ownership decision. |
| `api/contacts.js` / `lib/legacy-contacts-handler.js` | Preview uses the organization-scoped Contact 360 handler. Production still routes to the pre-SaaS legacy handler while `PFRE_SAAS_TENANT_AUTH_ENABLED` is not enabled there. | Preview tenant changes do not prove the legacy Production path is tenant-safe. Preserve the existing Production gate and handle its migration separately. |
| `lib/contact-normalized-sync.js`, `lib/omni-import-commit.js` | Internal helpers accept an existing PostgreSQL client and explicit organization ID; they do not acquire connections or establish transaction context themselves. | Callers must pass a transaction-bound client after setting tenant context. The Omni Import API now does this; audit every other caller before enabling RLS. |

These findings are route-level code observations, not authorization certification. In particular, a signed role-only session is not a substitute for a verified active organization membership, and a caller-supplied `projectId` is not proof of project ownership.


## Read-only Neon role and RLS recheck (2026-12-27)

A fresh catalog query on Preview branch `br-jolly-morning-bev7eorj` returned 100 public tables, zero tables with RLS enabled, and all five previously applied list-order indexes still present and valid.

The database catalog reports four login-capable roles, including Neon-managed system roles:

| Login role | Superuser | Bypass RLS | Interpretation |
|---|---:|---:|---|
| `cloud_admin` | Yes | Yes | Neon-managed administrative role; never use as the application identity |
| `neon_service` | No | Yes | Neon-managed service role; never use as the application identity |
| `neon_auth` | No | No | Neon-managed authentication role; not a dedicated application runtime identity |
| `neondb_owner` | No | Yes | The only non-system application-style login role currently present; owner/migration identity, not suitable for ordinary RLS-protected application traffic |

This clarifies the earlier shorthand that the branch had one login role: there are four login-capable roles in the catalog, but only `neondb_owner` is the non-system login role available for this application. No dedicated non-owner application runtime role or scheduler role exists. Do not repurpose Neon-managed roles.

The connected read-only SQL session was `neondb_owner`. No role, grant, password, connection string, RLS policy, or application setting was changed by this verification.

## Updated next actions

1. **Complete:** verify the caller audit for `contact-normalized-sync.js` and `omni-import-commit.js`. PR #118 adds `assertTenantContextInTransaction` to normalized contact sync, canonical import creation and source-identity recording; Node tests cover matching, missing and mismatched context. Continue auditing other export paths and scheduled work.
2. Redesign the blocked legacy project routes and their missing child relations against the current normalized Preview schema. Do not add policies for absent relations.
3. Confirm public/global access models for `properties`, `dropdown_master`, and platform-wide team data, then write separate reviewed policies for those models.
4. Establish the actual Render and Vercel runtime database identities. The Neon owner/migration role must not be treated as the application runtime role.
5. Provision and test a Preview-only least-privilege `NOBYPASSRLS` runtime role before any policy rollout or runtime credential switch.
6. **Scheduler deployment blocker:** the current Render Blueprint declares only the Laravel web service; no Render Cron Job/background worker is configured, and none of the three checked-in GitHub workflows has a `schedule` trigger. The two CRM reminder commands therefore have no scheduler runner in the checked-in Preview deployment. Resolve the runner and separate scheduler connection/role before claiming these reminders are operational or RLS-ready.

## Scheduled jobs and background processing audit (2026-12-27)

The two checked-in tenant-aware CRM dispatch commands are not yet RLS-ready:

- `DispatchDueCrmFollowUps` calls `CrmNotificationInbox::dispatchDueFollowUps()`. The service first scans leads and assignee mappings across organizations, then creates notifications and updates lead reminder markers. The scan and per-lead writes do not establish transaction-local organization/membership settings.
- `DispatchLeaveLicenseExpiryReminders` calls `dispatchLeaveLicenseExpiryReminders()`. It scans agreements across organizations and inserts notifications without a tenant transaction or tenant settings.
- `CrmNotificationInbox::linkTeamMemberAccount()` does use a transaction, but it does not set tenant GUCs. `createAssignedLeadFollowUp()` performs multiple tenant queries/writes without an explicit transaction.
- The service applies `organization_id` predicates and joins membership mappings, which is useful application-level scoping but does not satisfy RLS context requirements.

**Blocker:** these are system-initiated multi-tenant jobs, not ordinary user requests. Before adding RLS, design a trusted scheduler identity and a safe per-organization execution model. A global discovery query must not silently depend on a future tenant policy bypass. Each tenant's scan and writes should execute inside a transaction with an explicitly authorized system/recipient membership context, and tests must prove that one tenant's failure cannot leak into or abort another tenant's work.

The Laravel scheduler currently declares 141 scheduled invocations across its Kernel, while the checked-in `app/Console/Commands` tree contains four command classes. Reconcile scheduled signatures with commands actually registered by the application/packages; do not assume every scheduled entry has an implemented tenant-aware handler.

`SafeBackupCommand` is a separate privileged infrastructure path. Its direct-host dump workflow must use a deliberately scoped backup identity and must not depend on the future ordinary application runtime role being an RLS bypass role. Keep backup credentials separate from the runtime credential and test backup/restore independently.

## Verified internal helper call paths

- `api/contacts.js` calls `syncContactNormalizedDetails()` only after it has begun its existing write transaction and set organization plus membership context. Its schema-capability inspection query is metadata-only and intentionally remains outside tenant data context.
- `lib/omni-import-commit.js` also calls `syncContactNormalizedDetails()`, and its canonical contact creation path is invoked by the Omni Import API inside the staging/review transaction after tenant context is set.
- These helpers accept an existing client and do not acquire their own connection. Any future caller must preserve that contract and pass a transaction-bound client with tenant context already established.
- The shared helper now also exposes `assertTenantContextInTransaction`, which reads both custom GUCs on the supplied client and checks that the organization matches the operation. `syncContactNormalizedDetails`, canonical VCF contact creation, and source-identity recording call this assertion before writes whenever the feature flag is enabled. Contacts 360 and both Omni Import commit paths pass the resolved tenant context; missing or mismatched context fails closed. Node tests cover matching, missing, membership-mismatch, and wrong-organization cases.
- `OrganizationCsvExportController` is routed inside the `api/website/v1` group after `website.tenant` and `website.tenant.database-context`; its table queries filter on the authenticated organization ID. It builds the CSV files and ZIP before returning the streamed response, and the stream callback only reads the completed ZIP, so it does not need a live database transaction while streaming.

No queue worker classes were found under the checked-in Laravel `app/Jobs` tree. This is not proof that no external worker exists; deployment process configuration and package-provided jobs still need review.

See [SCHEDULER_RLS_EXECUTION_MODEL.md](./SCHEDULER_RLS_EXECUTION_MODEL.md) for the proposed separate scheduler login, per-organization transaction model, least-privilege table access, and rollout gates. This remains a design only; no scheduler role or secret exists.

## Updated background-job rollout gate

Before RLS policies are enabled:
1. Define a non-interactive scheduler/system actor model, including how organization and membership context are authorized for each tenant.
2. Refactor each tenant-scanning command to enumerate eligible organizations through a reviewed control-plane path, then process each organization in an isolated transaction with transaction-local context.
3. Add tests for two organizations, missing/forged system context, per-tenant rollback, idempotency, and partial failure isolation.
4. Reconcile every scheduled command signature with registered command implementations and inspect each implemented command's tenant data access.
5. Provision a separate backup identity and verify backup plus restore without granting the application runtime role `BYPASSRLS`.

## Runtime connection and environment inventory (2026-12-27)

A read-only environment-key and Neon role audit was performed. Secret values were not retrieved or exposed.

- Render Preview service has `DB_HOST`, `DB_USERNAME`, and `DB_PASSWORD` keys. The environment-variable listing returns key names only; the username/password values were not read.
- Vercel project environment inventory contains Preview `POSTGRES_URL` entries (including branch-scoped overrides). Values remain encrypted and were not decrypted.
- Neither the Render Preview service key list nor the Vercel project environment inventory contains `TENANT_RLS_CONTEXT_ENABLED`. The code default remains disabled.
- The four login-capable Neon roles and their attributes are recorded in the **Read-only Neon role and RLS recheck** section above. `neondb_owner` is the SQL connector identity and has `BYPASSRLS=true`; the other login roles are Neon-managed platform roles, not Omni runtime candidates.
- The encrypted Render/Vercel connection strings were not read, so their exact database login identities and target branches remain unconfirmed.

**Conclusion:** no dedicated least-privilege application runtime role has been provisioned. Do not enable RLS or the tenant-context flag, and do not switch active credentials, until the actual app connection target is verified and a dedicated Preview `NOBYPASSRLS` runtime role is provisioned with reviewed grants. Keep owner/migration and backup identities separate. Role provisioning and secret changes require explicit authorization.


## Scheduled execution availability check (2026-12-27)

- The committed `render.yaml` defines one `web` service only. It has no `cron_job` or `background_worker` declaration.
- The repository's three GitHub Actions workflows have no `schedule` event and no `php artisan schedule:run` / `schedule:work` invocation.
- No `SCHEDULER_DATABASE_URL` key or `omni_scheduler_runtime` login has been provisioned. No scheduler credential or database grant has been changed.
- Therefore, the two CRM reminder commands are present in Laravel's schedule definition but are not shown to be invoked by the checked-in Preview deployment. This is an execution/deployment gap separate from their RLS transaction-context gap.

## Fresh Preview RLS and scheduler-role verification (2026-12-29)

A read-only catalog check was repeated against Preview project `nameless-morning-40071811`, branch `br-jolly-morning-bev7eorj`, database `neondb`:

- Public ordinary tables: **100**.
- Tables with `organization_id`: **84**.
- Tables with RLS enabled: **0**.
- Tables with FORCE RLS: **0**.
- No RLS policy rollout or application credential change was performed.

The scheduler role status has changed from the earlier 2026-12-27 documentation snapshot. The role `omni_scheduler_runtime` now exists as a dormant, non-login privilege template. Catalog attributes were verified as `NOLOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS`. It has narrow column-level grants for the two CRM reminder workflows, including read-only access to the required organization, membership, team-member, lead, agreement and property columns; limited lead reminder-marker UPDATE columns; and specified notification INSERT columns. It has no operational password/login principal and is not connected to a scheduler runner. The role's grants do not provide row isolation while RLS remains disabled.

The active database owner identity `neondb_owner` remains login-capable and has `BYPASSRLS`, `CREATEDB`, and `CREATEROLE`; it is not an acceptable ordinary runtime identity for an RLS cutover. Do not repurpose Neon-managed roles.

### Consequences and remaining gates

1. The existence of the dormant scheduler role does not make reminder dispatch operational. The Render Preview service still has only the Laravel web service; no Cron Job or background worker is configured, and the user has declined paid Render Cron infrastructure. No scheduler credential has been created.
2. The ordinary Render application's actual database username and target endpoint are still unconfirmed because environment-variable audits return key names only. Do not change `DB_USERNAME`, `DB_PASSWORD`, or connection URLs until the actual identity and target branch are independently verified.
3. The tenant resolver still runs before Laravel's tenant-database-context middleware. Shared identity/control-plane reads must have a separately reviewed bootstrap design; ordinary tenant-equality policies must not block login, membership resolution, or permission loading.
4. Neon transaction pooling requires transaction-local GUCs set on the same transaction/connection as every protected query. Session-scoped `SET` remains prohibited.
5. No policies should be enabled until the full route, repository, scheduled-job, export, webhook, stream and storage access inventory is complete and two-tenant tests pass using a dedicated `NOBYPASSRLS` login on an isolated PostgreSQL environment.

**Current conclusion:** Preview remains application-filtered rather than database row-isolated. RLS is not enabled, the tenant-context feature flag remains disabled, and Production is untouched.
