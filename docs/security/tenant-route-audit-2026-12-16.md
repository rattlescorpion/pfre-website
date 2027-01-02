# Tenant authentication and API isolation audit — 2026-12-16

## Scope and status

Static review of the `main` branch of `rattlescorpion/pfre-website`. This is an audit artifact only. No production data, credentials, environment variables, database schema, or deployment settings were changed.

The application currently has no test harness for its Node serverless API routes. The only discovered JavaScript test is `tests/maharera-disclosure.test.js`; the Laravel feature test is in `backend/laravel/tests/Feature/AuthenticationTest.php` and does not exercise the deployed Node handlers.

## Authentication baseline

- `api/auth/[action].js` dispatches login, logout, and session only. It does not expose registration or administrator provisioning.
- `lib/auth-login.js` checks `ADMIN_EMAIL` and `ADMIN_PASSWORD`, then issues a signed cookie with a fixed `owner` role. The response grants `super_admin` and wildcard permissions.
- `lib/auth-session.js` returns a legacy wildcard owner/admin profile in production unless `PFRE_SAAS_TENANT_AUTH_ENABLED=true`.
- `lib/auth/session-verifier.js` verifies an HMAC cookie and expiry. The inspected flow has no server-side session registry or revocation check.
- `lib/auth/tenant-context.js` already resolves the active app user, active organization membership, organization, role keys, and permissions. Retain this model; do not treat the cookie role as authorization.
- The populated Neon branch review found one active app user and membership, with no password hash set (aggregate-only check). Do not reset or duplicate that owner identity. The password-setup-token table is preview-only at the time of review.

## API route isolation matrix

| Route | Current authentication / behavior observed | Required remediation before tenant mode |
|---|---|---|
| `api/contacts.js` | Uses `getTenantContext`, granular `contacts.*` permissions, and organization predicates for list/create/update/delete. | Add automated authorization and cross-tenant regression tests; verify all optional joins and related identifiers stay within the organization. |
| `api/team-directory.js` | Uses `getTenantContext`, employee permissions, and organization predicates for list/create/update/deactivate. | Test every method, assignment, notification, and role-related field; prevent privilege escalation through client-supplied role fields. |
| `api/projects.js` | Uses a local signed-cookie role verifier; list and mutations use project identifiers without a resolved organization context. | Replace local verifier with tenant context + permissions; add organization ownership to every query and write; do not infer tenant from request body. |
| `api/post-project.js` | Uses a local legacy admin-cookie verifier; public GET; writes and deletes use global project storage / project IDs. | Separate public published listing from tenant-owned management; scope writes/deletes by organization; verify public output contains only approved published fields. |
| `api/manage-property.js` | Uses legacy admin session; list/update/soft-delete/restore queries are not organization-scoped. | Resolve tenant context, enforce property permissions, scope every read/write/restore by organization, and audit soft-delete visibility. |
| `api/add-property.js` | Writes property records without resolved tenant context or organization assignment in the reviewed insert path. | Enforce authenticated tenant permission; derive organization from context; reject client-supplied organization IDs. |
| `api/project-configurations.js` | Uses project ID and child-table queries; reviewed handler does not resolve tenant context. | Verify parent project belongs to active organization for every GET/POST/PATCH, including the write transaction. |
| `api/project-land-references.js` | Uses project ID and child-table queries; reviewed handler does not resolve tenant context. | Verify parent project belongs to active organization for every GET/POST/PATCH, including the write transaction. |
| `api/project-nearby-places.js` | Uses project ID and child-table queries; reviewed handler does not resolve tenant context. | Verify parent project belongs to active organization for every GET/POST/PATCH, including the write transaction. |
| `api/dropdown-master.js` | GET exposes active global catalogue; POST inserts global catalogue values. | Decide explicitly which values are platform-global versus organization-custom; restrict global writes to platform administrators and scope tenant-custom values. |
| `api/properties.js` | Public GET listing / filtering path; it also reads deleted IDs for inventory filtering. | Preserve intended public listings but filter publication/active status, minimize fields, and prevent unpublished/deleted tenant records from leaking. Review inventory side effects separately. |
| `api/auth/[action].js` | Only login/logout/session dispatch. | Add administrator-only invite/provision actions only after permission model and token lifecycle are implemented; never add public signup. |

## Required implementation sequence

1. Introduce a shared tenant-aware authentication boundary and remove per-route legacy role parsing from protected management endpoints.
2. Implement DB-backed password verification against `app_users` using a supported password-hash scheme. Preserve the existing owner and membership. No environment-secret reads or changes are part of this work.
3. Design the one-time owner bootstrap separately from ordinary invitations. It must be out-of-band, time-limited, audited, and incapable of creating a duplicate owner or resetting an already configured password.
4. Add administrator-only account provisioning. Derive organization from the authenticated administrator's context. Accept only explicitly assignable role keys. Never trust role, membership, or organization identifiers supplied by the browser.
5. Add password-setup tokens with cryptographically random raw tokens, hash-only persistence, expiry, single-use consumption under a transaction/row lock, and invalidation after use. Never log or persist the raw token.
6. Add server-verifiable session revocation (for example, a session ID/version checked against active account and membership state). Logout, suspension, membership removal, and role withdrawal must invalidate existing sessions.
7. Tenant-scope all management routes and verify parent-child ownership in the same transaction as writes.
8. Add a Node test runner and mocked DB/auth tests, then run cross-organization GET/POST/PUT/PATCH/DELETE tests. Include unauthenticated, member, administrator, owner, suspended, expired-token, replay, and revoked-session cases.
9. Review public listing endpoints independently; public visibility is not equivalent to unrestricted tenant management.
10. Assess PostgreSQL RLS only after the serverless connection/session-context design is specified and tested.

## Release gates

- No public self-registration route or UI.
- Existing owner identity and PFRE records are preserved.
- No client can grant itself a role, organization, or membership.
- Cross-organization reads and writes fail closed.
- Token raw values never enter database rows or logs.
- Session revocation is enforced server-side.
- All protected route tests pass against a disposable test database.
- The SaaS feature flag remains disabled until the complete route matrix is remediated and verified.

## Explicitly not performed

No schema migration was run or applied. No account was created or changed. No password, API key, or deployment environment variable was read or modified. No feature flag was enabled. No production deployment or merge was performed.
