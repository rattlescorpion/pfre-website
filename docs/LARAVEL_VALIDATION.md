# PFRE Laravel Import — Validation Report

**Repository:** `rattlescorpion/pfre-website`  
**Branch:** `consolidate-pfre-omni`  
**Source:** `rattlescorpion/pfre-omni`

## 1. Source transfer

- Source repository: 297 tracked files.
- Transferred source files: 291.
- Intentionally excluded: 6 files (three local Mailpit database/runtime files, the historical repository audit report, the third-party code-citation document with unclear licensing, and the binary favicon).
- Current `backend/laravel/` tree: 315 files, including consolidation-specific documentation and safety files.

## 2. Automated CI

The GitHub Actions workflow `.github/workflows/pfre-laravel-ci.yml` completed successfully on commit `28ecf41ec1326690615e9003bd660981a1dc8439` (19 November 2026).

- Composer manifest validation: passed.
- Composer dependency installation: passed.
- PHP syntax lint: passed.
- Laravel test suite: passed.
- Node dependency installation: passed.
- Vite production asset build: passed.

**Important test limitation:** CI runs against in-memory SQLite, not Neon/PostgreSQL. The suite currently contains only two example tests. These checks establish a baseline build, not business workflow correctness, PostgreSQL compatibility, security readiness, or production readiness. Any subsequent code change must pass CI again.

## 3. Current deployment status

- The Vercel check on the latest consolidation head reported: **Deployment rate limited — retry in 24 hours**. This is a Vercel deployment/build quota restriction, not a Laravel CI failure. No deployment success should be inferred from the green GitHub Actions check.
- The root Vercel deployment currently contains 12 API function files, exactly the Hobby-plan maximum. Do not add a thirteenth function. Keep the existing root deployment and its routing unchanged.
- PR #4 remains a draft. Do not merge or deploy until all blockers below are resolved.

## 4. Database boundary and Neon plan

PFRE's existing website/CRM uses Neon PostgreSQL. The imported Laravel Docker environment is MySQL-based. Laravel's PostgreSQL connection now supports:

- `DB_SCHEMA=pfre_omni` as its dedicated PostgreSQL `search_path`.
- `DB_SSLMODE=require` for Neon TLS.
- `APP_TIMEZONE=Asia/Kolkata` for application-local time handling.

**Schema isolation is mandatory.** Laravel migrations create generic table names such as `projects`, `properties`, `users`, and `migrations`. Do not point Laravel's migration search path at the website's existing `public` schema. Once a separate test database/branch is approved, create a dedicated schema as the database owner:

```sql
CREATE SCHEMA IF NOT EXISTS pfre_omni;
```

Then configure the Laravel runtime with `DB_CONNECTION=pgsql`, `DB_SCHEMA=pfre_omni`, `DB_SSLMODE=require`, and the approved Neon connection values. This configuration change does not create the schema and does not run migrations. No production schema or migration has been changed by this work.

The migration files use Laravel Schema Builder constructs, but a complete PostgreSQL migration run has not yet been performed. Verify foreign keys, enum/check behavior, JSON columns, indexes, seeders, model queries and package-specific SQL against a disposable PostgreSQL database before considering Neon integration.

## 5. Application blockers

A staff email/password sign-in page and session controller are now present. Login is throttled, session IDs are regenerated after authentication, logout invalidates the session, and failed attempts update the existing account-lockout counters. Public self-registration is intentionally disabled; initial accounts are provisioned through the protected AdminSeeder. Email verification is not enabled until its routes and workflow are implemented. Three authentication smoke tests have been added. The authentication and navigation code passed the GitHub Actions Laravel CI on commit `8b61f05c822c298fde8f55c04429e19b21aa8d1e`; a duplicate workflow run was cancelled. The subsequent commit changed documentation only.

Named rate limiters are now loaded from `routes/rate-limiting.php` before route registration. The authenticated sidebar links were corrected for existing CRM, inventory, finance-invoice and HRMS employee routes. Unimplemented menu items are shown as disabled rather than linking to missing route names. The profile action remains unavailable.

The existing route files still reference controller classes not present in the imported source tree:

### Web routes
- `App\\Http\\Controllers\\ProjectController`
- `App\\Http\\Controllers\\Finance\\FinanceController`
- `App\\Http\\Controllers\\DocumentController`
- `App\\Http\\Controllers\\Crm\\ERegistrationController`

### API routes
- `App\\Http\\Controllers\\Api\\Auth\\AuthApiController`
- `App\\Http\\Controllers\\Api\\Crm\\LeadApiController`
- `App\\Http\\Controllers\\Api\\Inventory\\PropertyApiController`
- `App\\Http\\Controllers\\Api\\Finance\\InvoiceApiController`
- `App\\Http\\Controllers\\Api\\Finance\\JournalApiController`
- `App\\Http\\Controllers\\Api\\Hrms\\PayrollApiController`
- `App\\Http\\Controllers\\Api\\Hrms\\AttendanceApiController`

These are not operational endpoints. Implement controllers with request validation, authorization policies, service/repository logic and feature tests before exposing the routes.

Blade dashboard navigation also references route names that are not defined. Reconcile every navigation item against the route table. A full authenticated login/logout/profile flow and RBAC verification are still required.

## 6. Hosting and release blockers

- The existing website remains at the repository root and Vercel remains its deployment target.
- Laravel requires a separate PHP 8.4-compatible runtime and a deliberate reverse-proxy/subdomain routing plan. A monorepo does not require one runtime.
- The current Docker Compose stack is a local MySQL/Redis development stack, not a production deployment specification.
- Redis sample configuration and local fallback credentials are development-only. Do not expose or reuse them in production.
- No Laravel migrations have been executed against production Neon.
- No production deployment or merge has been performed.

## 7. Release decision

**Not ready to merge or deploy.** Keep PR #4 in draft until the missing controllers and route names are reconciled, authentication/RBAC is implemented and tested, PostgreSQL compatibility is proven on a disposable database, business-module tests are added, and PHP hosting/routing is approved.
