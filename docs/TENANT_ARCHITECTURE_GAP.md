# PFRE tenant architecture integration gap

**Status:** Design and implementation blocker — no tenant schema changes have been made to Laravel or production.

## Existing website tenant model

The current root website code already resolves an organization-scoped context in `lib/auth/tenant-context.js`. It verifies the signed session, resolves the active user and organization membership, and returns a membership ID, organization ID, organization slug, role and permission set. Its query references `app_users`, `organization_memberships`, `organizations`, `membership_roles`, `roles`, `role_permissions`, `permissions` and `organization_modules`.

The root `api/contacts.js` uses that context and scopes reads, updates and deletes by `organization_id`. It also checks that assigned team members belong to the same organization. The team-directory API follows the same organization-scoped pattern. The root's tenant/team integrity migration uses composite organization/member relationships.

## Imported Laravel gap

The imported Laravel code still contains legacy `users`, roles and permissions migrations, but those tables are not the canonical identity source for the shared website session. Laravel's web login now issues the existing PFRE signed-cookie format from the configured owner credentials; `ResolveWebsiteTenant` verifies that cookie and resolves the active `app_users` record, membership, organization roles and permissions from the shared identity tables. The preview database inventory now shows organization ownership columns on the tenant data tables; repository-level enforcement and runtime verification remain necessary.

The Laravel connection intentionally uses `search_path=pfre_omni` for its imported application tables, while the canonical website identity and organization-membership tables remain in PostgreSQL's `public` schema. The shared-session middleware must therefore qualify those canonical identity/authorization tables with `public.` explicitly; unqualified lookups would incorrectly search `pfre_omni` first and can fail even when the website tables exist. This schema qualification is an integration correction, not proof that all tenant-owned Laravel business tables are organization-scoped.

A separate `pfre_omni` PostgreSQL schema prevents table-name collisions, but schema isolation is **not tenant isolation**. Do not assume that separate schemas or a Laravel role named proprietor/admin enforce organization-level data boundaries.

## Required architecture before connecting the runtimes

1. Agree on one canonical user identity and organization-membership source. Map Laravel authentication to a stable user/membership identifier; do not trust a client-supplied organization ID or use email alone as the authorization boundary.
2. Define the shared session/token contract between the Node/Vercel and PHP runtimes, including expiry, revocation, CSRF/session protections and organization selection when a user belongs to multiple organizations.
3. Make organization context mandatory for every tenant-owned query and write. Scope repository/service operations server-side, not only controllers or UI.
4. Add `organization_id` to every tenant-owned Laravel entity with appropriate indexes, organization-scoped unique constraints and composite foreign keys where relationships must remain within one organization.
5. Define which data is global platform configuration versus organization-owned data. Module entitlements must be checked against the active organization's enabled modules.
6. Plan a reviewed backfill for existing Laravel records before enforcing NOT NULL constraints. No default organization should be silently assigned to all existing data.
7. Add cross-tenant negative tests: a user in organization A must not list, read, update, delete, export or infer records belonging to organization B.
8. Validate the migration and data mapping on an isolated PostgreSQL schema and approved disposable Neon branch before any production use.

## Release rule

Do not connect Laravel to the existing tenant-facing contacts/team APIs or claim multi-tenant SaaS readiness until the shared identity, membership and organization-scoped data model is implemented and independently tested. No production database or deployment was changed for this audit.

## Validation added on the consolidation branch

- `ResolveWebsiteTenantTest` covers missing and tampered sessions, expired sessions, canonical active membership resolution, permission/module entitlement resolution, and the multiple-membership selection response.
- A cross-organization contact repository test verifies that an organization A context cannot list or fetch an organization B contact.
- The tenant middleware qualifies shared identity tables as `public.*` on PostgreSQL and uses unqualified table names on SQLite so the same feature tests can run in the isolated in-memory test database.
- `.github/workflows/laravel-tests.yml` was added to run Composer validation, PHP syntax checks, and the Laravel suite against SQLite. A green workflow result is still required; adding the workflow is not itself proof that tests pass.


## Read-only Neon preview schema inventory (25 November 2026)

A catalog-only inspection was run against the isolated Neon branch `pfre-unified-preview-2026-11-19` in project `pfre-preview`; no SQL writes or migrations were executed.

- The `public` schema contains 55 base tables.
- 41 tables contain an `organization_id` column, and all 41 columns are `NOT NULL` in this branch.
- The remaining 14 tables without `organization_id` are shared identity, organization-root, permission/plan, or reference/master tables (including `app_users`, `organizations`, `permissions`, `platform_modules`, `subscription_plans`, and location/document-type masters). Their global/shared classification still needs an explicit ownership review.
- Catalog constraints show organization references and composite organization-aware relationships across contact, project, property and membership structures. This is a schema-level signal only; it does not prove every application query is correctly scoped.
- No production branch was inspected for writes, altered, or migrated.

## Shared-session implementation and remaining deployment checks

- Laravel login now signs the same `__Host-pfre_session` payload used by the PFRE website, with a 12-hour expiry, HMAC-SHA256 signature, Secure, HttpOnly and SameSite=Lax cookie attributes.
- Laravel excludes this cookie from its own cookie encryption middleware and resolves the user principal from the canonical active organization membership on protected web routes.
- The login uses `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `SESSION_SECRET`; the Render service must have the same owner credentials and signing secret configured. Environment-variable values cannot be read back through the available Render connection, so their presence/equality has not been verified here.
- The GitHub workflow must finish green, and a real Render login/logout smoke test must be performed before treating authentication as complete. The preview deployment is not yet approved for operational use.


## Follow-on tenant application audit (25 November 2026)

- Dashboard KPI queries now use the active `TenantContext` and filter leads, properties, projects and contacts by `organization_id`. The previous dashboard counted legacy unscoped `leads`, `leases` and `tickets` tables and did not represent the canonical tenant data.
- The Laravel web lead form now writes to `pfre_crm_leads` with the active organization ID, rather than the legacy unscoped `leads` table.
- The property inventory and create form now read/write the canonical `properties` table with organization filtering and the canonical schema fields. City, state and PIN code are retained as part of the full address.
- Removed the nonfunctional “Remember me” checkbox; the UI now accurately states the 12-hour session lifetime.
- Added isolated SQLite tests proving the LeadRepository and PropertyRepository do not list or fetch another organization's records, alongside the existing Contacts isolation test.
- Automated validation on commit `7ad6fa841257c34dbe1e8dba05adc88f1c2bcca3`: 58 tests passed, 247 assertions, with two non-failing warnings. The subsequent login-view-only commit is running the same workflow.
- These changes do not yet replace the separate API permission model with complete per-action RBAC for all web form routes. Employee/team assignment, project/property update/delete, export, and audit coverage remain in the next audit pass.
