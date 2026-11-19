# PFRE Laravel Integration Readiness

**Status:** Source imported and CI-validated; integration is not production-ready.  
**Canonical repository:** `rattlescorpion/pfre-website`  
**Laravel path:** `backend/laravel/`

## Architecture

Keep one Git repository with separate runtimes:

- Existing static website and Node/Vercel APIs stay at the repository root.
- Laravel runs from `backend/laravel/` on a PHP 8.4-compatible host.
- Neon PostgreSQL remains the relational database, with Laravel isolated in the `pfre_omni` schema.
- The root Vercel deployment uses all 12 serverless function slots allowed by the Hobby plan. Do not add a thirteenth API function.

## Authentication and route integrity

A minimal email/password session login/logout, login throttling, failed-login counter, account lock/status checks and session regeneration are implemented. Public registration is disabled. Accounts must be provisioned by a controlled administrator process.

Accounts with 2FA enabled are denied access until the full second-factor challenge and recovery flow exists. Password reset, account provisioning UI, email verification and complete 2FA remain future work.

Web navigation and routes expose only actions with existing controllers/views. Unimplemented finance, documents, projects, task and other module routes are not exposed. API routes are limited to the e-Registration controller behind Sanctum. Other CRM, inventory, finance and HRMS API routes remain unregistered.

## RBAC and e-Registration vertical slice

The custom PFRE role/permission tables support baseline roles and explicit per-user grants/denials. E-registration view/create/update/verify operations require explicit permissions. Filing-status changes require the separate approval permission. Create payloads cannot set a record to Approved; new registrations start as Pending.

The e-Registration list endpoint is paginated (25 default, maximum 100). PAN/Aadhaar are encrypted before persistence and raw values are omitted from resources. Internal file paths are not accepted from API payloads or exposed by resources.

This is not a complete authorization system. Tenant isolation, property ownership scoping and authorization across the remaining modules are not implemented. Private document upload/storage and download authorization are not yet available.

## Database isolation

Laravel's PostgreSQL connection supports `DB_SCHEMA=pfre_omni` and `DB_SSLMODE=require`; application timezone defaults to `Asia/Kolkata`. Do not use PostgreSQL's `public` schema for Laravel migrations because generic table names may collide with existing website tables.

Only create the `pfre_omni` schema on an approved disposable Neon branch/database, then test migrations, seeders and data access there. No production schema has been created and no production migrations have run.

## Validation

GitHub Actions passed on commit `58d649f0c5ce6715a52d919798af4fc58621f197` (19 November 2026). The source job passed Composer validation/install, PHP syntax, 21 SQLite feature/unit tests, npm install and Vite build. The PostgreSQL job passed all Laravel migrations on an isolated PostgreSQL 16 schema, route checks and the unit-configuration SQL migration twice. This does not prove Neon connectivity, existing production schema compatibility, tenant isolation or all business workflow correctness.

Vercel reports a 24-hour deployment rate limit for the latest branch head. This is separate from the green GitHub Actions checks and does not mean a new preview was deployed.

## Tenant model integration gap

The existing Node/Vercel application already uses an organization-membership tenant context for contacts and team-directory APIs. Laravel currently has separate users and role/permission tables and no organization-membership mapping or `organization_id` across its business tables. A separate `pfre_omni` schema prevents table collisions but does not provide tenant isolation. Do not add ad hoc tenant fields or connect the runtimes until the canonical user identity, membership/session contract, organization-scoped foreign keys, data backfill and cross-tenant negative tests are designed. See [the tenant architecture gap](TENANT_ARCHITECTURE_GAP.md).

## Remaining blockers

1. Validate Neon connection settings, migrations, seeders and model queries on an approved disposable Neon branch.
2. Implement tenant isolation and ownership scoping for users, properties, contacts and registrations.
3. Implement a private document upload/storage/download workflow with access checks.
4. Complete controllers, policies, services and tests for remaining CRM, contacts, project, property-unit, finance, GST, documents and HRMS workflows.
5. Complete password reset, account provisioning, email verification and 2FA challenge/recovery.
6. Select PHP hosting, subdomain/reverse-proxy routing, persistent storage, queue worker and scheduler.
7. Harden Redis and production secrets; local Docker credentials are development-only.
8. Keep PR #4 in draft. Do not merge, run production migrations or deploy production as part of this work.
