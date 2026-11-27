# Neon Preview schema reconciliation and Laravel integration gate

**Status:** Verified by read-only schema inspection on 2026-11-19  
**Source:** Neon project `nameless-morning-40071811`, primary branch `production`, database `neondb`  
**Disposable Preview branch:** `pfre-unified-preview-2026-11-19` (`br-jolly-morning-bev7eorj`), cloned from production and confirmed ready  
**Git branch:** `consolidate-pfre-omni`  
**Decision:** Do not run the imported Laravel migration set against this database.

## Executive finding

The production parent database and its newly created disposable Preview clone already contain the PFRE website's organization-aware PostgreSQL schema. The initial schema inspection was read-only on the primary production branch; a separate Neon Preview branch was then created from that parent and its table inventory was independently checked. All integration experiments must use the disposable Preview branch. It is not an empty database and it is not a separate `pfre_omni` schema. The imported Laravel application currently describes a different relational model. Applying its migration set directly would collide with existing tables and create duplicate identity/business entities.

This is an integration blocker, not a missing-database problem. The correct next step is schema reconciliation and explicit adapters, not creating a second CRM database.

## Verified shared identity schema

The following tables exist in `public`:

- `app_users` — UUID primary key; unique normalized email; status values pending/active/suspended/closed.
- `organizations` — UUID primary key; unique slug; organization status and locale defaults.
- `organization_memberships` — UUID primary key; organization UUID + user UUID; membership status; unique organization/user pair.
- `membership_roles` — membership-to-role assignment, constrained by organization.
- `roles` — UUID primary key, organization-scoped role key.
- `permissions` and `role_permissions` — shared permission catalogue and role grants.
- `organization_modules` and `platform_modules` — organization module entitlements.

The existing root website session resolver reads the signed `__Host-pfre_session` cookie, resolves the active account by normalized email, and requires one active organization membership. If more than one active membership exists, it returns an organization-selection conflict. Laravel must preserve this ambiguity rule; it must not silently choose the first membership.

## Verified business schema already in Neon

The following existing tables include a non-null `organization_id` UUID foreign key to `organizations(id)`:

- `projects`
- `properties`
- `contacts`
- `pfre_crm_leads`
- `pfre_leads`
- `pfre_team_members`
- `branches`

The current website schema has richer domain fields than the imported Laravel definitions. Examples:

- `projects.id` is `varchar`, not Laravel's auto-incrementing bigint. It stores project type, RERA ID, society/building defaults and structured location fields.
- `properties.id` is `varchar`, not bigint. It stores intent, BHK, price display/numeric, multiple area measures, property/rental classifications and many amenities.
- `contacts.id` is `varchar`, with normalized contact fields plus linked tables for names, phone numbers, email addresses, identity documents, relationships, adoptions and addresses.
- The two existing lead tables are `pfre_crm_leads` and `pfre_leads`; neither is the imported Laravel `leads` schema.

The existing schema also includes the detailed project/building/floor/unit-configuration tables. Do not replace them with the smaller imported Laravel `projects` / `properties` tables.

## Concrete migration conflicts

The current imported Laravel migration set contains these incompatible assumptions:

| Laravel migration/model assumption | Existing Neon state | Required resolution |
|---|---|---|
| Create `users` with bigint ID, password and local RBAC | `app_users` is the shared UUID identity; `users` is absent | Implement a deliberate identity adapter; do not create a second login authority |
| Create `projects` with bigint ID and limited fields | `projects` already exists with varchar ID and organization ownership | Adapt Laravel repository/model to the existing schema |
| Create `properties` with bigint ID and project FK | `properties` already exists with varchar ID and a different field model | Adapt; preserve existing data and property semantics |
| Create a generic `leads` table | Existing lead entities are `pfre_crm_leads` and `pfre_leads` | Map deliberately; do not create a parallel lead source |
| Create `e_registrations` | Table is absent in inspected Neon inventory | Add only after organization ownership, property linkage, access policy and storage design are approved |
| Use local Laravel `roles`, `permissions`, `user_roles` | Shared organization-scoped RBAC already exists | Resolve permissions from shared membership/role tables |

