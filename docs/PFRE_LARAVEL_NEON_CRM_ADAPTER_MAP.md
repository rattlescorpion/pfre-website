# PFRE Laravel-to-Neon CRM Data Adapter Map

**Status:** verified schema map; implementation gate, not a migration  
**Inspected:** 2026-11-19  
**Target:** disposable Neon Preview branch `pfre-unified-preview-2026-11-19` (`br-jolly-morning-bev7eorj`), database `neondb`  
**Production impact:** none. Inspection was read-only.

## Decision

The Laravel import must adapt to the existing `public` tables. Do not run its imported business-table migrations against Neon, create parallel `projects`, `properties`, `contacts`, `leads`, or `users` tables, or expose the imported CRUD routes until every read and write is organization-scoped and tested.

The verified canonical tenant key is `organization_id uuid`. Project, property, contact and lead primary keys are `varchar` values, not Laravel's default bigint IDs. Building, floor and unit-configuration row IDs are bigint.

## Verified table mapping

| Domain | Existing Neon table(s) | Key facts | Laravel import conflict / adapter requirement |
|---|---|---|---|
| Project | `public.projects` | `id varchar`, `organization_id uuid NOT NULL`; project metadata, address, RERA, status | Do not use a bigint Project model or imported project migration. Explicit string key; tenant scope on every query. |
| Project buildings | `public.project_buildings` | `id bigint`, `project_id varchar`, `organization_id uuid`; unique `(project_id, building_name)` | Model must validate the referenced project belongs to the same organization. |
| Project floors | `public.project_floors` | `id bigint`, `building_id bigint`, `organization_id uuid` | Validate building and organization together; don't trust a submitted building ID. |
| Unit configurations | `public.project_unit_configurations` | `id bigint`, `project_id varchar`, optional building/floor bigint IDs, `organization_id uuid`; exact configuration name and carpet-area/price fields | Keep the existing exact-configuration model. Validate project, building and floor all belong to the same organization and selected project. |
| Property inventory | `public.properties` | `id varchar`, `organization_id uuid`; fields include `title`, `intent`, `bhk`, `locality`, `price_display`, `price_numeric`, area fields, JSONB images/amenities, soft-delete flags | Imported `PropertyRepository` allowlist (name/type/price/area_sqft etc.) does not match this schema. Must replace; do not mass assign imported model fields. |
| Contacts 360 | `public.contacts` | `id varchar`, `organization_id uuid`; `first_name`, `last_name`, `display_name`, primary phone, email, contact type, PAN, raw JSON, life status | Imported Laravel `Contact` / Client assumptions do not map directly. Use normalized contact child tables for names, phones, email, identity docs, relationships and address links; do not duplicate PII into a parallel contacts table. |
| CRM leads | `public.pfre_crm_leads` | `id varchar`, `organization_id uuid`; name/phone/email, intent, locality, budget, stage, source, date follow-up, assignee, deleted_at, legacy_payload | Best current CRM lead target: richer stage/follow-up/soft-delete model and has `pfre_crm_lead_activity`. Imported repository points to nonexistent/incorrect `leads` table and assumes bigint IDs. |
| Legacy website leads | `public.pfre_leads` | `id varchar`, `organization_id uuid`; simpler lead shape, `is_deleted`, assigned_to | Keep distinct until root website usage and data lineage are audited. Do not merge, rename or silently dual-write. |
| Lead activity | `public.pfre_crm_lead_activity` | `id bigint`, `lead_id varchar`, `organization_id uuid`, event type/data and actor email | Every activity operation must scope both lead and activity by the same organization. |
| Address links | `public.property_address_links`, `public.project_address_links` | property/project string ID, address record bigint ID, organization UUID | Validate both linked records and organization. Use address master tables, not arbitrary address IDs. |

## Important verified relationships and gaps

