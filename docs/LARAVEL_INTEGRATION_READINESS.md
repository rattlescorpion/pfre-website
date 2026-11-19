# PFRE Laravel Integration Readiness

**Status:** Imported source is present; integration is not production-ready.  
**Canonical repository:** `rattlescorpion/pfre-website`  
**Laravel path:** `backend/laravel/`  
**Source repository retained:** `rattlescorpion/pfre-omni`

## Architecture decision

Keep one Git repository but retain separate application runtimes:

- The existing static website and Node/Vercel APIs stay at the repository root.
- Laravel runs from `backend/laravel/` on a PHP 8.4-compatible host.
- Neon PostgreSQL remains PFRE's primary relational database.
- GitHub backup remains a separate backup path; it is not a substitute for database transactions or tested restore procedures.

The root Vercel deployment currently uses all 12 serverless function slots allowed by the Hobby plan. Do not add API files under root `api/` unless a function is deliberately consolidated into an existing router and the deployed function count is rechecked.

## PostgreSQL isolation

The Laravel source originally targeted MySQL locally. The PostgreSQL connection configuration now reads:

- `DB_SCHEMA` (defaults to `pfre_omni`) for the connection search path.
- `DB_SSLMODE` (defaults to `require`) for TLS mode.
- `APP_TIMEZONE` (defaults to `Asia/Kolkata`) for the PHP/Laravel application timezone.

Do not use PostgreSQL's `public` schema for the Laravel migrations. The imported migrations create generic names that may already exist in PFRE's website/CRM database. The separate `pfre_omni` schema is intended to isolate these tables.

After approval and only on a disposable Neon branch/database, connect as the database owner and create the schema:

```sql
CREATE SCHEMA IF NOT EXISTS pfre_omni;
```

Set Laravel environment variables to `DB_CONNECTION=pgsql`, `DB_SCHEMA=pfre_omni`, `DB_SSLMODE=require`, and the approved host, port, database, username and password. Do not commit connection strings or credentials. This schema has not been created in production, and migrations have not been run.

## Validation completed

The GitHub Actions workflow has passed Composer validation/install, PHP syntax lint, the Laravel smoke test suite, npm install and Vite build on commit `28ecf41ec1326690615e9003bd660981a1dc8439`. CI uses in-memory SQLite and only two example tests; it does not validate PostgreSQL or business workflows.

Vercel separately reported a deployment rate limit (retry in 24 hours) on the latest consolidation commit. This is not evidence of a Laravel build failure, but it means the corresponding Vercel preview is not currently confirmed.

## Authentication and navigation progress

A basic staff email/password session flow is now implemented: GET/POST login, logout, login throttling, session regeneration, failed-login counters and account lockout checks. Public registration remains disabled; initial accounts are provisioned via the protected AdminSeeder. Email verification, password reset and profile management are not yet implemented. Sidebar links now use registered route names for existing CRM leads, inventory properties, finance invoices and HRMS employees; unfinished modules are clearly disabled until their controllers/routes are built. The named API rate limiters are loaded before route registration. Three authentication feature tests have been added, and the authentication/navigation changes passed the Laravel CI workflow on commit `8b61f05c822c298fde8f55c04429e19b21aa8d1e`. CI uses SQLite and these remain smoke tests, not PostgreSQL or full business workflow tests.

## Known blockers

1. Missing controller classes referenced by Laravel web/API routes (see `LARAVEL_VALIDATION.md`).
2. Blade navigation references route names that are not registered.
3. Login/logout/profile and RBAC flows need end-to-end implementation and tests.
4. Laravel migrations and query behavior need PostgreSQL validation against an isolated disposable database.
5. The PHP hosting provider, subdomain/reverse proxy, persistent storage, queue worker and scheduler arrangement are not selected.
6. Root Vercel function budget is already full at 12/12.
7. Redis sample configuration is local-development-only and must be hardened before any shared environment.

## Next execution sequence

1. Implement the missing web/API controllers and reconcile every route name; do not expose placeholder controllers.
2. Complete password reset, email verification, profile management and end-to-end RBAC tests around the new sign-in/logout baseline.
3. Provision an isolated PostgreSQL test database/schema and run Laravel migrations/seeders there.
4. Add real feature tests for projects, exact unit configurations, properties, contacts, leads, finance and HRMS.
5. Select PHP hosting and configure subdomain/routing, TLS, storage, Redis/queue and scheduled tasks.
6. Run integration tests between Laravel and the existing website APIs without changing production data.
7. Verify Vercel still has no more than 12 serverless functions and run a production rollback review.
8. Only then request review to convert PR #4 from draft and merge.

## Safety boundary

No production Neon schema, credentials, Vercel routing or deployment settings were changed as part of this readiness work. Do not run migrations, seeders, deployment commands or merge actions against production without a separate explicit approval.
