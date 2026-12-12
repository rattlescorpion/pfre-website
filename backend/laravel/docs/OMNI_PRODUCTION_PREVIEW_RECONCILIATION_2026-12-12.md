# Production / Preview Schema Reconciliation — 2026-12-12

## Scope

Read-only inventory of the Neon projects and the Render preview service. No database rows, schemas, credentials, or deployments were changed during this audit.

## Confirmed Neon project identities

| Environment | Neon project | Branch | Public application schema |
|---|---|---|---|
| Production | `pfre-production` (`spring-surf-95212426`) | `production` (`br-rough-shape-b5wlkrbs`) | Only `contacts`, `properties` |
| Preview | `pfre-preview` (`nameless-morning-40071811`) | `production` (`br-solitary-butterfly-becwuzor`) | Omni core tables; not the full working branch schema |
| Preview working branch | same Preview project | `pfre-unified-preview-2026-11-19` (`br-jolly-morning-bev7eorj`) | Extended Omni schema including Leave & License and import/provenance tables |

The Production project's current default branch inventory contains only two tables in the `public` schema. `leave_license_payments` and the Omni CRM/organization tables are absent. The Preview project's branches are distinct from the actual Production Neon project; their similarly named branches must not be treated as evidence that Production contains the Preview schema.

## Production legacy baseline

Read-only counts on the actual Production default branch:

| Table | Rows | Columns |
|---|---:|---:|
| `public.contacts` | 0 | 22 |
| `public.properties` | 4 | 39 |

A disposable rehearsal branch was created from the actual Production default branch: `omni-prod-migration-rehearsal-2026-12-12` (`br-old-king-b5kfx1w6`). A read-only check on that branch confirmed the same baseline counts (0 contacts, 4 properties) and no migration ledger. This branch is isolated from the Production default branch; no schema or row changes have been made on it yet. A first rehearsal must establish and validate a migration baseline there before any application migration is executed.\n\nThe Production database has no `public.migrations` table. The current legacy `contacts` table stores contact names, phone/email, address, notes and PAN in a flat row. The legacy `properties` table stores listing fields such as title, intent, locality, price, area, images and amenities. Neither table has a canonical Omni organization/tenant relationship in the inspected schema; the legacy properties table also has no Project foreign-key relationship.

This is a materially different starting point from the Preview schema. A migration must preserve the four existing property records, map legacy property fields deliberately, and decide how tenant/organization ownership is established. Do not assume zero Production contacts means the migration can simply discard or replace the legacy contact table.

## Preview schema inventory

The Preview working branch contains the Omni organization and membership model, normalized Contact 360 tables, CRM leads, team members/accounts, Companies, Projects, project buildings/floors/unit configurations, Properties and address links, Leave & License agreements/parties/documents/events/payments, import/provenance tables, and Neon Auth tables.

The Preview default branch and working branch differ. The Leave & License tables were confirmed on the working branch; they were not present in the actual Production project. This inventory is not migration authorization and does not imply every Preview table is production-ready.

## Render preview service alignment

The Render service `pfre-laravel-preview` is configured to build from branch `consolidate-pfre-omni` with automatic deploy on commit. Its latest observed live deployment was commit `b4b6afcf380da35eea4254ce5bd31e55842a6606` (2026-12-10), while the Omni schema-contract PR branch had advanced to `ce8a1324e2c5b6aaae2fc5531fb031a236e43af2` (2026-12-12) at the time of the audit.

The successful GitHub CI run for a PR head does not mean Render is running that PR head. Do not change the Render service branch or trigger a deployment until the intended preview release target and database connection are confirmed.

## Required release gates

1. Confirm whether Production is intentionally still the two-table legacy database or whether another Production Neon project/branch is intended.
2. Define the migration and ownership mapping for the four legacy property records and the flat contacts schema.
3. Establish a migration ledger/baseline on a disposable branch, then rehearse the complete migration from the actual Production baseline; do not copy Preview data or infer a baseline from Preview.
4. Audit Production payment rows only after canonical Leave & License tables exist; then validate paid rows missing `paid_at`.
5. Confirm whether Render preview should deploy the PR branch or retain `consolidate-pfre-omni`; verify its database target before changing branch/deploy settings.
6. Configure durable private object storage and verify the encryption key/rotation process before enabling sensitive import or document workflows.
7. Keep Production schema/data mutations and Production deployment blocked until the above gates are reviewed and explicitly approved.

