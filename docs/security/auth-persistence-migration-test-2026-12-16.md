# Authentication persistence migration test — 2026-12-16

## Result

**PASS on a disposable Neon branch; discarded after testing.**

Test source: `pfre-preview` project (`nameless-morning-40071811`), default branch `production`. Neon created a temporary child branch for the prepared migration. The temporary branch ID was `br-silent-mode-beodw8wb`.

## Checks performed

1. Applied the seven DDL statements from `2026-12-16-add-auth-session-persistence.sql` to the temporary branch.
2. Re-ran all seven statements. All completed successfully, confirming the current `IF NOT EXISTS` statements are repeatable against the resulting schema.
3. Inspected PostgreSQL catalog metadata:
   - password setup tokens table has a primary key, unique token-hash constraint, and cascading user foreign key;
   - sessions table has a primary key, unique session-token-hash constraint, and cascading composite foreign key;
   - session composite FK is exactly `(organization_id, membership_id, user_id)` → `organization_memberships(organization_id, id, user_id)`;
   - expected supporting indexes exist, including the partial active-session expiry index.
4. Ran a negative FK test using random nonexistent identifiers. PostgreSQL rejected the orphan session as expected.
5. Called Neon migration completion with `apply_changes=false`; Neon confirmed the temporary branch was deleted and no migration was applied to the parent.

## Deployment database mapping

Vercel metadata identifies the linked project as `pfre-website`. Environment-variable metadata (queried with decryption disabled) shows `POSTGRES_URL` configured for production and preview targets. No secret values were requested or read.

This does **not** establish which Neon project/branch the deployed preview `POSTGRES_URL` points to. That mapping remains a release prerequisite. The `pfre-preview/production` branch was used only as the parent snapshot for the disposable schema test, not as proof of the live deployment's connection target.

## Safety

- Parent Neon branch `production` was not modified.
- Temporary test branch was deleted successfully.
- No account, password, token, invitation, production schema, deployment environment variable, or feature flag was changed.
- No production migration was run.
