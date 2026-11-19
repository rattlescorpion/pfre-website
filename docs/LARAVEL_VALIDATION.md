# PFRE Laravel Import — Validation Report

**Repository:** \`rattlescorpion/pfre-website\`  
**Branch:** \`consolidate-pfre-omni\`  
**Source:** \`rattlescorpion/pfre-omni\`

## 1. Source transfer

- Source repository: 297 tracked files.
- Transferred source files: 291.
- Intentionally excluded: 6 files (three local Mailpit database/runtime files, the historical repository audit report, the third-party code-citation document with unclear licensing, and the binary favicon).
- Current \`backend/laravel/\` tree: 325 files, including consolidation-specific code and documentation.

## 2. Automated CI

The GitHub Actions workflow \`.github/workflows/pfre-laravel-ci.yml\` passed on commit \`28ecf41ec1326690615e9003bd660981a1dc8439\` (19 November 2026). It validated Composer manifests/dependencies, PHP syntax, Laravel tests, npm dependencies and the Vite production asset build.

The latest changes add:
- Session-based email/password login and logout.
- Login throttling, failed-login counting, account lock/status checks and session regeneration.
- A fail-closed check for accounts with 2FA enabled; these accounts cannot bypass the unfinished second-factor challenge.
- Authentication feature tests.
- Route/sidebar alignment and removal of endpoints whose controllers/views are not implemented.

Both current-head CI jobs passed on commit `e8b418bd90bcbb7a8022b241da6dc5b5156f2b68`. The suite contains twenty-one SQLite feature/unit tests, including authentication, role/permission inheritance and denial, e-Registration API access and verification logic. The PostgreSQL job successfully ran all Laravel migrations on an isolated PostgreSQL 16 schema and verified the unit-configuration SQL migration twice.

**Important test limitation:** CI uses in-memory SQLite, not Neon/PostgreSQL. The CI jobs provide a repeatable baseline: twelve SQLite feature/unit tests, Composer/PHP syntax checks, Vite build, full PostgreSQL 16 migrations, unit SQL migration idempotency and route listing. They do not prove production security, complete business workflows, Neon-specific settings, or data migration correctness.

## 3. Current deployment status

- Vercel reports **Deployment rate limited — retry in 24 hours** for the current branch head. An earlier code commit's preview completed, but the latest preview is not confirmed. This is a deployment quota restriction, not a failed Laravel CI result.
- The root Vercel deployment contains 12 API function files, exactly the Hobby-plan maximum. Do not add a thirteenth function.
- PR #4 remains a draft. No merge or production deployment has been performed.

## 4. Database boundary and Neon plan

PFRE's existing website/CRM uses Neon PostgreSQL. The imported Laravel Docker environment is MySQL-based. Laravel's PostgreSQL connection supports:

- \`DB_SCHEMA=pfre_omni\` as its dedicated PostgreSQL \`search_path\`.
- \`DB_SSLMODE=require\` for Neon TLS.
- \`APP_TIMEZONE=Asia/Kolkata\` for application-local time handling.

**Schema isolation is mandatory.** Laravel migrations create generic table names such as \`projects\`, \`properties\`, \`users\`, and \`migrations\`. Do not point Laravel's migration search path at the website's existing \`public\` schema. Create \`pfre_omni\` only on an approved disposable Neon branch/database, then validate migrations and seeders there. No production schema has been created and no production migration has run.

The full migration set has passed on a clean PostgreSQL 16 CI service using an isolated `pfre_omni` schema. This does not validate Neon-specific networking, existing Neon schema state, data migration, production query plans, or every model query. Validate seeders, model queries and package-specific SQL on an approved disposable Neon branch before considering integration.

## 5. Authentication and route integrity

A minimal Laravel session login/logout path is now implemented. Public registration remains disabled. The current login intentionally rejects accounts with 2FA enabled until a full second-factor challenge and recovery flow is implemented. Password reset, account provisioning UI, email verification and 2FA challenge/recovery are not yet available.

Web routes and sidebar navigation now expose only implemented controller actions/views: dashboard, lead creation, property list/create, and employee list. Unsupported finance, document, project, task and other incomplete module routes are deliberately not registered.

The API route file is limited to the e-Registration controller and authenticated Sanctum requests. API login/token issuance is not implemented in this Laravel import; protected API access requires a separately provisioned Sanctum token. PFRE's custom role/permission pivots now back e-Registration permission checks. Pagination, tenant scoping and a secure document-upload/storage workflow remain required. E-registration fields now match the actual table schema; PAN and Aadhaar are encrypted before persistence and omitted from API resources. The current endpoint still requires role/ownership authorization, pagination and an approved file-upload/storage flow before production use.

A custom PFRE RBAC model now uses `roles`, `permissions`, `user_roles`, `user_permissions`, and `role_permissions`. Baseline e-Registration permissions are seeded by role, and e-Registration endpoints enforce view/create/update/verify permissions. Explicit user-level denial overrides role grants. This is a first vertical slice, not a complete authorization system: tenant isolation is not implemented, and every remaining module still needs policies and ownership checks.

## 6. Remaining application blockers

1. Implement the missing controllers, views, services, policies and feature tests for remaining CRM, contacts, project, property-unit, finance, GST, document and HRMS workflows; currently registered routes are intentionally limited to existing implemented actions.
2. Complete password reset, account provisioning, email verification and 2FA challenge/recovery flows.
3. Extend RBAC and ownership checks to every remaining sensitive route, service and API resource; implement tenant isolation before multi-tenant use.
4. Test login, account lockout, inactive/suspended users, 2FA-enabled accounts, session expiry and CSRF behavior in the chosen hosting environment.
5. Validate all migrations and data access on a disposable PostgreSQL database using the isolated \`pfre_omni\` schema.

## 7. Hosting and release blockers

- The existing website remains at the repository root and Vercel remains its deployment target.
- Laravel requires a separate PHP 8.4-compatible runtime and a deliberate reverse-proxy/subdomain routing plan.
- The current Docker Compose stack is a local MySQL/Redis development stack, not a production deployment specification.
- Redis sample configuration and local fallback credentials are development-only. Do not expose or reuse them in production.
- Select persistent storage, queue worker, scheduler, backup and restore procedures.
- Keep root Vercel at or below 12 serverless functions.

## 8. Release decision

**Not ready to merge or deploy.** Keep PR #4 in draft until Neon compatibility is proven on a disposable branch, tenant isolation and remaining module authorization/workflows are implemented and tested, and PHP hosting/routing is approved. Current-head GitHub Actions CI passed; Vercel's current preview is rate-limited. No production deployment is authorized.
