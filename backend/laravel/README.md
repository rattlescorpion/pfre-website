# PFRE Laravel backend

This directory contains the Laravel application imported from `rattlescorpion/pfre-omni` into the canonical PFRE website repository.

## Current status

The consolidation branch contains **325 files under `backend/laravel/`**, including 291 of the 297 tracked source-repository files plus 34 consolidation-specific files and documentation.

Six source files are intentionally excluded: three local Mailpit database/runtime files, the historical `REPOSITORY_AUDIT_REPORT.md`, the third-party `config/# Code Citations.md` file with unclear licensing, and the binary `public/favicon.ico` that was not transferred by the text-based import path. All 36 tracked World package locale files are imported. Real environment files, credentials, private keys, database dumps and generated runtime files are excluded.

## Latest validation

GitHub Actions passed on commit `58d649f0c5ce6715a52d919798af4fc58621f197` (19 November 2026). Both jobs passed:

- Composer manifest validation and dependency installation.
- PHP syntax validation.
- 21 SQLite feature/unit tests.
- npm dependency installation and Vite production build.
- All Laravel migrations on an isolated PostgreSQL 16 schema.
- Registered Laravel route validation.
- The exact unit-configuration SQL migration applied twice to a disposable PostgreSQL test table.

These checks do **not** connect to PFRE's Neon database or prove tenant isolation, production hosting, all module workflows, or production security.

## Implemented consolidation safeguards

- Minimal session login/logout, login throttling, failed-login tracking, account lock/status checks and session regeneration.
- Fail-closed handling for accounts with 2FA enabled; no bypass of the unfinished second-factor challenge.
- A first PFRE RBAC slice using `roles`, `permissions`, `user_roles`, `user_permissions` and `role_permissions`.
- E-registration view/create/update/verify permissions, plus a separate approval permission for filing-status changes.
- New registrations are always created with `Pending` filing status; approval is not accepted from a create payload.
- PAN and Aadhaar are encrypted before persistence and raw identifiers are omitted from API resources.
- E-registration list results are paginated (25 by default, maximum 100); internal document paths are not accepted from API input or exposed in API resources.
- Unimplemented module routes are not registered as if they were working.

## Remaining production blockers

- Tenant isolation and ownership scoping are not implemented across modules. The existing Node website already has an organization-membership tenant context, but Laravel does not yet share that identity/membership model.
- E-registration needs an approved private document-upload/storage flow, ownership checks and Neon integration testing.
- Password reset, account provisioning UI, email verification and complete 2FA challenge/recovery remain future work.
- CRM, contacts, projects, property units, finance, GST, documents and HRMS need complete controllers, policies, workflows and tests.
- PHP 8.4 hosting, routing, persistent storage, queue workers and scheduler have not been selected.

## Deployment boundary

- The existing website and Node/Vercel APIs remain at the repository root.
- Laravel remains under `backend/laravel/` and requires a separate PHP-compatible runtime.
- The root deployment already has 12 API function files, exactly the Vercel Hobby-plan limit. Do not add a thirteenth function.
- Do not run imported migrations against production Neon or deploy production from this draft PR.
- The current Vercel preview is rate-limited. GitHub Actions passing does not mean Vercel deployed this branch.

## Credentials and seeding

- Never commit real `.env` files, API tokens, passwords, private keys, database dumps or production secrets.
- Initial admin seeding requires `PFRE_INITIAL_ADMIN_EMAIL` and `PFRE_INITIAL_ADMIN_PASSWORD`; the password must be at least 14 characters.
- The general database seeder creates baseline settings, roles and permissions only. It does not create a user with a hardcoded password.
- The included `.env.example` is a safe local template with placeholders only.

Original source: https://github.com/rattlescorpion/pfre-omni/tree/main

See [the consolidation plan](../../docs/REPOSITORY_CONSOLIDATION.md), [the validation report](../../docs/LARAVEL_VALIDATION.md), [the integration readiness checklist](../../docs/LARAVEL_INTEGRATION_READINESS.md), and [the tenant architecture gap](../../docs/TENANT_ARCHITECTURE_GAP.md).