1. `project_buildings.project_id` references `projects.id`; `project_unit_configurations.project_id` references `projects.id`. Building/floor/unit records have their own organization UUID.
2. The inspected `properties` table has **no `project_id`, `building_id`, `floor_id`, or unit-configuration foreign key**. The inspected `project_buildings` table has no property FK. Therefore the requested Projects → Buildings/Floors/Configurations → individual Properties relationship is not yet established by these tables. Do not infer or fabricate it. Inspect all property/unit relation tables and decide whether a new additive relation is needed before implementing property selection from a project.
3. `contacts` is a normalized 360° aggregate with separate child tables. Keep contact identity and its related addresses, multiple phones/emails, identity documents and relationships within the same organization.
4. Both `pfre_leads` and `pfre_crm_leads` exist. The richer `pfre_crm_leads` is the proposed Laravel CRM target; confirm root website API ownership and historical data semantics before changing any root endpoint.
5. The inspected foreign keys often reference a parent by its ID alone while child rows also carry `organization_id`. Application queries must verify the parent and child organization match. A later additive migration should add composite uniqueness/FKs where compatible, after auditing existing rows. Do not apply this proposal without a separate migration review.

## Repository defects found in the imported Laravel source

- `app/Repositories/BaseRepository.php` has no tenant context. `getAll()`, `find()`, `create()`, `update()` and `delete()` are globally scoped. `create()` invents a `uuid` column and uses `insertGetId()`, both incompatible with the verified string-ID business tables.
- `PropertyRepository` allowlists legacy columns such as `name`, `type`, `price`, `area_sqft`; these are not the verified `public.properties` columns.
- `LeadRepository` points to `leads`, queries unscoped phone duplicates, and assigns agents through the imported `employees` table. That must not run against the shared Neon data.
- `PropertyService::markAsSold(int $id)` and Lead service signatures assume integer IDs. Business IDs must remain strings.
- Imported `Property`, `Lead`, `Client`, and `User` models assume separate legacy tables, relations and authentication. Do not use them as Neon models or treat local `users` as the shared identity authority.
- `routes/api.php` currently uses `auth:sanctum`; the signed root website cookie is a separate contract. The `website.tenant` resolver is registered but intentionally not attached to business routes.

## Required implementation sequence

1. Add a dedicated Neon adapter layer (separate from legacy models) for projects, buildings, floors, unit configurations, properties, contacts, CRM leads and lead activities.
2. Require an authenticated tenant context for every repository operation. Missing context must fail closed. No public/global fallback.
3. Make business IDs strings in DTOs, route bindings, service signatures and repository methods. Keep bigint only for building/floor/configuration/activity/address child IDs where the schema says bigint.
4. For reads, updates, deletes, duplicate checks, exports, counts, relationship lookups and pagination, include `organization_id = authenticated tenant UUID` in the query. For linked records, verify each referenced row has the same organization.
5. Inserts must derive `organization_id` exclusively from the verified server-side principal, never from request JSON; use the existing ID-generation convention only after inspecting the root website API.
6. Use soft deletion semantics: `properties.is_deleted/deleted_at`, `pfre_crm_leads.deleted_at`, contacts' established lifecycle semantics. No hard delete for business records.
7. Add negative tests using two organizations: tenant A cannot read, update, delete, link, export, count, or infer tenant B's records; cross-tenant foreign IDs must fail validation.
8. Only after adapter tests pass, connect the shared website identity middleware to a small read-only route group. Then add write routes one module at a time.
9. Audit root website consumers of `pfre_leads` and `pfre_crm_leads` before choosing any migration or endpoint consolidation.
10. Keep all work on the disposable Preview branch until reviewed. No production schema/data writes are authorized by this document.

## Exit criteria before route activation

- No business route uses the unscoped generic `BaseRepository`.
- No imported Laravel business migration is run against Neon.
- Every query and relationship check is tenant-scoped.
- Cross-tenant tests pass for all CRUD and indirect operations.
- IDs and column names match the inspected Neon schema.
- Root website lead APIs continue to pass regression tests.
- The Preview schema diff is reviewed and additive only.


## Root website API compatibility findings

A read-only source inspection of the current `main` branch (2026-11-19) adds another integration gate:

