# PFRE single-repository consolidation

## Target repository

`rattlescorpion/pfre-website` is the canonical repository. Vercel remains connected to this repository so the public website and existing production deployment are not displaced.

## Source repository

The Laravel application currently lives in `rattlescorpion/pfre-omni` (source branch: `main`). Its tracked tree contains 297 files (approximately 1.6 MB). The application uses Laravel 10, PHP 8.4, MySQL, Redis, Horizon, Sanctum and Vite. The existing website uses Node.js/Vercel serverless functions and PostgreSQL (Neon).

## Target layout

- Existing website, CRM pages, static assets, Vercel API functions and PostgreSQL migrations remain at their current paths.
- Laravel application source is to be imported under `backend/laravel/`.
- Shared contracts and integration documentation belong under `shared/` and `docs/`.
- Do not move or rename existing website/API files during the initial import.

## Deployment boundary

A single Git repository does not require a single runtime. Vercel continues to serve the existing website and its compact API layer. The Laravel application requires a PHP 8.4-compatible runtime and its own database/cache/queue services unless and until it is deliberately refactored. Do not point Vercel at the Laravel root or deploy Laravel as Vercel functions without a separate compatibility review.

The Vercel Hobby deployment limit of 12 serverless functions remains a hard constraint. Prefer consolidating related endpoints into existing function routers rather than adding one function per module.

## Import safety

The Laravel source has been imported under `backend/laravel/` (291 of 297 source files; six exclusions are documented in the Laravel README). The import is source-complete for the reviewed file set, but is not yet a verified deployable application.

The Laravel source import must:
- preserve source paths below `backend/laravel/`;
- exclude local Mailpit database files and runtime data;
- never copy a real `.env`, credentials, private keys, tokens, database dumps or generated dependencies;
- retain the safe `.env.example` only after checking that all values are placeholders;
- retain composer and npm lockfiles for reproducible installation;
- avoid overwriting the root website's `package.json`, `vercel.json`, API routes or migrations.

## Database and application integration

PostgreSQL (Neon) remains the primary database for the current PFRE website/CRM. The local Docker stack and default local `.env.example` use MySQL, while the existing PFRE website uses Neon PostgreSQL. Laravel now has an explicit PostgreSQL search-path/SSL configuration option. For a future Neon connection, use a dedicated `pfre_omni` schema rather than `public` so Laravel's `projects`, `properties`, `users`, and framework tables cannot collide with existing website/CRM tables. Create that schema only after approval, and test all migrations on a disposable Neon branch first.

## Validation required before merging to main

1. Confirm all Laravel source files are imported and compare the imported manifest with the source tree.
2. Run Composer validation/install, PHP syntax, twenty-one SQLite tests, Vite build, full PostgreSQL 16 migrations, twice-applied unit SQL migration and route checks in CI (all currently green); expand business-module tests.
3. Run the existing website build and smoke tests.
4. Confirm Vercel still detects no more than 12 serverless functions; the current root API already uses all 12 slots.
5. Verify login, route registration and current supported routes in CI; implement and test remaining RBAC, CRM, contacts, projects, properties, finance and HRMS workflows.
6. Verify Neon reads/writes and GitHub backup behavior.
7. Review secrets, migrations, deployment variables and rollback procedure.
8. Merge only after the checks pass; keep the source repository untouched as a recovery point until then.

## Unit configuration requirements

The consolidated inventory model must support exact configuration rows (for example, 1BHK / 465 sq. ft., 1BHK / 400 sq. ft., 1BHK / 305 sq. ft.), not only area ranges. Building, wing, floor, flat/unit number, area type/unit, price, availability (Available, Booked, Sold, On Hold), verification status (Verified, Unverified), source and audit timestamps must be represented without overwriting existing project/property records.
