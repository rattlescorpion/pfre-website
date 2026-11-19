# PFRE Laravel backend

This directory contains the Laravel source imported from `rattlescorpion/pfre-omni` as part of the PFRE monorepo consolidation.

## Current status

The consolidation branch currently contains **232 files under `backend/laravel/`**, including Laravel bootstrap/runtime files, Composer manifests and lockfile, application classes, controllers, middleware, services, configuration, database migrations and seeders, Blade views, frontend resources, tests, and source documentation.

The original source repository contains 297 tracked files. Not every tracked file is intended for transfer: local Mailpit database files, actual environment files, generated/cache/runtime artifacts and vendor-generated locale data are excluded from the application import. A small number of remaining developer guidance/configuration files still need review.

This is **not yet a verified deployable Laravel application**. No successful Composer install, frontend build, Laravel test run, or integrated end-to-end test has been completed in this branch.

## Critical credential handling

- Never commit a real `.env` file, API tokens, passwords, private keys, database dumps, or production secrets.
- Initial admin seeding now requires `PFRE_INITIAL_ADMIN_EMAIL` and `PFRE_INITIAL_ADMIN_PASSWORD`; the password must be at least 14 characters. No shared default admin password is embedded.
- The general user seeder now creates baseline roles only; it does not create a proprietor account or sample agent with hardcoded credentials.

## Runtime and deployment boundaries

- The existing Vercel website remains at the repository root.
- Keep Laravel isolated under `backend/laravel/`; do not replace the root website's `package.json`, Vercel API functions, or deployment configuration.
- Do not run imported Laravel migrations against the production Neon database.
- Do not deploy this Laravel application through the existing Vercel static/serverless deployment until a compatible PHP hosting and routing strategy is selected and tested.
- Local Docker configuration is for development only; inspect and replace all local defaults before using it outside a disposable development environment.

## Source

Original source: https://github.com/rattlescorpion/pfre-omni/tree/main

See [the consolidation plan](../../docs/REPOSITORY_CONSOLIDATION.md) for the intended monorepo layout, deployment boundaries, and validation gates.
