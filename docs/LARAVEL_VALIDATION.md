# PFRE Laravel Import — Validation Report

**Repository:** `rattlescorpion/pfre-website`  
**Branch:** `consolidate-pfre-omni`  
**Source:** `rattlescorpion/pfre-omni`

## 1. Source transfer

- Original source repository: 297 tracked files.
- Transferred source files: 291.
- Intentionally excluded: six files (three local Mailpit database/runtime files, historical repository audit report, third-party code-citation document with unclear licensing, and binary favicon).
- Current `backend/laravel/` tree: 325 files, including consolidation-specific code and documentation.

## 2. Latest automated CI

GitHub Actions passed on commit `58d649f0c5ce6715a52d919798af4fc58621f197` (19 November 2026). Both jobs completed successfully.

**Laravel source job**
- Composer manifest validation and dependency installation.
- PHP syntax checks.
- 21 SQLite feature/unit tests.
- npm dependency installation and Vite production asset build.

**PostgreSQL job**
- Full Laravel migration set applied to an isolated PostgreSQL 16 schema.
- Laravel route registration check.
- Exact PFRE unit-configuration SQL migration applied twice to a disposable PostgreSQL test table.

The suite covers session authentication and lock states, role/permission inheritance and explicit denials, e-Registration API authentication/authorization, KYC encryption, response privacy, approval permission rules and verification status.

**Test boundary:** SQLite feature/unit tests are not Neon tests. The PostgreSQL job validates migrations on a clean disposable PostgreSQL 16 service. Neither job proves Neon connectivity, production data migration, production query plans, tenant isolation, or every business workflow.

## 3. Current deployment status

- Vercel reports **Deployment rate limited — retry in 24 hours** for the latest branch head. An earlier preview completed, but the latest preview is not confirmed.
- This is a Vercel deployment quota restriction, not a failed Laravel CI result.
- The root Vercel deployment has 12 API function files, exactly the Hobby-plan maximum. Do not add a thirteenth function.
- PR #4 remains open and draft. No merge or production deployment has been performed.

## 4. Database boundary and Neon plan

PFRE's existing website/CRM uses Neon PostgreSQL. The imported Laravel Docker environment is MySQL-based. Laravel's PostgreSQL connection supports:

- `DB_SCHEMA=pfre_omni` as a dedicated PostgreSQL search path.
- `DB_SSLMODE=require` for Neon TLS.
- `APP_TIMEZONE=Asia/Kolkata` for application-local time handling.

**Schema isolation is mandatory.** Laravel migrations create generic names such as `projects`, `properties`, `users` and `migrations`. Do not point Laravel migrations at the existing website's `public` schema. Create `pfre_omni` only on an approved disposable Neon branch/database, then validate migrations and seeders there. No production schema has been created and no production migrations have run.

The full migration set passed on an isolated PostgreSQL 16 CI service. This does not validate Neon-specific networking, existing Neon schema state, production data migration, production query plans, or all model queries.

## 5. Authentication, RBAC and e-Registration

A minimal session login/logout path is implemented. Public registration remains disabled. Accounts with 2FA enabled are denied access until the full second-factor challenge and recovery flow exists. Password reset, account provisioning UI and email verification are not yet implemented.

A custom PFRE RBAC model uses `roles`, `permissions`, `user_roles`, `user_permissions` and `role_permissions`. Baseline roles include proprietor, sales manager, field agent and accountant. Explicit user-level denial overrides a role grant.

The e-Registration API is the first protected vertical slice:
- Sanctum authentication is required.
- View, create, update and verify actions require explicit permissions.
- Filing-status changes require the separate `e-registrations.approve` permission.
- New records always start with `Pending` status; create payloads cannot mark a record Approved.
- PAN/Aadhaar values are encrypted before database persistence and raw identifiers are not returned.
- List results are paginated (25 by default, capped at 100).
- Internal document paths are neither accepted from API input nor returned by API resources.

**Not production-complete:** tenant and property ownership scoping, private document upload/storage, Neon integration, and full business-module policies are outstanding. API token issuance is not implemented in this import; protected API access requires a separately provisioned Sanctum token.

## 6. Tenant architecture integration gap

The existing root website resolves active organization membership in `lib/auth/tenant-context.js` and scopes contacts/team-directory records by `organization_id`. The imported Laravel migration set does not create/map that organization-membership model or add `organization_id` to its business tables. Separate `pfre_omni` schema isolation is not tenant isolation. A shared identity/membership contract and organization-scoped data migration are required before the runtimes can safely share tenant-facing workflows. See [the tenant architecture gap](TENANT_ARCHITECTURE_GAP.md).

## 7. Remaining application blockers

1. Implement tenant isolation and property/contact ownership scoping before multi-tenant or multi-user production use.
2. Implement private document upload/storage, authorization and download access for e-Registration files.
3. Complete missing CRM, contacts, projects, property-unit, finance, GST, document and HRMS controllers, policies, services and feature tests.
4. Complete password reset, account provisioning, email verification and 2FA challenge/recovery.
5. Test all supported workflows on an approved disposable Neon branch.
6. Test the existing website's read/write and GitHub backup behavior after any approved integration.
7. Select PHP hosting, subdomain/reverse-proxy routing, persistent storage, queue workers and scheduler.

## 8. Release decision

**Not ready to merge or deploy.** Keep PR #4 in draft until Neon compatibility, tenant/ownership authorization, document storage, remaining module workflows and PHP hosting/routing are reviewed and approved. Latest GitHub Actions validation passed; the latest Vercel preview is rate-limited. No production deployment is authorized.
