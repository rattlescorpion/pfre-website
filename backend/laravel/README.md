# PFRE Laravel backend

This directory contains the Laravel source imported from `rattlescorpion/pfre-omni` as part of the PFRE monorepo consolidation.

## Current status

The consolidation branch currently contains **262 files under `backend/laravel/`**. These include Laravel bootstrap/runtime files, Composer manifests and lockfile, application classes, controllers, middleware, services, configuration, database migrations and seeders, Blade views, frontend resources, tests, local development configuration and source documentation.

The original source repository contains 297 tracked files. The remaining tracked items are being classified. Local Mailpit database files, the original environment template, zero-byte favicon, and generated package locale files are not copied as-is. A safe replacement `.env.example` is included; framework runtime folders are represented by ignore markers where applicable.

This is **not yet a verified deployable Laravel application**. Composer installation, PHP dependency validation, frontend asset compilation, automated test execution, and end-to-end integration tests have not yet been completed.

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

See [the consolidation plan](../../docs/REPOSITORY_CONSOLIDATION.md) for the intended monorepo layout, deployment boundaries, and validation gates.
