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


## Update — Preview validation, 2026-12-02 03:42 UTC

The status above records an earlier checkpoint. The following subsequent work has now been completed:

- Neon Preview branch `br-jolly-morning-bev7eorj` received the property publication controls schema. Both pre-existing database property rows were verified as `draft`; published count is zero.
- A no-compute child branch `br-bold-waterfall-beft8jii` was created from the Preview branch before the publication schema change as the pre-migration recovery point. Neon does not permit manual snapshots on this non-root branch; the child branch is the recovery copy.
- Preview now also contains `public.app_user_password_setup_tokens`, with a UUID FK to `app_users`, unique 64-character token hash, expiry timestamp, and user/expiry index. It currently contains zero tokens.
- The Laravel migration now checks for the table before creating it, so it is safe after this Preview schema was provisioned directly. The Laravel migration ledger is not present in this database; the migration still needs to be run through the Laravel deployment's migration process to register it there.
- Fixed the missing Symfony Response import in PasswordEnrollmentController.
- Vercel Preview deployment `dpl_34snGQYCXEnUa2J1p9Dux2ZJfUDs` is READY for commit `4e3ebf25152f597f2b71c7e4043b34d06c5c8aa2`.

Still not completed:
- No password enrollment email was sent or verified. Mail transport credentials and delivery are not confirmed.
- The only Preview user still has a null password hash; no password was written.
- Laravel and Node login still authenticate against environment credentials and issue a legacy role-bearing signed cookie. Canonical `app_users.password_hash` login cutover is not complete.
- Preview currently has one organization only; cross-organization isolation tests require a second isolated tenant and authenticated test users.
- No authenticated publish/unpublish API E2E test has been run.
- No Production database migration, Production deployment, or live user/password change has occurred.


## Update — canonical login implementation, 2026-12-02 04:50 UTC

Implemented on `consolidate-pfre-omni`:

- Node `lib/auth-login.js` now verifies the bcrypt password hash stored in `public.app_users.password_hash` using `bcryptjs`. Laravel's `$2y$` bcrypt prefix is normalized to the compatible `$2b$` representation for the Node verifier.
- Node login now requires an active app user, exactly one active organization membership, an active organization, and an owner/admin/super_admin role assignment. It loads permissions from organization-scoped role assignments and enabled modules; it no longer issues wildcard permissions.
- Laravel `LoginController` now verifies the same canonical `app_users.password_hash` using Laravel's Hash facade, checks the active organization membership and DB role assignment, updates last_login_at, and issues the same signed cookie format.
- The role claim in the signed cookie is retained only as a compatibility marker for existing verifiers. Laravel middleware and Node tenant context continue to reload actual roles and permissions from PostgreSQL.
- Replaced the previous Laravel authentication feature tests with tests for valid canonical login, invalid password, no active membership, and ambiguous multiple active memberships.
- Added `bcryptjs` to the root Node dependencies.

Deployment/verification:
- Vercel Preview deployment `dpl_HVsu4UveH5fy6hTtM3xrCh23aqWp` is READY for commit `e12cc29fb4696444fb3ed6b78f2053767485803c`. This deployment includes the Node canonical login code and dependency.
- Render Laravel Preview's deployment for the canonical-login commit is still queued behind an earlier update-in-progress deployment. It has not yet been verified live.
- The Laravel PHPUnit suite has not been executed; the new tests are committed but remain unverified at runtime.
- No login was performed against the user's account. The only Preview app_user still has a null password_hash, and no password was set.
- Enrollment email delivery has not been verified; SMTP/provider configuration is still an external prerequisite.
- No Production login code, environment variables, data, or deployments were changed.

Next: wait for and verify the Render Preview deployment; run the Laravel feature tests in an isolated test database; test the enrollment email through a verified mail transport; then create an isolated second-organization fixture and exercise Node/Laravel tenant isolation. Only after those pass should the canonical login be considered ready for rollout.


## Update — Preview public-catalogue fallback and security CI, 2026-12-02 14:15 UTC

- A live request to the new Vercel Preview deployment's `/api/properties` returned HTTP 500. Vercel runtime logs identified the precise cause: the configured Preview GitHub API token returned HTTP 401. No token value was exposed or changed.
- Added a deployment-bundled, read-only `data/properties.json` fallback for GitHub API 401/403 responses. The normal GitHub API read remains the primary catalogue source; PostgreSQL remains the source for explicitly published database records. This prevents an expired/revoked GitHub token from taking the public catalogue offline.
- Added tests for the bundled catalogue loader and its limit/deleted-record handling.
- Added tests for the five-successful-reveals-per-ten-minute rate-limit policy.
- Updated CI path filters to run when API, library, migration-draft, test, or Vercel rewrite changes are pushed. The workflow now includes both new test files.
- The Preview database was checked read-only: two non-deleted database properties remain drafts; published database properties: zero. The public database query returned zero rows as expected. The existing four curated JSON listings remain the bundled fallback.
- This code change does not alter database records, apply migrations, or enable Production publication.

The fallback change is committed on `consolidate-pfre-omni` and awaits the next Vercel Preview deployment and GitHub Actions test run. The Vercel Preview request must be repeated after deployment to confirm the 401 no longer causes HTTP 500.
