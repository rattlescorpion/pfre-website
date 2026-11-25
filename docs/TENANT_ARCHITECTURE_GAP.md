# PFRE tenant architecture integration gap

**Status:** Design and implementation blocker — no tenant schema changes have been made to Laravel or production.

## Existing website tenant model

The current root website code already resolves an organization-scoped context in `lib/auth/tenant-context.js`. It verifies the signed session, resolves the active user and organization membership, and returns a membership ID, organization ID, organization slug, role and permission set. Its query references `app_users`, `organization_memberships`, `organizations`, `membership_roles`, `roles`, `role_permissions`, `permissions` and `organization_modules`.

The root `api/contacts.js` uses that context and scopes reads, updates and deletes by `organization_id`. It also checks that assigned team members belong to the same organization. The team-directory API follows the same organization-scoped pattern. The root's tenant/team integrity migration uses composite organization/member relationships.

## Imported Laravel gap

The Laravel migration set currently creates its own users, roles, permissions, user-role and user-permission tables. It does not create or map `organizations`, `organization_memberships`, `app_users`, or `organization_id` on its business tables. The custom Laravel RBAC is therefore a first single-application permission slice, not the same tenant-membership authorization model used by the existing website.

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