## Audit conclusion

The Production payment audit was blocked because the payment table does not exist in the actual Production project. The discrepancy is traced to a project-level separation between the two-table legacy Production project and the richer Preview project. The next task is to design and rehearse a safe legacy-to-Omni Production baseline migration, not to apply the Preview migration set blindly.


## Migration collision findings — actual Production rehearsal branch

A read-only schema inspection was completed on rehearsal branch `br-old-king-b5kfx1w6`, created from Production branch `br-rough-shape-b5wlkrbs`.

### Legacy schema facts

- `public.contacts` has 22 columns, a string primary key, and no rows. It contains legacy flat contact fields including `first_name`, `display_name`, `primary_phone`, `email`, `pan_number`, address, notes, and a JSON payload.
- `public.properties` has 39 columns, a string primary key, and 4 rows. Its fields describe public listings (title, intent, BHK, locality, display/numeric price, areas, images, amenities, rental preferences and soft-delete metadata). It has no `project_id`, organization ID, or tenant FK.
- The four current property rows are all active rental listings in Malad West or Kandivali West. The audit intentionally did not expose their primary keys or inspect identity/contact data.

### Laravel migration collision

The current Laravel migration directory contains 49 migration files. The earliest application migrations include:

- `2026_04_14_000001_create_projects_table.php`: creates a new integer-ID `projects` table.
- `2026_04_14_000002_create_properties_table.php`: creates a new `properties` table with an integer primary key and mandatory `project_id` foreign key, plus unit number, carpet area, base price, type and status.

The actual Production `public.properties` table already exists with a string primary key and a different 39-column listing schema. Therefore, running the current Laravel migration set against the legacy Production schema without a compatibility/baseline strategy will fail at `Schema::create('properties')` (or otherwise require a destructive rename/drop that is not authorized). This is a hard migration blocker, not a routine missing-table issue.

### Safe migration design constraints

1. Do not run the Laravel migration set directly against the legacy Production schema.
2. Do not drop, truncate, overwrite, or repurpose the existing `public.properties` table.
3. Preserve the four legacy property records, including their original IDs and all source fields. A reversible legacy archive/bridge or explicit staged import is required before any canonical cutover.
4. Do not fabricate Project or organization ownership. The four rows are standalone rental listings and have no source Project relationship. They must remain in a clearly identified legacy/staging state until an authorized tenant/organization and any required Project relationships are explicitly mapped.
5. Do not mark migrations as already run by inserting a blanket `migrations` ledger. First define a reviewed baseline that accurately accounts for each pre-existing object and each migration's actual effect.
6. Rehearse the complete, ordered baseline and migration sequence on `br-old-king-b5kfx1w6`, verify row counts and field-level reconciliation, and prove rollback/recovery before considering any Production change.
7. The contacts table is empty today, but its structure and potential future use must still be preserved or explicitly retired through a reviewed compatibility plan; do not assume it is safe to drop.

### Current result

This was a read-only inspection. The rehearsal branch still has the original two tables, 0 contacts, 4 properties, and no migration ledger. No SQL DDL/DML, migration, Render deployment, or Production mutation was performed. The immediate next engineering task is to prepare a non-destructive legacy-to-Omni baseline/bridge migration and test it only on the disposable rehearsal branch.


## Canonical Preview comparison and baseline strategy

The canonical schema was compared read-only against the Production rehearsal baseline.

- `contacts`: the 22-column Production table matches the first 22 legacy/base fields present in Preview, but Preview adds `assigned_team_member_id`, `life_status`, `death_date`, mandatory `organization_id`, `deleted_at`, and `deletion_reason`. Preview also has a tenant FK to `organizations` and an assignment FK to `pfre_team_members`. Production has no organization table, no team-member table, and no tenant FK.
- `properties`: Production's 39-column listing table is a subset/older shape of Preview's expanded property listing table. Preview adds mandatory `organization_id`, nullable `project_id`, building/floor/unit-configuration references, flat number, publication lifecycle fields, district/taluka/village, and additional area/water metadata. Preview's canonical table has composite tenant-scoped foreign keys and checks. Several legacy scalar types differ (for example, Production area fields are integers while Preview uses numeric values).
- `projects`: absent from Production. Preview's canonical project table uses a string ID and mandatory UUID `organization_id`, unlike the old Laravel `create_projects_table` migration, which creates an integer ID and a different project model.