The Neon inventory did not show a Laravel `migrations` table. Do not infer that the Laravel migrations have ever run against this branch.

## Required implementation sequence

### 1. Shared session and identity adapter

- Verify the existing website HMAC session using the same cookie name, base64url payload format, HMAC-SHA256 and `SESSION_SECRET` contract.
- Resolve `app_users` by normalized email and require `status = 'active'`.
- Resolve exactly one active membership joined to an active organization; return a conflict if multiple memberships exist until an explicit organization-selection flow is available.
- Resolve role and permission grants through `membership_roles`, `roles`, `role_permissions`, `permissions`, and enabled `organization_modules`.
- Expose immutable `user_id`, `membership_id`, and `organization_id` to Laravel request context, plus a Laravel request principal that resolves `request->user()` and checks permissions from the shared membership role grants.
- Never accept `organization_id`, user ID, role, or permission claims from request bodies or query strings.
- Do not match accounts by email alone to create or merge legacy users. Any legacy-user mapping needs an explicit, auditable account-linking process.

### 2. Tenant-safe data access

- Use the canonical UUID `organization_id` on every tenant-owned query, insert, update, and delete.
- Add organization-scoped composite foreign keys where related records must belong to the same organization.
- Ensure relationship lookups include both record ID and organization ID.
- Add negative tests proving that a user from organization A cannot read, update, delete, export or infer records from organization B.
- Preserve soft-delete and audit requirements; no hard deletes for business records by default.

### 3. Reconcile each Laravel module

- Projects, properties, contacts and leads must use the existing website tables and IDs.
- Do not register e-Registration routes until a tenant-scoped schema, property linkage, approval workflow, encrypted KYC handling and private document storage are implemented and tested.
- Keep the legacy Laravel module migrations isolated from the production Neon connection until every migration has an explicit compatibility decision.

### 4. Preview validation and release gate

- Use the existing disposable Neon Preview branch `pfre-unified-preview-2026-11-19` (`br-jolly-morning-bev7eorj`) for integration testing. It is ready and cloned from the production parent.
- Run schema-diff checks before and after every migration.
- Verify record counts, key relationships, organization ownership and representative read/write workflows.
- Run the complete Laravel and website test suites, including cross-tenant authorization tests.
- Keep PR #4 in draft until these gates pass. Do not merge or deploy production as part of this work.

## Acceptance criteria

- One canonical identity and membership authority.
- No duplicate user, organization, project, property, contact or lead records created by framework migrations.
- Every tenant-owned operation is scoped by the authenticated organization.
- Cross-tenant negative tests pass.
- Existing PFRE data and IDs remain unchanged.
- New modules are additive, organization-scoped and covered by migrations and tests.
- Production remains untouched until the owner-reviewed release gate.

## Verification boundary

The production-parent schema inspection and Preview-branch table inventory were read-only. The Preview branch was created successfully and is ready; no Laravel migrations, schema changes, record writes, or data migrations have been executed on it. The Laravel shared-session middleware and request-principal adapter are implemented and covered by feature tests in CI, but they are not yet attached to business routes. Tenant-scoped repositories and data migrations are not implemented.


## Live Preview verification update (2026-11-21)

A fresh read-only inspection of the disposable Preview branch `br-jolly-morning-bev7eorj` confirms the following current state:

| Table | Rows |
|---|---:|
| projects | 5 |
| properties | 2 |
| project_buildings | 0 |
| project_floors | 0 |
| project_unit_configurations | 0 |
| property_contact_links | 0 |

The five project catalogue records were imported separately into Preview. The two existing test properties were preserved. No building, floor, unit-configuration or ownership-link records were fabricated.

The Preview database now contains the additive project/property relationship columns on `properties` (`project_id`, `building_id`, `floor_id`, `unit_configuration_id`, `flat_number`) and the `property_contact_links` table. A fresh catalog query confirms the expected organization-aware project/building/floor/configuration/property/contact constraints and ownership/date checks are present and validated (`convalidated = true`). The Preview schema therefore reflects application of the SQL draft in `database/neon/preview-only/001_project_property_ownership.sql`; this supersedes the earlier 2026-11-19 verification boundary above.

