# Authentication migration execution inventory — 2026-12-16

## Repository findings

The `pfre-website` repository currently contains SQL files under `database/migrations/`, but no migration runner, migration ledger, or automated deployment hook was found in the inspected repository tree.

The existing migration `2026-11-17-tenant-team-integrity.sql` is a standalone SQL script with an instruction to test on an isolated Neon branch before applying. It does not establish an automated migration convention or prove that the script was applied to any particular database.

The authentication persistence proposal `2026-12-16-add-auth-session-persistence.sql` is therefore a **manual, unapplied proposal**, not a migration registered with a runner.

## Required before implementation

1. Identify the actual deployment database project and branch using non-secret deployment metadata. Do not retrieve or print connection-string values.
2. Decide and document one migration mechanism for this Node/PostgreSQL application:
   - a reviewed, ordered SQL migration runner with a migration ledger and transaction/locking strategy; or
   - a documented, operator-run migration process with immutable checksums, preflight checks, and an auditable applied-version record.
3. Confirm whether the existing standalone SQL file has ever been applied. Do not infer this from the presence of the file or from a similarly named table on another Neon branch.
4. Test the auth schema proposal on a disposable Neon branch and verify:
   - table/index creation is idempotent;
   - foreign keys bind sessions to the exact organization membership and user;
   - deleting/removing a membership invalidates its sessions as intended;
   - token hashes are unique and raw tokens are never persisted;
   - the migration can be safely discarded without changing the parent branch.
5. Only after those checks, add the migration to the chosen execution mechanism and obtain separate approval before applying it to a persistent/shared or production branch.

## Current safety state

- No migration runner was found in the inspected repository.
- No database migration was executed in this task.
- No production or shared Neon branch was modified.
- No account, password, invitation, environment variable, feature flag, or deployment was changed.
- The administrator-only provisioning decision remains the product requirement: no public self-registration.
