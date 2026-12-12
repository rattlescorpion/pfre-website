# Omni 360° Runtime Integration and Rollback Readiness — 2026-12-12

## Current verification status

- Commit `c2c4c64018ca10afaf5b15a6434fb26cad277c06`: backend Laravel tests passed; full PFRE Laravel CI passed; Vercel status passed.
- The Laravel unit/feature suite currently runs against isolated SQLite fixtures for its repository/service tests. The PostgreSQL CI job provisions minimal canonical public-schema fixtures to validate Laravel migrations, then separately validates SQL migrations. This is not an end-to-end Laravel runtime test against the Production-derived compatibility schema.
- Exact Production-legacy baseline scripts 001–004 were replayed successfully on a disposable Neon branch derived from the untouched Production parent. SQL-level cross-tenant negative tests and read-query compatibility checks passed there.
- Actual Production remains unchanged. No deployment, merge, or Production migration is authorized by this verification record.

## Runtime integration test objective

Run the Laravel application code—not only raw SQL—against PostgreSQL with the same table names, column types, constraints, indexes, and schema/search-path behavior produced by the exact committed baseline scripts 001–004.

The target for the first rehearsal is a disposable PostgreSQL database populated from a sanitized schema fixture matching the Production legacy shape, followed by replay of the exact committed SQL files. Do not use the actual Production parent or any customer-facing database as a test target.

## Required fixture and safety rules

1. Create a disposable PostgreSQL database/schema with legacy `contacts` and `properties` definitions matching the inspected Production baseline, including original key types and all columns referenced by scripts 001–004.
2. Seed only synthetic test organizations, contacts, properties, projects, buildings, floors, unit configurations, and team members. Never copy personal contact details or production property content into CI artifacts.
3. Replay scripts 001, 002, 003, and 004 in order with `ON_ERROR_STOP=1`. Record each script's exit status and resulting schema fingerprint.
4. Configure Laravel's PostgreSQL connection/search_path to the exact schema where those tables reside. Explicitly verify `current_schema()`, `SHOW search_path`, and `information_schema.columns` before running tests.
5. Run selected feature tests against this PostgreSQL connection. Avoid test setup/teardown that drops shared schema tables; use per-test transactions or uniquely prefixed disposable schemas.
6. Do not run Laravel's legacy create-table migrations against this compatibility schema. The old project/property create migrations do not match the canonical string IDs and Production legacy property structure.
7. Do not create a Laravel `migrations` ledger or mark historical migrations as applied as a shortcut.

## Required Laravel runtime test matrix

### Contact 360°
- Create contact and normalized phone/email channel rows in one transaction.
- Duplicate detection via normalized phone and case-insensitive email.
- Update primary/WhatsApp channel flags without losing historical channel rows.
- Timeline creation and read filtering to internal events only.
- Reject team-member assignment from another organization.
- Reject update/archive/timeline access across organizations.
- Verify restricted identity fields such as PAN and raw JSON are not present in ordinary Contact 360 responses.

### Project / Property
- Read project-derived district, taluka, village, locality and address through PropertyRepository.
- Verify property-specific locality remains available for standalone listings.
- Reject cross-tenant Project, Building, Floor and Unit Configuration references at the application layer and by PostgreSQL composite foreign keys.
- Confirm all four legacy property records remain present, retain original IDs and source values, and have no fabricated Project relationships.
- Confirm legacy publication defaults remain draft and do not enter the database-backed public feed until the authorized publication workflow is invoked.

### Team directory and tenant resolution
- Tenant-scoped TeamMemberRepository list and active-sales-agent queries.
- Tenant resolution from authenticated membership, not a browser-supplied organization ID.
- Cross-tenant repository lookups return no data or authorization failure as appropriate.

## Rollback and recovery rehearsal

Rollback must be tested on a separate disposable branch/database created from the verified Production parent—not by applying a down migration to the only rehearsal branch.

1. Capture pre-change inventory: table definitions, constraints, indexes, row counts, primary keys, and deterministic JSON exports of the four legacy property rows.
2. Take a provider-native branch/snapshot before applying any SQL.
3. Replay the four forward scripts and execute the runtime integration matrix.
4. Simulate an application release failure while leaving the database intact; verify the application can be routed back to the previous compatible read path.
5. Test a database restore by creating a fresh branch from the pre-change snapshot. Compare original table definitions, all four property IDs, and every original property field value.
6. Verify the restored branch has no tenant columns/tables introduced by the forward rehearsal, and that the original Production parent remains unchanged.
7. Record recovery point, restore duration, exact branch IDs, schema fingerprints, row-level comparisons, and operator actions.
8. Do not attempt a destructive in-place down migration for the additive tenant/schema baseline. The safe rollback for a failed first rollout is application rollback plus provider branch restore/recreation from the pre-change snapshot.

## Release gates — all must pass

- [ ] PostgreSQL runtime integration tests pass against the replayed schema.
- [ ] Cross-tenant application and database constraint tests pass.
- [ ] Public catalogue reconciliation confirms all four original listing IDs/details remain served from the approved source.
- [ ] Private Leave & License document storage is configured and upload/download E2E tests pass; production must not use local ephemeral storage.
- [ ] Identity encryption key is provisioned securely and identity-field access/reveal tests pass.
- [ ] Backup/restore rehearsal passes with recorded recovery evidence.
- [ ] Production migration plan includes lock duration, preflight assertions, row counts, rollback trigger, and named operator checks.
- [ ] Explicit approval is obtained for the exact Production migration and deployment sequence.

Until every gate passes, keep PR #9 draft/open, keep the Production database unchanged, and do not merge or deploy.

## Immediate next execution step

Build a sanitized legacy PostgreSQL fixture and a dedicated CI job that replays the exact baseline scripts before running Laravel's selected integration tests. The current CI success is a source/unit/migration validation result, not proof that this runtime integration objective has been met.