- `api/contacts.js` already resolves shared tenant context and scopes contact list/update/delete by `organization_id`. It intentionally routes production to the legacy contacts handler unless `PFRE_SAAS_TENANT_AUTH_ENABLED=true`. This conditional must be preserved until a separately approved production rollout.
- `api/add-property.js` verifies the signed website cookie but does not resolve an organization membership. Its PostgreSQL insert omits `organization_id`, and its conflict update is keyed by global property ID. That is incompatible with the inspected Neon `properties.organization_id NOT NULL` schema and is not multi-tenant safe.
- `api/properties.js` reads the property catalog without organization scope. This may be intentional for the public marketing catalog, but it must not be reused as an authenticated CRM inventory endpoint. The public listing contract needs an explicit publication/visibility policy before multiple organizations share the database.
- `api/post-project.js` calls `CREATE TABLE IF NOT EXISTS projects` with a legacy title/slug/developer/location schema, then inserts/updates without `organization_id`. Its public GET reads every project row. This does not match the inspected canonical `projects` schema (name/project_type/project_status and required organization UUID) and cannot safely be used as the SaaS project CRUD API.
- `js/api.js` currently exposes projects through `/data/projects.json` and property listing through the public `/api/properties` contract. Keep website marketing contracts stable while introducing separate authenticated, tenant-scoped CRM endpoints.

**Required before multi-tenant activation:** reconcile the project and property APIs through explicit, versioned adapters; resolve the organization from the signed session and active membership server-side; separate public published listings from private inventory; make organization ownership mandatory for writes; add cross-tenant tests; and preserve the existing production legacy path until the new implementation has been approved and validated. Do not enable `PFRE_SAAS_TENANT_AUTH_ENABLED` or alter production API routing as part of this documentation-only task.


## First adapter implementation (2026-11-19)

A first **read-only** adapter layer is now present under `backend/laravel/app/Repositories/Neon/`:

- `TenantContext` accepts only the server-side `website_tenant.organization_id` attribute and rejects missing or malformed UUID context.
- `TenantScopedReadRepository` applies `organization_id` to every list/find query, enforces a bounded result limit, and supports explicit soft-delete filtering.
- Dedicated read repositories exist for Projects, Project Buildings, Project Floors, Project Unit Configurations, Properties, Contacts and CRM Leads.
- Project → Buildings, Project → Unit Configurations, Building → Floors, and Lead → Activity lookups verify the parent is visible in the current organization and scope child queries by that same organization.
- Unit configuration reads additionally validate that referenced building/floor rows belong to the same organization and that the floor belongs to the selected building. This is important because the current database foreign keys are ID-only and do not enforce organization equality.
- Properties exclude `is_deleted = true`; CRM Leads exclude non-null `deleted_at`. Contacts with a deceased `life_status` remain visible for ownership/legal history.
- Feature tests cover missing tenant context, two-organization isolation for core entities, cross-tenant project/building/floor/unit references, soft-deleted records and lead activity isolation.

**Not yet done:** no write methods, public catalog changes, or production authentication activation have been added. The imported generic `BaseRepository` remains unsafe and must not be used by new Neon CRM endpoints. Read-only website-session controllers/routes are now implemented separately from the Sanctum group; see the route section below. The adapter and route test suite passed GitHub Actions run #189 on commit `ac740844b6eb2d237263dd8c1c23fc5acbcffc9d`.

**Relationship limitation remains:** there is still no verified direct property-to-project/building/unit-configuration relationship in the current Neon schema. The read adapters intentionally do not invent one. A separate relationship design and additive migration review is required before linking a specific resale/rental property to a project unit.


## Project–Property–Ownership schema gap and proposed design

A complete table inventory confirms no current property-to-project or property-to-contact ownership link exists. The normalized `contact_relationships` table is person-to-person; it must not be repurposed for property ownership. Added [docs/PFRE_PROJECT_PROPERTY_OWNERSHIP_SCHEMA_DESIGN.md](PFRE_PROJECT_PROPERTY_OWNERSHIP_SCHEMA_DESIGN.md) as a proposed additive design.