### Recommended implementation sequence (design only; not executed)

1. Treat the Preview working branch as a schema reference only, not as a source of Production data or an executable baseline.
2. Build an explicit versioned Production baseline manifest from the actual rehearsal branch's catalog: existing objects, exact definitions, ownership, dependencies, and checksums. The manifest must state which objects are legacy and which canonical objects are absent.
3. Create a reviewed, additive compatibility layer on the disposable rehearsal branch. Preserve legacy table names/rows or create a complete immutable copy before any cutover. Do not silently repurpose legacy tables.
4. Provision canonical tenancy prerequisites (organization, membership/team identity, and permissions) through a separately reviewed bootstrap process. The organization UUID must be explicitly approved; do not infer it from the database, website owner email, or listing locality.
5. Add canonical columns and constraints in stages. Backfill tenant ownership only after the organization mapping is approved. Keep `project_id` nullable for standalone listings; do not manufacture Project records for legacy rental advertisements.
6. Convert numeric legacy area values only with explicit unit semantics and validation. Preserve original raw/source values and the original listing ID for reconciliation.
7. Introduce a migration ledger only after the baseline manifest and migration-to-object mapping are reviewed. Never mark an unexecuted migration as applied merely to bypass a collision.
8. Rehearse the full ordered process on the disposable branch, with before/after row counts, stable ID checks, null/invalid ownership checks, FK/check validation, application read/write smoke tests, and a tested restore path.
9. Only after a signed-off rehearsal should a separate Production release plan be considered. This document does not authorize Production DDL/DML.

The legacy `create_projects_table` and `create_properties_table` migrations are not compatible with the canonical Preview schema and must not be used as a substitute for the canonical schema bootstrap. They should be reconciled with the authoritative schema contract before any attempt to execute them against Production.


## Approved PFRE tenant-ownership rehearsal — Stage 1 completed

The user explicitly approved creating a PFRE organization and assigning all four existing rental listings to it, with no Project relationship until verified. That approval was executed **only on the disposable rehearsal branch** `br-old-king-b5kfx1w6`.

### Changes made on the disposable rehearsal branch

- Created canonical-shape `public.organizations` table with UUID primary key, unique slug, status constraint, India/INR/Asia-Kolkata defaults and JSONB settings.
- Created organization: `Property Finder Real Estate`, slug `property-finder-real-estate`, status `active`.
- Added mandatory UUID `organization_id` to legacy `contacts` and `properties`, with restrictive foreign keys to `organizations` and supporting indexes.
- Assigned all four existing property rows to the approved PFRE organization.
- Added nullable `properties.project_id` as a forward-compatible relationship slot. All four values remain NULL; no Project records were invented.
- No property IDs or original listing fields were changed. No contact rows existed to backfill.

Organization UUID on this rehearsal branch: `57b18de1-255e-4334-a721-17fc4a33b448`. This is a rehearsal-generated identifier; do not assume it should be reused on another database without an explicit identity/restore plan.

### Validation results

| Check | Result |
|---|---:|
| Legacy property rows after rehearsal | 4 |
| Distinct property IDs | 4 |
| Rows assigned to PFRE | 4 |
| Rows missing organization | 0 |
| Rows with Project assignment | 0 |
| Active rental rows | 4 |
| Legacy contacts | 0 |
| Contacts organization_id | NOT NULL |
| Properties organization_id | NOT NULL |
| Tenant foreign keys | Both present |
| Original property-content hash vs Production parent | Exact match |

The source-vs-rehearsal content hash was computed over the complete JSON representation of all four legacy property rows, excluding only the two newly added columns (`organization_id`, `project_id`). The hashes match exactly: `1b7289d203876a218654d55e8d564685`. This verifies that all original property IDs and source fields remain unchanged.

### Reusable baseline artifact

The idempotent, transactional rehearsal SQL is checked in at:

`backend/laravel/database/baselines/production-legacy/001_pfre_organization_tenant_ownership.sql`

