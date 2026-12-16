# Database-backed authentication rollout — 2026-12-16

## Verified schema facts

Read-only inspection of Neon project `pfre-preview`:

- Default branch `production` has `app_users`, `organizations`, and `organization_memberships`.
- `app_users` includes `id`, `email`, nullable `password_hash`, `full_name`, `status` (pending/active/suspended/closed), `email_verified_at`, and `last_login_at`.
- A case/whitespace-normalized unique index exists on `lower(btrim(email))`.
- `organization_memberships` is unique by `(organization_id,user_id)`; status values are invited/active/suspended/removed; `invited_by_user_id` references `app_users`.
- `organizations` carries status and tenant identity.
- The single active user in the populated branch was previously checked using aggregate-only queries; its `password_hash` is NULL. No account row content or credentials were read.

The separate `pfre-unified-preview-2026-11-19` branch also has `app_user_password_setup_tokens` with a 64-character token hash, unique hash index, user FK, expiry, and creation timestamp. The table is absent from the default `production` branch. It is therefore not safe to assume password-setup-token persistence exists in the populated branch.

## Current application behavior

- `lib/auth-login.js` checks `ADMIN_EMAIL` and `ADMIN_PASSWORD` environment variables, then signs a 12-hour cookie with role `owner`.
- `lib/auth/session-verifier.js` verifies HMAC, email, role, and expiry; it does not consult a server-side session registry.
- `lib/auth/tenant-context.js` resolves active `app_users`, membership, organization, role keys, and permissions.
- `api/auth/[action].js` has login/logout/session only. There is no public registration or administrator provisioning action.

## New reusable primitives added in this branch

`lib/auth/credentials.js` provides:
- Versioned scrypt password hashes using Node's built-in crypto API, random per-password salt, fixed bounded work factors, and timing-safe verification.
- Cryptographically random 32-byte password setup tokens.
- SHA-256 hex digests for token lookup; callers must persist only the digest, never the raw token.

These are isolated helpers, not yet connected to login, token persistence, invitation delivery, or password setup routes. The tests cover encoding, unique salts/tokens, valid/invalid passwords, and malformed hashes/tokens.

## Mandatory owner-preservation design

Do not replace the existing owner login or create another owner automatically.

1. Resolve the existing owner by its existing database identity and active membership; do not infer identity from a browser request.
2. Provide a separately authorized, out-of-band owner bootstrap operation, protected by an operator-controlled one-time challenge and audit record.
3. Generate a single-use setup token; persist only its SHA-256 digest with an expiry. Send the raw token only through a verified owner-controlled channel.
4. The owner chooses a password. In one transaction, lock the token row, verify digest and expiry, set `app_users.password_hash`, transition the account to active only if the intended account lifecycle permits it, consume the token, and invalidate any sibling setup tokens.
5. Remove the bootstrap path after successful first use. Never expose a general endpoint that lets an unauthenticated caller select an existing account to reset.
6. Preserve the existing organization membership and role assignments.

## Administrator-created accounts only

- Provisioning must require a currently authenticated tenant administrator with a specific permission such as `users.create` (and a separate role-assignment permission where appropriate).
- Organization ID is taken exclusively from the authenticated tenant context.
- Role IDs/keys are validated against that same organization; reject owner/super-admin assignment through ordinary invites.
- Create pending user + invited membership + token atomically. For an email already registered, do not silently attach it to another tenant; use an explicit, audited membership-invitation flow.
- No public registration endpoint or public account enumeration.
- Invitation tokens are random, single-use, expiring, digest-only, rate-limited, and consumed atomically.
- Suspending a user or membership blocks login and revokes existing sessions.

## Session model required before rollout

The current signed cookie is self-contained and cannot be revoked server-side. Introduce a random session ID and server-side session record (or an equivalent account/session version check) and validate it on every authenticated request. Logout, user suspension, membership removal, and role changes must invalidate affected sessions. Use a cookie with HttpOnly, Secure, SameSite, Path, and bounded Max-Age attributes.

## Deployment and migration gates

1. Confirm which Neon project/branch the deployed Vercel production environment actually uses without retrieving secret values.
2. Add a reviewed, idempotent migration to the repository's established migration mechanism (which still needs to be identified). Do not apply it to the live branch as part of this PR.
3. Test the migration and account lifecycle on a disposable Neon branch, including rollback/recovery and token replay.
4. Verify the existing owner identity and membership remain unchanged after migration.
5. Remediate every tenant-owned API route and add cross-tenant integration tests.
6. Only after successful staging verification, separately approve production migration, environment/feature-flag changes, and deployment.

## Explicit non-actions

No Neon rows were changed. No migration was applied. No raw token was generated for a real user. No invitation was sent. No password or environment secret was read or changed. No feature flag was enabled, and no production deployment or merge was performed.
