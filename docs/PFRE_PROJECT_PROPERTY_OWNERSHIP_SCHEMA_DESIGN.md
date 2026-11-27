# PFRE Project–Property–Ownership Relationship Design

**Status:** proposed additive schema design; not a migration  
**Date:** 2026-11-19  
**Target:** Neon `neondb`, initially disposable Preview branch only  
**Production impact:** none; no SQL has been applied.

## 1. Why this design is needed

A full read-only inventory of the disposable Neon Preview branch confirms that the current schema has `projects`, `project_buildings`, `project_floors`, `project_unit_configurations`, `properties`, and normalized Contacts 360 tables. It does not contain a project-to-property link or a property-to-contact ownership table.

The existing `contact_relationships` table describes relationships between people; it is not a property ownership table. `contact_address_links` and `property_address_links` link address records, not ownership.

Do not infer these relationships from project names, building names, flat numbers, phone numbers, PAN, or free-text address fields. Existing data must remain unchanged until explicit, verified mapping evidence exists.

## 2. Required business cardinality

- One organization owns many projects.
- One project may contain many building/wing records.
- One project may have many individual property records (flats, shops, offices, plots or other units).
- A standalone property may have no project link.
- One property may have multiple owners/co-owners.
- One contact may own or be associated with multiple properties, including properties in different projects.
- Ownership and other property-contact relationships need history; do not overwrite prior owners when a property is sold or transferred.

## 3. Proposed additive changes

### 3.1 Extend `properties` with optional project/unit references

Add nullable columns:

| Column | Type | Purpose |
|---|---|---|
| `project_id` | varchar, same type/length as `projects.id` | Optional project association |
| `building_id` | bigint | Optional reference to a building/wing in that project |
| `floor_id` | bigint | Optional reference to a floor in that building |
| `unit_configuration_id` | bigint | Optional reference to an exact project configuration |
| `flat_number` | varchar | Flat/shop/office/unit identifier; preserve letters, leading zeros and formats |

The existing `project_buildings` row should represent the actual building/wing/block. Keep society name on the project separately from building/wing identity. Do not add a duplicate free-text building name to the property unless a historical snapshot is explicitly required.

Standalone properties remain valid with all five new fields null. Project-linked properties can be linked at project level even when building, floor or configuration is not yet known.

### 3.2 Enforce organization-aware references

The existing primary keys are IDs alone and several current foreign keys are ID-only. Before adding composite foreign keys, add/validate unique candidate keys on:

- `projects(organization_id, id)`
- `project_buildings(organization_id, project_id, id)`
- `project_floors(organization_id, building_id, id)`
- `project_unit_configurations(organization_id, project_id, id)`
- `properties(organization_id, id)`
- `contacts(organization_id, id)`

Then add organization-aware references from `properties`:

- `(organization_id, project_id)` → `projects(organization_id, id)`
- `(organization_id, project_id, building_id)` → `project_buildings(organization_id, project_id, id)`
- `(organization_id, building_id, floor_id)` → `project_floors(organization_id, building_id, id)`
- `(organization_id, project_id, unit_configuration_id)` → `project_unit_configurations(organization_id, project_id, id)`

Add check constraints so a building cannot be specified without a project, and a floor cannot be specified without a building. For a building-specific unit configuration, the application must additionally verify that its building/floor matches the selected property; project-level configurations with no building remain usable. A follow-up schema decision may add a dedicated composite key if the product requires strict database enforcement of this optional generic-vs-building-specific rule.

### 3.3 Add `property_contact_links` for ownership and other relationships

Proposed columns:

