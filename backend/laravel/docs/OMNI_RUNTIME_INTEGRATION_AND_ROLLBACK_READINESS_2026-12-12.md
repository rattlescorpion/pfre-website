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

The sanitized legacy PostgreSQL fixture and dedicated CI runtime integration job are now implemented and passing. The next execution gate is provisioning durable private S3-compatible storage for Leave & License documents, then running upload/download/archive end-to-end tests. Do not configure production storage with local or ephemeral disk.

## Execution evidence — 2026-12-12

### PostgreSQL Laravel runtime integration

- Added CI job: `Replay legacy baseline and run Laravel PostgreSQL integration tests`.
- The job provisions a synthetic legacy Production-shape `contacts` and `properties` schema, seeds four synthetic property rows, and replays the exact committed scripts 001–004 with `ON_ERROR_STOP=1`.
- Verified `current_schema() = public` and `search_path = "$user", public` before Laravel starts.
- The first runtime execution completed with 4 passing tests and 2 PHPUnit warnings because the CI test bootstrap attempted to read a missing `.env` file. The workflow now creates an empty `.env` before the test command. The subsequent full CI run #962 completed successfully with **6 tests passed, 24 assertions, and zero warnings**.
- Runtime assertions covered Contact 360° creation and normalized channels, internal timeline filtering, duplicate detection, Project-to-Property location inheritance, cross-tenant team assignment rejection, and database rejection of cross-tenant Contact channel and Project/Property references.
- The synthetic CI database was destroyed with its PostgreSQL service at job cleanup. No live Production rows were used.

### Clean-branch restore rehearsal

- Created a new disposable Neon branch from the untouched Production parent:
  - Project: `spring-surf-95212426`
  - Parent Production branch: `br-rough-shape-b5wlkrbs`
  - Restore rehearsal branch: `br-frosty-forest-b5cwa65w`
  - Branch name: `omni-prod-restore-rehearsal-2026-12-12`
  - Parent LSN: `0/27C5870`
  - Branch ready: 2026-12-12T15:00:47Z
- Compared all four property rows as complete JSONB objects, ordered by original ID. Exact equality: **true**.
- Original property IDs retained: `pfre-mvo31cwg`, `pfre-mvo7uaqc`, `pfre-mvocnxu7`, `pfre-mvovkyiz`.
- Contact row count remains 0; `public.organizations` remains absent.
- The contacts/properties schema fingerprint matches the Production parent exactly: `8e6ddf318498cdffd981cef063cbe868` across 61 columns.
- This proves a clean branch can be recreated from the pre-change Production parent with all original property values and schema intact. It is a branch-from-parent recovery rehearsal, not a provider PITR restore of a post-migration snapshot and not a measured full disaster-recovery RTO/RPO exercise.

### Updated status

- [x] Exact legacy baseline scripts replayed in isolated PostgreSQL CI.
- [x] Laravel runtime integration executed against the replayed schema.
- [x] Cross-tenant application and PostgreSQL constraints exercised.
- [x] Clean branch recreation and exact row/schema comparison completed.
- [x] Confirm warning-free runtime test result after empty CI `.env` setup: CI run #962 passed 6 tests / 24 assertions with zero warnings.
- [ ] Full backup/PITR restore and measured recovery-time exercise.
- [ ] Private Leave & License storage E2E and identity encryption-key provisioning. Blocked pending an approved durable private S3-compatible bucket, region, and securely provisioned credentials; do not substitute local/ephemeral storage.
- [ ] Final Production release sequence and explicit release approval.


### Full CI completion — 2026-12-12

- Full GitHub Actions run #962 (`48988921426`) completed with all four jobs successful: Laravel source validation, PostgreSQL migration validation, legacy-schema PostgreSQL runtime integration, and Render preview Docker image build.
- The Docker job built the preview image only. It did not push an image, create a Render deployment, or change any live service.
- PR #9 remains draft/open and unmerged. No Production database migration, Render deployment, or Vercel Production deployment was performed.