It is a legacy baseline artifact, not a Laravel migration-ledger entry. It must only be run after verifying the target schema and only on a disposable rehearsal branch until the complete migration, restore plan, application compatibility, and release review are approved.

### What remains deliberately incomplete

- No Laravel `migrations` ledger was fabricated or inserted.
- No canonical Projects, buildings, floors, or unit configurations were created.
- No `project_id` values were assigned.
- Legacy `properties` still has its original 39-column listing shape plus the new tenant/project columns; this is not yet the complete canonical Property 360 schema.
- Legacy `contacts` still needs the staged Contact 360 compatibility expansion; its row count remains zero.
- No Production branch schema or data was changed. The Production parent still has 0 contacts and 4 legacy properties.

### Next engineering stage

Prepare and rehearse the canonical compatibility expansion on a **new disposable child branch** (or resettable child branch) from the untouched Production parent. This must reconcile legacy Property and Contact columns/types with the canonical Omni schema, establish Project/building/floor/unit tables only after their ownership and source mappings are defined, and validate application repository compatibility. Do not use the old incompatible Laravel projects/properties create migrations and do not promote the rehearsal branch directly to Production.


## Stage 2 compatibility rehearsal branch

A second, fresh disposable child branch has been created directly from the untouched Production parent:

- `omni-prod-compatibility-rehearsal-2026-12-12` — `br-snowy-block-b5xyjpk0`
- Parent: `br-rough-shape-b5wlkrbs`
- Verified baseline: 0 contacts, 4 properties, no organizations table, and only the two legacy public tables.
- No Stage 2 schema or row changes have been made on this branch.

The Stage 1 tenant-ownership rehearsal remains separate on `br-old-king-b5kfx1w6`. A detailed Stage 2 field-delta and execution-gate plan is documented in `OMNI_PRODUCTION_LEGACY_COMPATIBILITY_PLAN_2026-12-12.md`. The plan explicitly blocks publication-state defaults that could hide existing listings, dummy Project/unit records, and the obsolete integer-ID Laravel Project migration.


## Production-derived compatibility rehearsal — Stages 2–4 and exact artifact replay

The fresh compatibility rehearsal was executed only on disposable child branches of the actual Production branch. Stage 2–4 details, exact SQL replay evidence, public listing-source inspection and cross-tenant negative tests are recorded in [OMNI_PRODUCTION_COMPATIBILITY_REHEARSAL_STAGES_2_TO_4_2026-12-12.md](OMNI_PRODUCTION_COMPATIBILITY_REHEARSAL_STAGES_2_TO_4_2026-12-12.md).

A second fresh branch `br-lingering-breeze-b5z58xtq` replayed the exact committed Stage 1–4 baseline SQL files in order. All scripts succeeded. Five cross-tenant invalid references (Project, Team Member assignment, Contact phone, Contact email, Contact timeline) were rejected. Synthetic test records were deleted. Four original Property IDs and original field values matched the Production parent.

The actual Production parent remains unchanged: `contacts=0`, `properties=4`, and no `organizations` table. The rehearsal branches are not Production, and the rehearsal PFRE organization UUID must not be reused on Production.

Public catalogue inspection confirmed that `api/properties.js` only includes PostgreSQL records with `publication_status='published'`, while merging the four current active records from `data/properties.json`. Those four catalogue IDs match the four Production Property IDs. Admin listing reads use tenant scope and `is_deleted=FALSE`; publication is a separate authorized, row-locked action. The legacy website's curated JSON source remains the safe public fallback during compatibility work.

## Updated status

- Stage 1 tenant ownership rehearsal: complete on its own disposable branch.
- Stage 2 Contact/Property compatibility: complete on disposable branches.
- Stage 3 Project/Building/Floor/Unit Configuration and Team Member prerequisites: complete on disposable branches; no real records fabricated.
- Stage 4 Contact phone/email/timeline prerequisites: complete on disposable branches.
- Exact committed baseline replay: successful on a second fresh Production clone.
- Cross-tenant FK rejection tests: successful for five tested relationship classes.
- Application-level integration against the replay branch: still pending.
- Production migration, Render deployment, Vercel Production deployment and PR merge: not performed and remain gated.