| Column | Type | Purpose |
|---|---|---|
| `id` | bigint identity | Internal row key |
| `organization_id` | uuid | Tenant ownership |
| `property_id` | varchar | Existing property ID |
| `contact_id` | varchar | Existing Contacts 360 ID |
| `relationship_type` | varchar | Owner, co-owner, landlord, tenant, seller, buyer, authorised representative, etc. |
| `ownership_percentage` | numeric(7,4), nullable | Share for owner/co-owner relationships |
| `is_primary` | boolean | Primary contact indicator; not a substitute for ownership share |
| `valid_from` | date, nullable | Relationship start |
| `valid_to` | date, nullable | Relationship end |
| `verification_status` | varchar | Unverified, reported, document verified, disputed |
| `source_reference` | varchar/text, nullable | Non-sensitive source/document reference |
| `notes` | text, nullable | Operational notes |
| `created_at`, `updated_at` | timestamptz | Audit timestamps |
| `deleted_at` | timestamptz, nullable | Soft deletion only |

Required composite foreign keys:

- `(organization_id, property_id)` → `properties(organization_id, id)`
- `(organization_id, contact_id)` → `contacts(organization_id, id)`

Indexes: `(organization_id, property_id)`, `(organization_id, contact_id)`, and `(organization_id, relationship_type)`. Preserve history with effective dates and soft deletion. Do not hard-delete prior ownership links.

Ownership percentage is nullable for non-owner relationship types. Validate 0–100 for each owner/co-owner row. Do not enforce that the current active shares always sum to exactly 100 at the database row level: partial records, disputed ownership, undivided shares and historical transfers require explicit review. Add an application-level completeness/consistency check for verified ownership before generating legal/export documents.

PAN, Aadhaar, passport and other identity documents must remain in the existing protected Contacts 360 identity-document subsystem. Do not copy raw identity numbers into this link table or its notes.

## 4. Migration and backfill sequence

1. Inventory existing rows for duplicate or orphaned parent IDs and any organization mismatch across current project/building/floor/configuration records.
2. Add/validate composite unique keys. If duplicate data prevents a key, stop and report the exact offending rows; do not auto-correct.
3. Add nullable property reference columns and organization-aware constraints. Do not backfill from text matching.
4. Create `property_contact_links` with tenant-aware foreign keys and indexes.
5. Backfill only from an explicitly verified source with an auditable mapping file and per-row provenance. Unknown values remain null/unlinked.
6. Run orphan, cross-tenant and ownership-history checks.
7. Deploy read adapters first; enable writes only after authorization, audit logging and cross-tenant tests pass.
8. Preserve the existing public listing contract; private CRM property inventory must remain organization-scoped.

## 5. Required acceptance tests

- Organization A cannot read or link Organization B projects, buildings, floors, unit configurations, properties or contacts.
- A property cannot reference a building from another project or organization.
- A property floor must belong to the selected building and organization.
- A property unit configuration must belong to the selected project and organization; building-specific configuration must match the property's building/floor.
- One property can have multiple owners; one contact can link to multiple properties.
- Ending an ownership relationship preserves the historical record and prior effective dates.
- Deceased contacts remain available for ownership/legal history, with lifecycle status clearly shown.
- Soft-deleted properties and relationship rows are excluded from ordinary active lists but remain auditable according to permission policy.
- Exports and legal-document generation include only verified, tenant-scoped relationships and clearly distinguish unverified data.

## 6. Release gate

This design is not authorization to alter Neon. No Preview or production migration has been applied. Before implementation, review the candidate-key/index impact and existing data integrity on a disposable branch, then produce a reviewed additive SQL migration and rollback/forward-recovery plan. Production remains untouched until explicit approval.


## Disposable Preview preflight and migration draft

Read-only audit on `br-jolly-morning-bev7eorj` (2026-11-19) returned:

| Table | Rows |
|---|---:|
| projects | 0 |
| project_buildings | 0 |
| project_floors | 0 |
| project_unit_configurations | 0 |
| properties | 2 |
| contacts | 5 |

Integrity checks returned zero invalid rows for building→project, floor→building, unit-configuration→project, unit-configuration→building and unit-configuration→floor. Note that the project/building/floor/configuration tables are empty on this Preview clone, so these zero counts do not prove production data is clean.

