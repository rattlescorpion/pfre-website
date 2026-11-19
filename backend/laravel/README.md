# PFRE Laravel backend

This directory contains a **partial, in-progress source import** from `rattlescorpion/pfre-omni`.

## Current status

The initial import includes Laravel bootstrap files, Composer manifests, route files, selected application configuration, the HTTP kernel, core provider/user/controller classes, the property model, and the first three database migrations.

This is **not yet a complete or deployable Laravel application**. The source repository contains 297 tracked files; 21 source files have been imported so far. The remaining application classes, models, migrations, views, tests, resources, and supporting files still need to be reviewed and transferred.

## Safety boundaries

- The Vercel website remains at the repository root.
- Keep Laravel isolated under `backend/laravel/`; do not replace the root website's `package.json`, Vercel API functions, or build configuration.
- Do not copy real `.env` files, credentials, private keys, runtime data, local database files, generated dependencies, or cache contents.
- Do not run imported Laravel migrations against the production Neon database.
- Do not deploy this Laravel application through Vercel's existing static/serverless deployment until a compatible PHP hosting plan and routing strategy are deliberately configured.

## Source

Original source: https://github.com/rattlescorpion/pfre-omni/tree/main

See [the consolidation plan](../../docs/REPOSITORY_CONSOLIDATION.md) for the intended monorepo layout, deployment boundaries, and validation gates.
