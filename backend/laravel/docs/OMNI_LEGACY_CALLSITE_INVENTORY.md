# Omni 360° Legacy Call-Site Inventory — 11 December 2026

## Scope and evidence

This inventory was prepared from the Laravel route, controller, service, repository and view files on `omni-schema-contract-2026-12-11`. It records directly observed references and separates confirmed runtime route wiring from legacy classes whose runtime use has not yet been proven.

No database changes or production deployment were made.

## Confirmed reachable web/API paths

| Entry point | Controller / service | Current persistence | Status |
|---|---|---|---|
| `POST /crm/leads` | `LeadController::store` | Direct insert into tenant-scoped `pfre_crm_leads` | Canonical table, but duplicates write logic in API controller. |
| `POST /api/website/v1/crm/leads` | `CrmLeadController::store` | Direct insert into tenant-scoped `pfre_crm_leads` plus activity event | Canonical table; stronger activity logging; should become shared write service. |
| `GET /api/website/v1/crm/leads` and detail/activity routes | `TenantReadController` + `CrmLeadRepository` | `pfre_crm_leads`, `pfre_crm_lead_activity` | Canonical tenant-scoped read repository. |
| `GET /api/website/v1/contacts` and detail | `TenantReadController` + `ContactRepository` | `contacts` | Canonical tenant-scoped read repository; safe field allowlist. |
| `GET /hr/employees` | `EmployeeController` → `EmployeeService` → `TeamMemberRepository` | `pfre_team_members` | Migrated read path; CI passed. |
| `GET /inventory/properties`, `POST /inventory/properties` | `PropertyController` | Requires follow-up source review | Must confirm both reads and writes use canonical property/project rules before changes. |
| `GET /crm/leave-and-license` web view | Blade view | API workflow is separately implemented in `LeaveLicenseController` | Review frontend/API integration and avoid a parallel legacy Lease model. |
| Website task routes | `TaskController` → `TaskService` → `TaskRepository` | Legacy `tasks` table | No organization_id/tenant scoping was established in this inventory; block cross-tenant use until verified. |

## Legacy classes confirmed to target incompatible tables

| Class | Target | Finding | Disposition |
|---|---|---|---|
| `App\\Repositories\\Crm\\LeadRepository` | `leads` | Does not match canonical `pfre_crm_leads`; assignment logic reads legacy `employees`. | Legacy-only; do not wire into live tenant workflow. |
| `App\\Services\\Crm\\LeadService` | Through LeadRepository | Assumes integer lead IDs and legacy assignment fields. | Do not connect to canonical lead controller without redesign. |
| `App\\Repositories\\Crm\\ClientRepository` | `clients` | No canonical `clients` table; includes unsafe `created_by = 1` fallback. | Replace with Contact 360° commands/roles before any new use. |
| `App\\Repositories\\Crm\\TaskRepository` | `tasks` | Legacy table and generic repository; tenant guarantees not established. | Isolate pending task schema and access-control audit. |
| `App\\Repositories\\Hrms\\EmployeeRepository` | Legacy employee table | No longer used by EmployeeService after this branch's migration. | Retire only after complete reference search and CI verification. |

## CRM Lead write-path reconciliation

Two confirmed live controllers write to the same canonical `pfre_crm_leads` table. Their validation and mapping are not identical:

- Web form accepts numeric `budget_min` / `budget_max`, maps them to the canonical text `budget`, and writes `preferred_location` to `locality`.
- API accepts `budget` and `locality` directly and supports follow-up date/time.
- API records `pfre_crm_lead_activity` for create/update. Web form does not currently create the same activity event.
- Both correctly derive `organization_id` from the authenticated tenant context rather than browser input.

Next change should extract a tenant-aware Lead command/write service with explicit input DTOs for web and API, normalize budget/locality/follow-up fields, and write the lead plus activity event in one transaction. Preserve each endpoint's external request/response contract. Do not route through the old `LeadRepository`.

## CRM Lead shared write service — implemented on this feature branch

The web lead form and API now call `App\\Services\\Crm\\CrmLeadWriteService` for create, update and archive operations. The service:
- derives tenant scope only from the injected `TenantContext`;
- writes to `pfre_crm_leads` and records activity in `pfre_crm_lead_activity` in the same transaction;
- normalizes web-form budget bounds and locality before calling the service, preserving the web form's request contract;
- preserves API validation and response envelopes;
- normalizes follow-up instants to UTC while retaining the Asia/Kolkata calendar date;
- locks the tenant-scoped lead row before update/archive and preserves soft-delete behavior.

A regression test now verifies that the web lead form uses the shared writer and creates an activity record. Existing API tests continue to cover create/update/archive, tenant isolation, follow-up time conversion and private legacy-payload field filtering.

This is an application write-path consolidation only; it does not alter the canonical database schema or migrate historical rows.

## Project → Property inherited location — implemented on this feature branch

The canonical `PropertyRepository` now returns Project 360-derived location fields using organization-matched correlated lookups. Project values take precedence over any stale property-level copied values. The property inventory now reads through that repository and displays the effective district, taluka and village; the website API property list/detail also uses the same repository and receives the additional effective location fields.

The unit-specific property address remains separate from the parent project's full address. No duplicate administrative location values are written during this read-path change.

