# Preview authentication readiness — 2026-12-16

## Confirmed target

The user confirmed that Omni 360° preview testing must use Neon project `pfre-preview`, branch `pfre-unified-preview-2026-11-19`.

- Project ID: `nameless-morning-40071811`
- Branch ID: `br-jolly-morning-bev7eorj`
- Branch state at inspection: `ready`
- All checks in this report used read-only schema/catalog queries. No row-level personal data was selected.

## Schema verification

The selected branch currently has:

- `public.app_users.password_hash`
- `public.app_user_password_setup_tokens`
- `public.organization_memberships.invited_by_user_id`
- Organization-scoped role and membership-role foreign keys

It does **not** currently have:

- `public.app_user_sessions`

Authorization catalogue checks found:

- `users.manage` is defined.
- `users.create` is not defined.
- An `admin` role is not defined.
- The existing `owner` role has `users.manage`.

These checks do not inspect or disclose user names, email addresses, password hashes, invitation tokens, or other account-level data.

## Implementation implications

1. Keep public registration unavailable. Account creation must be an authenticated administrator action.
2. The current permission catalogue does not yet distinguish user creation from other user-management actions. Before enabling provisioning, define the permission contract (for example, `users.create` and `users.manage`) and ensure the endpoint checks the exact required permission.
3. There is no tenant-scoped `admin` role on this branch. Do not grant a role based on client input. Define administrator role creation/assignment and the assignable-role policy as a reviewed migration/seed step.
4. Server-side session persistence is not yet available on this branch. The existing signed-cookie-only flow cannot provide individual server-side session revocation. Add and test `app_user_sessions` before enabling DB-backed sessions.
5. The existing password setup token table is present. Its constraints and transactional one-time consumption still require implementation-level verification.
6. Preserve the existing owner account and membership. No bootstrap, password reset, role mutation, or duplicate account creation is authorized by this readiness check.

## Safety and release gates

- No SQL writes or migrations were run on this shared preview branch.
- No production database, credentials, Vercel environment variables, feature flags, or deployments were changed.
- Do not enable `PFRE_SAAS_TENANT_AUTH_ENABLED` until database-backed login/session behavior and all tenant-owned API routes have passed cross-organization integration tests.
- Do not merge or deploy the authentication change until the owner bootstrap, permission model, administrator role, session persistence, invitation delivery, and tenant route isolation are reviewed and tested.

## Next implementation sequence

1. Add the explicit user-provisioning permission and administrator-role policy to the reviewed schema proposal.
2. Implement transactional account creation, membership assignment, invitation token issuance and single-use password setup.
3. Implement DB-backed login and opaque server-side sessions with revocation.
4. Add tests for permission denial, tenant boundary enforcement, invitation expiry/replay, suspension, membership removal and session revocation.
5. Audit and fix every tenant-owned API endpoint, including parent-child project routes.
6. Validate the complete flow on a disposable branch derived from the confirmed preview branch, then request review before any shared-branch migration or deployment.
