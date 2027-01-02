# PFRE identity cutover and property publication rollout

Date: 2026-12-02
Branch: `consolidate-pfre-omni`

## Identity cutover — verified blocker

The canonical identity tables are present in Preview and have one active application user, one active organization membership, and one membership-role link. A count-only check confirmed that the existing application user has no non-empty `app_users.password_hash`.

The current Laravel login still validates `ADMIN_EMAIL` and `ADMIN_PASSWORD` from environment configuration. The tenant middleware subsequently resolves the user and authorization from `app_users`, memberships, roles, and permissions. Therefore the tenant resolver is canonical, but credential authentication is not.

Do not cut over login until the owner has completed a secure password enrollment/reset for the existing app user. Do not copy the environment password into the database, expose a hash, or generate a password on the owner's behalf.

The legacy `App\\Models\\User` model must not simply be remapped to `app_users`: it has bigint-oriented CRM/HRMS relationships and soft-delete/password assumptions. The current Sanctum `personal_access_tokens` migration uses `morphs('tokenable')`, which creates a numeric morph key by default, while `app_users.id` is UUID. A separate UUID-compatible canonical model/provider and a reviewed Sanctum token migration are required before changing the provider used by `auth:sanctum`. Keep the legacy model/provider intact until that migration and dependent relationship audit are complete.

The signed PFRE cookie is also consumed by existing JavaScript API routes. Any payload change must be coordinated across Laravel middleware and all cookie-verifying API handlers. The role must always be re-derived from active database membership/role records, not trusted as an authorization decision from the cookie.

## Property publication migration draft

Draft files:
- `db/migrations/drafts/20261202_property_publication_controls.sql`
- `db/migrations/drafts/20261202_property_publication_controls.down.sql`

The additive migration introduces:
- `publication_status` with allowed values `draft`, `published`, `unpublished`; existing rows receive `draft`.
- publication timestamps and the UUID of the publishing application user.
- an organization-scoped publication event history.
- a partial index for published, non-deleted listings.

The migration is a draft only. It has not been applied to Preview or Production.

## Required rollout before enabling publication

1. Confirm a recoverable Preview backup and reconcile the database property rows against the JSON catalogue.
2. Apply the migration to a temporary/Preview branch and verify all legacy database rows are `draft`.
3. Add a tenant-aware publisher authorization check using the active `app_users` membership and a dedicated publication permission.
4. Add explicit publish/unpublish actions to the existing property management route; do not add a new Vercel function entrypoint.
5. Keep newly created database listings out of the public `data/properties.json` catalogue until explicitly published. That file is currently read as a public listing source, so backing up a draft there would defeat the draft status.
6. Change the public GET feed to include only explicitly published database rows and preserve only the already-approved JSON catalogue records. Remove request-time DDL only after all target environments have the required versioned schema.
7. Test draft invisibility, authorized publish, unauthorized publish denial, unpublish removal, tenant isolation, and legacy JSON catalogue behavior.
8. Deploy Preview and complete end-to-end verification before any Production migration or deployment.

No data, credentials, Preview schema, or Production schema were changed as part of this draft.
