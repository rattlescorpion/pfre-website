# PFRE Laravel Integration Readiness

**Status:** Source imported; integration is not production-ready.  
**Canonical repository:** \`rattlescorpion/pfre-website\`  
**Laravel path:** \`backend/laravel/\`

## Architecture

Keep one Git repository with separate runtimes:

- Existing static website and Node/Vercel APIs stay at the repository root.
- Laravel runs from \`backend/laravel/\` on a PHP 8.4-compatible host.
- Neon PostgreSQL remains the relational database, with Laravel isolated in the \`pfre_omni\` schema.
- The root Vercel deployment already uses all 12 serverless function slots allowed by the Hobby plan. Do not add a thirteenth API function.

## Authentication and route integrity

A minimal email/password session login, logout, account lock check, failed-login counter, session regeneration and login throttling are implemented. Public user registration is deliberately disabled. Accounts must be provisioned by a controlled administrator process.

Accounts with two-factor authentication enabled are denied access until the full second-factor challenge flow is implemented; the login must not silently bypass 2FA. Email verification is not enforced because the source import has no verification workflow. Password reset, recovery, account provisioning UI and complete 2FA remain future work.

Web navigation and routes were reduced to actions with existing controllers and views. Unsupported placeholder routes for unfinished finance, documents, projects, task, and other modules are not exposed. API routes are limited to the existing e-Registration controller behind Sanctum. Other CRM, inventory, finance and HRMS API routes are not registered until their controllers, policies and tests exist.

## Database isolation

Laravel's PostgreSQL connection supports \`DB_SCHEMA=pfre_omni\` and \`DB_SSLMODE=require\`; application timezone defaults to \`Asia/Kolkata\`. Do not use PostgreSQL's \`public\` schema for Laravel migrations because generic table names may collide with existing website tables.

Only create the \`pfre_omni\` schema on an approved disposable Neon branch/database, then test all migrations and seeders there. No production schema has been created and no production migrations have run.

## Validation

GitHub Actions passed on commit `1f95bc01179ebbb6ead57e16c026ee650e578ed8`: Composer/PHP syntax checks, five SQLite tests, Vite build, all Laravel migrations on PostgreSQL 16, route listing, and a twice-applied unit-configuration SQL migration against a disposable PostgreSQL test table. The final code commit `a542b97effd535494b76b771039585689d667e09` passed both GitHub Actions jobs: Composer/PHP syntax checks, twelve SQLite feature/unit tests, Vite build, all Laravel migrations on PostgreSQL 16, route listing and unit SQL migration idempotency. e-Registration schema alignment and encrypted PAN/Aadhaar storage are included. The custom PFRE role/permission tables and e-Registration permission checks are included and covered by tests. This does not prove Neon connectivity, tenant isolation, existing production schema compatibility, or all business workflow correctness. Vercel currently rate-limits a new preview deployment for this branch; an earlier code preview completed successfully. This is not a production release. This does not prove Neon connectivity, existing production schema compatibility, RBAC, or business workflow correctness. The latest Vercel preview deployment completed successfully; this is not a production release. Expand feature tests for every business module.

## Remaining blockers

- PFRE RBAC is implemented as a first vertical slice: baseline roles, permissions and role/user pivots are available; e-Registration endpoints enforce explicit permissions. Tenant isolation and policies for the remaining modules are not implemented. The current proprietor/super-admin user administration policy must not be treated as tenant-safe.

- The e-Registration API now validates against the actual table schema, encrypts PAN/Aadhaar at rest, and omits raw identifiers from API responses. It still needs role/ownership authorization, pagination, a controlled document-upload/storage workflow and a Neon integration test.

1. Validate Neon-specific connection settings and run controlled integration tests on a separate disposable Neon branch; CI migration checks are green but do not touch Neon.
2. Implement missing controllers, policies, and business workflows for the remaining modules.
3. Complete password reset, account provisioning, email verification, 2FA challenge and recovery flows.
4. Extend role/permission enforcement to every sensitive route and service; implement tenant isolation and ownership scoping before multi-tenant use.
5. Select PHP hosting, subdomain/reverse-proxy, persistent storage, queue worker and scheduler.
6. Harden Redis and production secrets; local Docker credentials are development-only.
7. Keep PR #4 draft until all blockers pass review. Do not merge or deploy production as part of this work.
