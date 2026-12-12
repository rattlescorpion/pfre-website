# Production Legacy → Omni 360° Compatibility Plan

Date: 2026-12-12  
Status: Design and read-only comparison; no Stage 2 schema changes executed.

## 1. Target and safety boundary

The next compatibility rehearsal uses a fresh disposable Neon child branch created from the untouched actual Production branch:

- Production parent: `spring-surf-95212426 / br-rough-shape-b5wlkrbs`
- Fresh Stage 2 rehearsal: `br-snowy-block-b5xyjpk0`
- Baseline confirmed on the fresh branch: 0 contacts, 4 properties, only the legacy `contacts` and `properties` tables, no `organizations` table.

Stage 1 tenant ownership work exists only on the separate rehearsal branch `br-old-king-b5kfx1w6`. Do not promote or merge that branch into Production. Stage 2 begins from a fresh Production clone so its own changes can be independently reviewed and discarded.

## 2. Property 360 compatibility delta

Production's legacy `properties` table has 39 columns. Canonical Preview's `properties` table has 62 columns. The common listing fields are substantially aligned, but the following differences require staged handling.

### Existing fields with type differences

| Field | Legacy Production | Canonical Preview | Treatment |
|---|---|---|---|
| `carpet_area` | integer | numeric | Convert only after checking units, range, and application casts. Numeric widening should preserve values. |
| `built_up_area` | integer | numeric | Same controlled conversion; retain source value in rehearsal evidence. |
| `id` | varchar | varchar | Preserve exact legacy IDs. |
| `price_numeric` | bigint | bigint | Preserve; validate against display text before relying on it. |
| `floor` | varchar | varchar | Preserve legacy text; do not infer a `floor_id`. |

### Canonical fields missing in legacy Production

`plot_area`, `usable_area`, `mofa_area`, `builder_area`, `super_built_up_area`, `water_availability`, `water_frequency`, `water_timing`, `building_id`, `floor_id`, `unit_configuration_id`, `flat_number`, `publication_status`, `published_at`, `published_by_user_id`, `unpublished_at`, `publication_updated_at`, `district`, `taluka`, and `village`.

Tenant `organization_id` and nullable `project_id` were added only in the Stage 1 rehearsal; they are not yet present in the fresh Stage 2 rehearsal branch.

### Critical publication-state rule

Do not add `publication_status DEFAULT 'draft'` to existing public listings without first tracing the website's publication/read filters. Doing so could silently hide all four existing active listings. Determine an explicit mapping from current `is_deleted`, public visibility and any existing listing state before adding the canonical publication constraint. Existing `is_deleted=false` is not by itself proof of the intended canonical `published` state.

### Project and unit relationships

The four current records are standalone rental advertisements. No source Project, building, floor master, or unit-configuration relationship is present in the legacy rows. Therefore:

- `project_id` remains nullable.
- `building_id`, `floor_id`, and `unit_configuration_id` remain nullable until verified source mappings exist.
- Do not create dummy Projects or buildings to satisfy a foreign key.
- Add composite tenant-scoped foreign keys only after the canonical parent tables and tenant ownership are fully established.

## 3. Contact 360 compatibility delta

Production's `contacts` table has 22 columns and zero rows. The canonical Preview table has 28 columns. The six additional canonical fields are:

- `assigned_team_member_id` (nullable bigint; FK requires `pfre_team_members`)
- `life_status` (non-null with `unknown` default)
- `death_date` (nullable date)
- `organization_id` (mandatory UUID tenant FK)
- `deleted_at` (nullable timestamp)
- `deletion_reason` (nullable text)

Because the Production table is empty, no contact-row conversion is currently needed. Its legacy schema should still be preserved until the new canonical write/read path has passed compatibility tests. Do not expose or copy PAN into ordinary Contact 360 reads; identity fields require restricted handling.

## 4. Canonical project prerequisites

Canonical Preview `projects` uses a string ID and mandatory UUID `organization_id`, plus location fields (district, taluka, village, locality, address), project type/status and related metadata. The old Laravel migration `2026_04_14_000001_create_projects_table.php` creates a different integer-ID schema. It is not a valid Production baseline migration.

Before adding any project/unit foreign keys, reconcile the old Laravel migration against the canonical schema contract and inspect all project-building, floor and unit-configuration dependencies. Project creation must be tenant-owned and any project attached to a legacy property must be based on an evidenced relationship.

## 5. Stage 2 execution gates

1. Inspect the public website and backend listing read/write paths to determine how active listings are selected and how price/area fields are interpreted.
2. Capture a field-level source snapshot and stable ID set from the untouched Production parent.
3. Prepare additive SQL for the fresh rehearsal branch; preserve original fields and IDs.
4. Reconcile numeric types and add missing canonical scalar fields with safe nullable/default semantics.
5. Resolve publication-state mapping before adding non-null publication constraints.
6. Establish canonical project/unit tables from the schema contract, not the obsolete create migrations; keep all unverified project/unit references NULL.
7. Run Laravel repository read/write smoke tests against the rehearsal schema.
8. Compare source-vs-target row counts, stable IDs, and hashes of all original fields; verify public listing behavior.
9. Test rollback by discarding the disposable branch and confirming the Production parent is unchanged.
10. Review CI, deployment target and storage/security gates separately. No Production mutation is authorized by this plan.