A non-auto-run SQL draft is stored at `database/neon/preview-only/001_project_property_ownership.sql`. It adds nullable project/unit references, tenant-aware composite keys/FKs, parent-child integrity checks and the property/contact history table. It uses no guessed backfills and has not been executed on any Neon branch. It is deliberately outside Laravel's automatic migrations directory.

**Approval gate:** review the SQL draft and confirm the Preview branch is the intended test target before anyone applies it. Do not apply to production.


## Isolated PostgreSQL CI validation update (2026-11-19)

The SQL draft was corrected and is now exercised by GitHub Actions run #202 on commit `55c12d05f4d615e7a136c90a59142482df450ecf`. CI creates synthetic tables with the canonical ID/tenant column types, applies the draft twice, inserts a sample property/contact ownership link and checks the active link count. Both CI jobs passed.

This is a disposable GitHub Actions PostgreSQL test, not a Neon migration. No Neon branch was modified and no production change was made. The SQL remains a proposed Preview-only migration pending explicit approval. The Preview clone's project/building/floor/configuration tables were empty, so the synthetic fixture does not substitute for a fresh live-schema preflight immediately before application.


## Ownership integrity test results (2026-11-19)

GitHub Actions run #206 passed on commit `08fb46474bd166cfcfedf55a75d0314588c8f78a`. The ownership SQL is now exercised against isolated PostgreSQL fixtures for successful link creation, idempotent re-application, cross-organization link rejection, ownership percentage bounds (150% rejected), and soft-delete history retention (the row remains while active results exclude it).

These checks validate the proposed constraints and expected lifecycle on the synthetic canonical-schema fixture only. They do not constitute a live Neon migration or production validation. No Neon SQL has been executed; Preview migration remains gated on explicit approval and a fresh schema preflight.


## Live Preview application verification (2026-11-21)

The additive SQL draft in `database/neon/preview-only/001_project_property_ownership.sql` is now reflected in the disposable Preview branch `br-jolly-morning-bev7eorj`. A fresh read-only inspection confirmed:

- `properties` contains nullable `project_id`, `building_id`, `floor_id`, `unit_configuration_id`, and `flat_number`.
- `property_contact_links` exists with organization, property, contact, relationship, ownership percentage, effective dates, verification status, source reference, notes and soft-delete fields.
- The project/building/floor/unit-configuration/property/contact tenant-aware foreign keys and ownership/date check constraints are present and validated.
- Current row counts: 5 projects, 2 properties, 0 buildings, 0 floors, 0 unit configurations and 0 property-contact links.

The five project records were imported separately and the two existing test properties were retained. No project hierarchy, unit inventory or ownership data was fabricated or backfilled.

This supersedes the earlier statements above that the Preview SQL remained unapplied. It is still a Preview-only schema change; Production was not modified. The application does not yet expose project/building/floor/unit-configuration create/update workflows. Those API operations, audit logging and end-to-end tenant authorization tests remain outstanding. The absence of a Laravel `migrations` table and the incompatible legacy migration set remain a blocker to automated Laravel migrations.


## Four 360° live Preview re-audit (2026-11-27)

The live read-only inspection now confirms the project/property link columns and `property_contact_links` are present in Preview, with tenant-aware composite foreign keys and ownership/date checks. The table currently contains 0 ownership rows. Latest counts are 6 projects, 2 properties, 2 buildings, 4 unit configurations, 0 floors and 0 property-contact links.

This supersedes the earlier 2026-11-19/21 statements that the ownership schema remained unapplied on Preview. It remains a Preview-only change; no Production DDL or DML was executed. The next work is to build tenant-scoped APIs and Property 360° UI against the existing schema, and separately test multiple owners, historical transfer and cross-tenant rejection. See `docs/architecture/PFRE_FOUR_360_PREVIEW_SCHEMA_AUDIT.md`.
