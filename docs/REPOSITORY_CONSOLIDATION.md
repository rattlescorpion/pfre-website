# PFRE single-repository consolidation

## Target repository

`rattlescorpion/pfre-website` is the canonical repository. Vercel remains connected to it so the public website and existing production deployment are not displaced.

## Source repository and import

The Laravel application source is `rattlescorpion/pfre-omni` (source branch: `main`). The source tree contained 297 tracked files. 291 source files have been transferred into `backend/laravel/`; six exclusions are documented in the Laravel README. The current Laravel directory contains 325 files including monorepo-specific additions.

## Target layout

- Existing website, CRM pages, static assets, Vercel API functions and PostgreSQL migrations remain at their current paths.
- Laravel application source lives under `backend/laravel/`.
- Shared contracts and integration documentation belong under `shared/` and `docs/`.
- Existing website/API files are not moved or renamed as part of the initial import.

## Deployment boundary

A single Git repository does not require a single runtime. Vercel continues to serve the existing website and its compact API layer. Laravel requires a PHP 8.4-compatible runtime and its own database/cache/queue services unless and until it is deliberately refactored. Do not point Vercel at the Laravel root or deploy Laravel as Vercel functions without a separate compatibility review.

The Vercel Hobby deployment limit of 12 serverless functions remains a hard constraint. The root currently has 12 API function files. Prefer consolidating related endpoints into existing function routers rather than adding a function per module.

## Import safety

The import:
- preserves source paths below `backend/laravel/`;
- excludes local Mailpit database/runtime files and local runtime data;
- excludes real `.env` files, credentials, private keys, tokens, database dumps and generated dependencies;
- retains a safe placeholder-only `.env.example`;
- retains Composer and npm lockfiles for reproducible installation;
- does not overwrite the root website's `package.json`, `vercel.json`, API routes or migrations.

The source import is complete for the reviewed file set, but it is not a production-ready Laravel deployment.

## Database and application integration

PostgreSQL (Neon) remains the primary database for the current PFRE website/CRM. The imported Laravel Docker stack is a local MySQL/Redis development environment. Laravel has PostgreSQL connection configuration with a dedicated `pfre_omni` schema and SSL mode. Do not point Laravel migrations at the website's existing `public` schema. Create `pfre_omni` only on an approved disposable Neon branch/database and validate all migrations and seeders there. No production schema or migration has been changed.

## Latest validation

GitHub Actions passed on commit `58d649f0c5ce6715a52d919798af4fc58621f197`: Composer validation/install, PHP syntax checks, 21 SQLite feature/unit tests, Vite build, full Laravel migrations on isolated PostgreSQL 16, route listing and the exact unit-configuration SQL migration applied twice to a disposable test table.

The latest e-Registration slice has explicit view/create/update/verify/approve permissions, encrypts PAN/Aadhaar, defaults new filings to Pending, paginates results, and avoids exposing internal file paths. The existing root website already has an organization-membership tenant context; Laravel does not yet share it or scope its business tables by organization. Tenant isolation, ownership checks, secure file upload/storage and other module workflows remain unfinished. See [the tenant architecture gap](TENANT_ARCHITECTURE_GAP.md).

The current Vercel preview is rate-limited. GitHub Actions passing does not mean Vercel deployed the branch. No production deployment or Neon migration has been performed.

## Unit configuration requirements

The consolidated inventory model supports exact configuration rows (for example, 1BHK / 465 sq. ft., 1BHK / 400 sq. ft., 1BHK / 305 sq. ft.), not only area ranges. Building, wing, floor, flat/unit number, area type/unit, price, availability (Available, Booked, Sold, On Hold), verification status (Verified, Unverified), source and audit timestamps must be represented without overwriting existing project/property records.

## Merge gate

Keep PR #4 in draft until:
1. Neon compatibility is tested on a disposable branch.
2. Tenant isolation and ownership checks are implemented and tested.
3. Private document storage and authorization are implemented.
4. Remaining CRM, contacts, property, finance, GST, documents and HRMS workflows are implemented and tested.
5. PHP hosting, routing, queues, scheduler, backup and restore plans are approved.
6. Root Vercel remains within the 12-function Hobby limit.

Do not merge or deploy production as part of the consolidation task.
