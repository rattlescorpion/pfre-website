# PFRE security implementation status — 2026-12-02

Branch: `consolidate-pfre-omni`

## Password enrollment added (not deployed)

Added a signed-in account-security flow for the canonical `public.app_users` account:
- A user must already have a valid PFRE signed session and an active tenant membership to request enrollment.
- Enrollment is offered only while `app_users.password_hash` is empty.
- A random one-time token is generated; only its SHA-256 hash is stored.
- The token expires after 30 minutes, is single-use, and is invalidated when enrollment succeeds or a newer token is requested.
- The password must be at least 12 characters and is stored using Laravel's configured password hasher.
- Email delivery is refused when the mailer is `log` or `array`, the sender is the example.com placeholder, or APP_URL is not HTTPS.
- Token page responses use no-store, no-referrer, and noindex headers.
- Existing environment-based login remains unchanged. Setting a password does not yet cut over authentication.

Files added/updated:
- `backend/laravel/app/Http/Controllers/Auth/PasswordEnrollmentController.php`
- `backend/laravel/database/migrations/2026_12_02_000001_create_app_user_password_setup_tokens_table.php`
- `backend/laravel/resources/views/auth/password-enrollment*.blade.php`
- `backend/laravel/routes/web.php`
- `backend/laravel/resources/views/layouts/partials/sidebar.blade.php`
- `backend/laravel/resources/views/auth/login.blade.php`

The enrollment token table migration has not been run. The flow has not been runtime-tested and requires valid HTTPS APP_URL, working mail transport, and an existing valid signed-in PFRE session.

## Public property feed hardened (code only; not deployed)

- `api/properties.js` no longer runs ALTER TABLE statements during public GET requests.
- Database properties are included only when the versioned publication column exists and the row status is `published`.
- If the publication migration is absent, database rows fail closed (none are exposed). The existing curated JSON catalogue remains the public catalogue.
- `api/add-property.js` requires a valid canonical tenant context and `sales.create`, writes `organization_id`, rejects cross-tenant ID conflicts, no longer runs request-time DDL, and does not write drafts into `data/properties.json`.
- `api/manage-property.js` now requires canonical tenant context and action-specific sales permissions; list/update/delete/restore queries are scoped to the authenticated organization. Request-time DDL and public JSON synchronization were removed.

Important remaining work:
- The legacy property endpoints now use the shared canonical tenant resolver and organization-scoped SQL. They still require live Preview tests with authenticated accounts in two separate organizations before they can be considered fully validated.
- The property publication migration and rollback remain drafts and have not been applied to Preview or Production.
- `api/manage-property.js` now includes explicit publish/unpublish actions. Both require `sales.manage`, lock the tenant-owned property row, update publication metadata, and write an append-only `property_publication_events` record in the same transaction. These actions remain unusable until the draft publication migration is applied.
- The property create path writes the authenticated organization_id and rejects an ID conflict owned by another organization. The Preview schema already contains this column; no schema migration was applied in this run.
- `api/add-property.js` and `api/manage-property.js` no longer perform request-time DDL. Property management no longer writes changes directly into the public JSON catalogue; only the explicit publication path is intended to expose database listings.
- The four existing JSON listings are retained as the currently curated public catalogue; their publication approval has not been re-audited in this change.

## Verification performed

Source-level checks confirmed:
- Password enrollment controller import exists in web routes.
- Token hashing and Laravel password hashing are present.
- Insecure mailer modes and non-HTTPS APP_URL are blocked.
- Public GET has no runtime property ALTER TABLE and requires published status for database rows.
- New property creation no longer calls the public JSON backup writer.

Vercel Preview deployment `dpl_HY21sCHtdxxhYNrfLLTfo7eWLPe2` completed READY for commit `13473bd295a62eff921ae67e671ae71b3cfd7a6a`. Further tenant-scoping and publish/unpublish code was committed after that deployment, so it must be validated in the subsequent Preview build. The live protected API was not end-to-end exercised with an authenticated user.

No PHP/Node automated test suite, database migration, Production write, or authentication cutover was executed in this run.