## 6. Explicitly not done

No Stage 2 DDL/DML, project creation, unit hierarchy creation, publication-state update, migration ledger insertion, Production migration, or deployment has been performed.


## 7. Rehearsal execution update — Stages 2–4 (2026-12-12)

The previously design-only Stage 2 work has now been executed on the fresh disposable branch `br-snowy-block-b5xyjpk0` only. The Production parent remains unchanged (0 contacts, 4 properties, no organizations table).

- Stage 2 added tenant ownership and legacy-compatible fields to Contacts and Properties. Four existing Properties remain present with their original IDs and values; all four are PFRE-owned on the rehearsal branch and all Project/unit references remain NULL. Contacts remain empty.
- `carpet_area` and `built_up_area` were widened to numeric. Field-by-field JSON value comparison across the original property fields found no differences. The aggregate JSONB MD5 differs after type widening, so do not cite the previous byte-hash check as an exact Stage 2 equality proof.
- All four legacy listings are conservatively marked `draft`. The published-only feed therefore returns zero rows. This prevents accidental publication but requires an authorized republish workflow before a published-only website feed can be enabled.
- Stage 3 created empty tenant-scoped Projects, Buildings, Floors, Unit Configurations and Team Members tables with organization-aware foreign keys. A synthetic Project → Building → Floor → Unit Configuration → Property chain passed, then all synthetic records were deleted.
- Stage 4 created tenant-scoped phone, email and Contact timeline tables. A synthetic Contact with one phone, one email and one internal timeline event passed, then all synthetic records were deleted.
- Final rehearsal counts: 4 Properties; 0 Contacts; 0 Projects/buildings/floors/unit configurations/team members; 0 phone/email/timeline rows.
- Exact current PR head CI succeeded: backend tests run [48945626429](https://github.com/rattlescorpion/pfre-website/actions/runs/48945626429) and full Laravel CI run [48945626502](https://github.com/rattlescorpion/pfre-website/actions/runs/48945626502). Vercel check succeeded. PR #9 remains draft and unmerged.

Detailed evidence: [Stages 2–4 rehearsal report](OMNI_PRODUCTION_COMPATIBILITY_REHEARSAL_STAGES_2_TO_4_2026-12-12.md).

## 8. Remaining gates

The rehearsal SQL was executed transactionally through direct Neon SQL calls. The committed Stage 2–4 SQL baseline files still require exact semantic reconciliation against the executed DDL and canonical Preview schema. Do not run those files against Production. Next, replay the exact committed artifacts in order on a fresh disposable Production clone, test cross-tenant rejection with a second synthetic organization, and exercise the actual Laravel repositories/controllers against that branch. Inspect the live website listing read path and authorized publication flow before enabling a published-only feed. Production migration, deployment, and PR merge remain blocked pending these gates.


## 9. Fresh artifact replay and tenant-isolation verification

The committed Stage 1–4 SQL files were replayed in order on a second fresh disposable branch, `br-lingering-breeze-b5z58xtq`, created directly from the untouched Production parent. All four files completed successfully.

A second synthetic organization was used to test cross-tenant Project link, Team Member assignment, Contact phone, Contact email and Contact timeline inserts. All five invalid references were rejected by foreign keys; follow-up counts were zero. Synthetic data was deleted.

All four original Property IDs and original field values matched the Production parent. Final replay branch counts were 4 Properties and 0 Contacts, Projects, Buildings, Floors, Unit Configurations, Team Members, phone/email/timeline records or publication events. The one PFRE organization exists only on the disposable replay branch. Production remains 0 Contacts, 4 Properties, and no Organizations table.

The public catalogue code was inspected. `api/properties.js` selects database records only when `publication_status='published'`, but also reads and merges the four-entry checked-in `data/properties.json` catalogue. The four JSON catalogue IDs match the four Production Property IDs. The rehearsal's `draft` status therefore keeps DB rows out of the published feed without removing the currently curated JSON entries. `api/manage-property.js` continues to list non-deleted tenant properties for administrators and has a row-locked publish/unpublish action with event logging.

Detailed evidence: [Stages 2–4 rehearsal report](OMNI_PRODUCTION_COMPATIBILITY_REHEARSAL_STAGES_2_TO_4_2026-12-12.md).

## 10. Remaining gates

- Run Laravel repositories/controllers and API integration tests against the replay branch, including tenant scoping and the existing public catalogue fallback.
- Validate area/price semantics end-to-end. Current public write handlers accept whole-number area values and the UI labels them sq.ft.; preserve those semantics unless a coordinated API/UI change is implemented.
- Complete import/identity encryption configuration, S3 private storage, Leave & License payment/document gates and audit trails.
- Review the final migration sequence and rollback plan with a complete backup/restore rehearsal.
- Keep Production migration, deployment, and PR merge blocked until all application, security, storage, release and explicit approval gates are met.