Regression coverage verifies:
- Project district/taluka/village/locality override stale property copies.
- Project PIN and full address are exposed as inherited project fields.
- A same-ID project in another organization is never joined into the property response.
- Existing property tenant isolation and soft-delete behavior remain intact.

The first test iteration exposed incomplete SQLite fixtures. Those fixtures were aligned with the actual canonical Preview schema, and the corrected current-head test suite passed. The property create action also enforces a same-organization parent Project and stores only the unit-specific address; a regression test now covers the parent link, project locality, and cross-tenant project rejection.

## Leave & License portal district routing — corrected on this feature branch

The agreement workflow derives its district from the linked property's parent Project 360 record. The IGR portal selector now routes Mumbai City, Mumbai Suburban, Pune and Pune District to portal 2.0; all other validated Maharashtra districts remain on portal 1.9. Both Pune labels are accepted to preserve compatibility with existing records while supporting the explicit district label. The selector trims whitespace and compares case-insensitively. A focused unit test covers the supported districts and a legacy-portal district.

The portal selector is guidance metadata only; it does not submit agreements to either government portal or claim that registration is complete. The agreement remains governed by its explicit workflow status and government registration evidence.

## Task module audit — legacy code is not route-wired

The current Laravel `routes/web.php` and `routes/api.php` do not register the legacy `Crm\\TaskController` or any task endpoints. The legacy controller, request, service and repository still reference incompatible tables/columns:
- `TaskRepository` targets `tasks`, with fields such as `due_date`, `assigned_by`, `lead_id`, `property_id`, `reminder_sent` and `completed_at`.
- `StoreTaskRequest` validates foreign keys against legacy `employees`, `leads` and `properties`.
- The April 2026 migration creates a legacy `tasks` table with `due_at`, `users` assignment and enum values that differ from both the repository and request.
- The inspected canonical Neon Preview has no `tasks` or `pfre_crm_tasks` table. It does have `pfre_crm_lead_activity`, which is an audit timeline, not a task store.

Disposition: keep the legacy task endpoints unwired. Do not run the old migration against a canonical database, do not create a shadow `tasks` table, and do not attach tasks to the legacy lead/property tables. A tenant-scoped Omni Task 360 proposal is recorded in `OMNI_TASK_360_DESIGN.md`. It specifies an organization-owned task aggregate, membership/team assignment model, entity links to canonical contacts/leads/projects/properties, permission matrix, reminder/outbox semantics and lifecycle audit. It remains design-only pending review and disposable-branch migration tests.

## Contact 360° write commands — implemented on this feature branch

The API ContactController now delegates create, update and archive commands to `App\\Services\\Contacts\\ContactWriteService`. The service:
- derives organization scope from authenticated `TenantContext` only;
- writes the canonical `contacts` aggregate and normalized primary/WhatsApp phone and primary email rows transactionally;
- records internal `contact_timeline_events` for create, update and archive;
- checks assigned team members against the same organization;
- detects duplicate candidates using both legacy contact columns and normalized phone/email tables; requires explicit confirmation to create a separate matching record and never auto-merges;
- retains channel history when primary contact channels change;
- keeps PAN and raw JSON out of ordinary ContactRepository/API reads;
- exposes a tenant-scoped Contact 360 timeline endpoint that returns internal events only; restricted/customer-visible event streams remain outside this permission boundary;
- preserves deceased contacts as active historical records; archiving is a separate soft-delete operation.

Regression tests cover channel normalization, duplicate confirmation, normalized-only duplicate matches, lifecycle handling, tenant isolation, team assignment isolation, and timeline tenant/visibility isolation. This is an application write-path change; it does not migrate historical contacts or modify the database schema.

Before expanding Contact import and identity/name/address workflows:
- use organization ID from authenticated TenantContext only;
- model person/company identity separately from contact roles and relationship links;
- preserve multiple phone/email/name/address values using normalized extension tables;
- prevent duplicate contacts by controlled matching, not phone-only destructive merges;
- preserve source/provenance and import history;
- keep PAN and identity documents out of ordinary list/detail payloads;
- preserve deceased/closed lifecycle records for ownership/legal history;
- do not create a parallel `clients` table.

## Next task order

1. Extract shared tenant-scoped Lead write service for web and API endpoints, including activity logging and regression tests.
2. Expand Contact 360° import and identity/name/address workflows only after provenance, privacy and matching rules are documented and tested.
3. Review `OMNI_TASK_360_DESIGN.md`, then implement only after permission, assignment and reminder semantics are approved; keep legacy task classes and the April 2026 migration isolated.
4. Complete PropertyController read/write review, especially Project → Property inherited location fields and project/building/floor consistency; keep the Leave & License portal district routing covered by regression tests.
5. Search all Laravel source, Blade, JS, scheduled jobs and command handlers for remaining references to legacy `leads`, `clients`, `employees`, `invoices`, `leases` and `tasks`.
6. Remove legacy repositories/models only after reference inventory, data reconciliation, regression tests and deployment evidence are complete.

## CI evidence for current feature branch

- PFRE Laravel CI run 840: success, including Laravel source validation, PostgreSQL migration validation and Render preview container build.
- Laravel backend tests run 214: success.
- Earlier run 837 failed because its pull-request merge ref contained a stale test version; the current branch head's subsequent CI run passed.

## Release safety

This inventory does not authorize production migration, schema mutation, or removal of legacy tables. All subsequent write-path changes must be additive, tenant-isolated, tested against Preview and reviewed before merge.
