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
- `api/add-property.js` no longer writes newly created records into `data/properties.json`; that file is public and must not be used as a draft backup store.

Important remaining work:
- The legacy add-property and manage-property handlers still need canonical membership/permission validation and tenant-scoped SQL. Do not enable/deploy the create/manage flow as a SaaS-safe workflow until that is completed.
- The property publication migration and rollback remain drafts and have not been applied to Preview or Production.
- A dedicated publish/unpublish action and publication audit integration are not yet implemented.
- The new property create path must write the authenticated organization_id; review its existing SQL before re-enabling creation against the tenant-scoped properties schema.
- The four existing JSON listings are retained as the currently curated public catalogue; their publication approval has not been re-audited in this change.

## Verification performed

Source-level checks confirmed:
- Password enrollment controller import exists in web routes.
- Token hashing and Laravel password hashing are present.
- Insecure mailer modes and non-HTTPS APP_URL are blocked.
- Public GET has no runtime property ALTER TABLE and requires published status for database rows.
- New property creation no longer calls the public JSON backup writer.

No PHP/Node test suite, migration, deployment, Production write, or login cutover was executed in this run.