The `migrations` table is still absent in this database. The older Laravel migrations remain incompatible with the canonical Neon schema and must not be run as a batch. The additive SQL draft is a manually managed Preview-only change, not a Laravel migration ledger entry. A tracked migration/baseline strategy is still required before schema changes can be safely automated.

No production branch or production data was modified by this verification.


## Project structure write API implementation update (2026-11-21)

The Laravel Preview branch now contains a tenant-scoped write controller and routes for:

- Create/update project buildings.
- Create/update building floors.
- Create/update project unit configurations.

The routes use the existing shared website session middleware and require `real_estate_projects.manage`. Read routes remain gated by `real_estate_projects.view`. The controller derives `organization_id` from the authenticated tenant context; it does not accept an organization ID from the client. Parent lookups verify that the selected project, building and floor belong to the active organization and that a floor belongs to the selected building. Numeric area/price bounds and enumerated status values are validated against the live Preview schema.

These endpoints do not implement deletion because the current hierarchy tables do not have a soft-delete lifecycle. No hard-delete endpoint was added. They also do not yet implement a durable audit-event write for each mutation, nor is a management UI connected. Treat these write endpoints as Preview implementation work, not production-ready functionality, until audit logging and end-to-end authenticated API tests are complete.

Files added/changed:
- `backend/laravel/app/Http/Controllers/Api/Website/ProjectStructureController.php`
- `backend/laravel/routes/api.php`
- `backend/laravel/tests/Feature/ProjectStructureApiRouteTest.php`

The route test asserts that each write route requires tenant middleware and the project-management permission. No automated workflow run was returned for the latest commit during this session, so PHP test execution and runtime behavior are not yet independently confirmed. Vercel Preview build status is being checked separately. Production has not been merged or modified.

## Tenant audit implementation update (2026-11-21)

The project-structure write API now uses a tenant-aware audit event store.

- Added idempotent Preview-only SQL at `database/neon/preview-only/002_website_audit_events.sql`.
- Applied the additive table and three indexes to Neon Preview branch `br-jolly-morning-bev7eorj`, database `neondb`, schema `public`.
- Read-only verification confirms the table, indexes and organization/user/membership foreign keys exist. The table currently contains **0 rows**; no audit test or business rows were inserted into Neon Preview.
- `AuditMiddleware` wraps website-session API mutations in a database transaction. The business mutation and its audit event commit or roll back together.
- Audit metadata intentionally excludes request bodies and query strings. It records tenant/user/membership attribution, method, path, route, status, request correlation ID, IP and user-agent metadata.
- Legacy Laravel audit calls remain compatible; if the legacy `audit_logs` table is absent from the canonical Neon schema, the legacy audit call writes a warning rather than breaking the request.
- CI now validates the new SQL twice against an isolated PostgreSQL fixture and tests audit-event tenant attribution. The latest source test run passed **45 tests (188 assertions; 2 existing warnings)**. Render container build and the complete workflow are still being checked.

The Render service has auto-deploy disabled. This code is not yet running on Render; manually redeploy the Preview service only after the latest CI run is fully successful. No Production branch, Production deployment, or Production data was modified.


## Four 360° Preview re-audit (2026-11-27)

A fresh read-only inspection of the same Preview branch `br-jolly-morning-bev7eorj` confirms the earlier Project–Property–Ownership SQL is now reflected in the schema. Latest observed counts: 6 contacts, 6 projects, 2 properties, 2 project buildings, 4 unit configurations, 0 floors, 0 land parcels and 0 property-contact links. This supersedes the 2026-11-21 row counts above.

The current table inventory also confirms normalized Contact name/phone/email/identity/address/family tables, tenant `branches`, and `website_audit_events`. It does **not** include a dedicated business-company master or `project_phases`. `organizations` remains the SaaS tenant table and must not be used as the Company 360° legal-entity table. Project promoter remains a text `developer_name` field. Contact phone/email child rows remain organization-scoped, so the approved global reusable phone/email assignment model is not yet implemented.

See `docs/architecture/PFRE_FOUR_360_PREVIEW_SCHEMA_AUDIT.md` for the exact column/constraint findings and delivery gaps. This audit is Preview-only and does not prove Production has the same schema.