The design preserves optional project links for standalone listings, adds nullable project/building/floor/unit-configuration references to existing string-ID properties, and proposes a separate `property_contact_links` table for many-to-many ownership/tenant/landlord/seller/buyer relationships with effective dates and soft deletion. It includes organization-aware composite references and an explicit no-guess backfill policy. It is a design only; no schema change has been applied.


## Read-only website-session API layer (2026-11-19)

Added `RequireWebsitePermission` and registered the `website.permission` middleware alias. A separate `/api/website/v1` route group uses `website.tenant` plus the signed PFRE website session; it does not use Sanctum or the imported Laravel users table.

Read-only endpoints are permission-gated with the existing Preview permission keys:

- `real_estate_projects.view`: projects, buildings, floors and exact unit configurations.
- `sales.view`: properties.
- `contacts.view`: contacts.
- `crm.view`: CRM leads and lead activity.

Every endpoint uses the tenant-scoped adapters. Limits are bounded to 1–200 records. Cross-organization parent IDs return not-found/empty results rather than disclosing another tenant's records. No POST/PUT/PATCH/DELETE endpoints were added.

Sensitive fields are excluded from ordinary read responses: Contacts 360 reads omit `pan_number` and `raw_json`; CRM lead reads omit `legacy_payload`; lead activity reads omit `actor_email` and `event_data`. A separate identity-document authorization design is still required before exposing PAN/Aadhaar or other KYC records.

Feature tests cover the website permission middleware (unauthenticated, denied and allowed), tenant isolation, parent-child isolation, soft deletion, and sensitive-field exclusion. GitHub Actions run #189 passed PHP syntax, Laravel tests, frontend build, isolated PostgreSQL migration validation and route listing. This is CI validation only; it does not prove the live Neon Preview database has been connected or migrated.


## Preview relationship preflight and migration draft

Read-only checks on `br-jolly-morning-bev7eorj` found 0 projects, 0 buildings, 0 floors, 0 unit configurations, 2 properties and 5 contacts. Parent-integrity queries for the existing project/building/floor/configuration hierarchy returned zero invalid rows; those checks are necessarily limited because the hierarchy tables are empty on this Preview clone.

The proposed additive SQL is drafted at `database/neon/preview-only/001_project_property_ownership.sql`. It is outside Laravel's auto-run migration directory, has not been executed, and must be reviewed before any Preview application. No property/project/owner links have been backfilled.


## Ownership SQL isolated CI verification (2026-11-19)

GitHub Actions run #202 passed on commit `55c12d05f4d615e7a136c90a59142482df450ecf`. The workflow now executes the Preview-only ownership SQL against synthetic canonical-schema PostgreSQL fixtures, applies it twice to verify idempotence, inserts one property/contact ownership link and asserts that the active link exists. The Laravel source job also passed PHP syntax, all feature tests and the Vite production build; the PostgreSQL job passed the Laravel migration checks, the existing unit-configuration SQL test and route listing.

This validates SQL syntax and the modeled constraints against the fixture schema only. It does **not** execute the SQL on Neon, confirm every live Neon column/type, migrate the Preview branch, or authorize production changes. The disposable Neon Preview branch remains read-only and the SQL still requires a separate reviewed approval before application.


## Ownership integrity negative-test verification (2026-11-19)

GitHub Actions run #206 passed on commit `08fb46474bd166cfcfedf55a75d0314588c8f78a`. The isolated PostgreSQL fixture now verifies additional failure and lifecycle cases:

- A property/contact ownership link that crosses organization boundaries is rejected by the composite foreign-key constraints.
- An ownership percentage of 150 is rejected by the database check constraint.
- Soft-deleting an ownership link preserves the historical row while the active-link query returns zero rows.

Both workflow jobs passed: Laravel source validation (Composer, PHP syntax, Laravel tests and Vite build) and PostgreSQL validation (Laravel migrations, unit-configuration SQL, ownership SQL applied twice, and ownership integrity/lifecycle assertions).

This remains synthetic isolated PostgreSQL validation. It does not apply or verify the SQL against Neon. The disposable Preview branch is still unchanged and requires separate explicit approval before migration.
