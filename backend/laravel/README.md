# PFRE Laravel backend

This directory contains the Laravel source imported from `rattlescorpion/pfre-omni` as part of the PFRE monorepo consolidation.

## Current status

The consolidation branch currently contains **325 files under `backend/laravel/`**, including 291 of the 297 tracked files from the original source repository plus 34 consolidation-specific files and documentation. These include Laravel bootstrap/runtime files, Composer manifests and lockfile, application classes, controllers, middleware, services, configuration, database migrations and seeders, Blade views, frontend resources, tests, local development configuration and source documentation.

The original source repository contains 297 tracked files. Exactly six source items are intentionally excluded: three local Mailpit database/runtime files, `REPOSITORY_AUDIT_REPORT.md` (historical and not a current validation report), `config/# Code Citations.md` (third-party snippets with unclear licensing), and `public/favicon.ico` (binary asset not transferred by the text-based import path). All 36 tracked World package locale files have now been imported. A safe `.env.example` is included; real secrets and local runtime data are not.

This is **not yet a verified deployable Laravel application**. GitHub Actions passed on commit `a542b97effd535494b76b771039585689d667e09`: Composer validation/installation, PHP syntax checks, twelve SQLite feature/unit tests, Vite production build, all Laravel migrations on isolated PostgreSQL 16, route-list validation, and the exact unit-configuration SQL migration applied twice to a disposable PostgreSQL test table. This is not a test against PFRE's Neon database. Custom PFRE role/permission pivots and e-Registration permission enforcement are now included. Tenant isolation, broader business-module feature tests and end-to-end integration tests remain incomplete. The Vercel preview for the current branch head is rate-limited and has not completed; an earlier code-only preview completed successfully. No production deployment was performed.

The CI checks include Composer validation/installation, PHP syntax checks, fifteen SQLite tests, the Vite production build, all Laravel migrations on isolated PostgreSQL 16, the route-list check, and the exact unit-configuration SQL migration applied twice to a disposable test table. This is not a test against PFRE's Neon database. Business-module feature tests and end-to-end integration tests remain incomplete.

## Credential and seeder safeguards

- Never commit a real `.env` file, API tokens, passwords, private keys, database dumps, or production secrets.
- Initial admin seeding requires `PFRE_INITIAL_ADMIN_EMAIL` and `PFRE_INITIAL_ADMIN_PASSWORD`; the password must be at least 14 characters.
- The general user seeder creates baseline roles only. It does not create a proprietor account or sample agent with hardcoded credentials.
- The included `.env.example` is a safe local template with no default credentials.

## Runtime and deployment boundaries

- The existing Vercel website remains at the repository root.
- Keep Laravel isolated under `backend/laravel/`; do not replace the root website's `package.json`, Vercel API functions, or deployment configuration.
- Do not run imported Laravel migrations against the production Neon database.
- Do not deploy this Laravel application through the existing Vercel static/serverless deployment until a compatible PHP hosting and routing strategy is selected and tested.
- Local Docker configuration is for development only. Replace all local defaults before using it outside a disposable development environment.

## Source

Original source: https://github.com/rattlescorpion/pfre-omni/tree/main

See [the consolidation plan](../../docs/REPOSITORY_CONSOLIDATION.md) for the intended monorepo layout and [the Laravel validation report](../../docs/LARAVEL_VALIDATION.md) for CI results and outstanding integration blockers.
