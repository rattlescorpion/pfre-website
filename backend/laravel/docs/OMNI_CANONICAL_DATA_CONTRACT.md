# Omni 360° Canonical Data Contract (Preview Audit — 11 December 2026)

## Status and scope

This document records a read-only audit of the deployed Laravel source on branch `consolidate-pfre-omni` and the Neon Preview branch `br-jolly-morning-bev7eorj` in project `nameless-morning-40071811`.

No database rows, schema objects, migrations, production resources, or deployment settings were changed during this audit. This document is an implementation contract and migration gate, not an assertion that the refactor is complete.

## System of record

The canonical persistence layer is the organization-scoped PostgreSQL schema in Neon. Laravel Eloquent models and the older April 2026 migrations must not be treated as authoritative where they conflict with this schema.

The deployed web routes already use direct, organization-scoped queries for the main website CRM lead and property flows. The newer `App\\Repositories\\Neon\\*` read repositories also use organization scoping. Legacy generic repositories and old Eloquent models still target tables/columns that do not match the canonical Preview schema.

## Canonical entity map

| Domain concept | Canonical table(s) | Rule |
|---|---|---|
| Tenant / business account | `organizations` | Tenant root; all business records belong to an organization. |
| User membership | `organization_memberships`, `membership_roles`, `app_users` | Authentication identity and organization membership are distinct from employee/team records. |
| Company 360° | `companies`, `company_registrations`, `branches`, `company_branch_links`, `communication_endpoints`, `company_endpoint_assignments` | Keep legal entity, branch and communication endpoint as separate concepts. |
| Contact 360° | `contacts` plus `contact_names`, `contact_phone_numbers`, `contact_email_addresses`, `contact_relationships`, `contact_company_links`, `contact_employment_links`, `contact_address_links`, `contact_identity_documents` and related contact tables | One canonical contact identity; multiple names, channels, addresses, relationships and protected identity documents are normalized. Do not create a parallel `clients` master. |
| Lead / opportunity intake | `pfre_crm_leads`, `pfre_crm_lead_activity` | Current Laravel website lead creation and Neon CRM repository use `pfre_crm_leads`. Preserve original legacy source data until reconciliation is proven. |
| Legacy lead intake | `pfre_leads` | Legacy/parallel table; do not write new records here until its ownership and historical records are reconciled. |
| Team / employee directory | `pfre_team_members`, `pfre_team_member_accounts` | Team profile is not the login account. Organization scoping is mandatory. |
| Project 360° | `projects`, `project_address_links`, `project_company_links`, `project_phases`, `project_phase_approvals`, `project_phase_professional_links`, redevelopment tables | Project is the parent real-estate development entity. |
| Buildings / floors / configurations | `project_buildings`, `project_floors`, `project_unit_configurations` | Building and floor are reusable structured children of a project; unit configurations describe the project's available inventory mix. |
| Property 360° / inventory | `properties`, `property_address_links`, `property_contact_links`, `property_area_measurements`, `property_timeline_events`, `property_publication_events` | A property belongs to an organization and may belong to a project/building/floor/configuration. |
| Leave & License | `leave_license_agreements`, `leave_license_parties`, `leave_license_documents`, `leave_license_events`, `leave_license_payments` | Agreement is a distinct workflow aggregate linked to a canonical property and organization. |
| Finance / invoices | No canonical `invoices` table was present in the inspected Preview schema | Design a tenant-scoped finance model before enabling invoice writes. Do not repurpose the legacy invoice migration. |

## Required invariants

1. Every tenant-owned record is filtered and written using the authenticated `organization_id`; never trust an organization ID supplied by a browser request.
2. Cross-tenant relationships must be enforced by composite foreign keys or equivalent validated transactional logic, not only by application-side ID checks.
3. `contacts` is the person/business-contact identity master. Buyer, seller, landlord, tenant, agent, employee, professional and family roles are relationship/role attributes, not separate copies of the same person.
4. A team member and a login user are distinct. Assignment references must resolve to a team member within the same organization; login authorization is checked separately.
5. A property belongs to a project when `project_id` is set. Project address/location is authoritative for inherited fields (district, taluka, village, locality, city, state, PIN and full address). Property screens should display project values by joining/loading the parent project; property-specific overrides must be explicit and must not silently fork the project's master address.
6. Building, floor and unit-configuration references must all match the same organization and project. The existing Preview schema has composite constraints for these relationships.
7. Deletion is soft-delete/lifecycle-aware. Deceased contacts remain available for legal and ownership history; `life_status` is not a deletion flag.
8. PAN, Aadhaar, passport, identity-document payloads and raw import payloads are sensitive. They must not be exposed through general Contact 360° list/detail repositories. Use the authorized identity-document subsystem and access audit trail.
9. Imports and cross-channel synchronization remain controlled. Preserve source identity, field provenance, import batch and audit history; do not overwrite a verified value with an unverified source automatically.
10. Currency, monetary amounts, timestamps and date-only fields must retain explicit types and organization timezone/currency semantics.

## Confirmed drift / defects to resolve

### A. Two lead tables

- `pfre_crm_leads` has nullable email, intent/stage checks, `deleted_at`, `legacy_payload`, `organization_id`, and follow-up notification fields.
- `pfre_leads` has a separate schema, boolean `is_deleted`, non-null legacy defaults, `assigned_to`, and its own organization foreign key.
- Website `LeadController`, `CrmLeadController`, and `CrmLeadRepository` use `pfre_crm_leads`.

Decision: `pfre_crm_leads` is the write/read target for new CRM lead workflows. `pfre_leads` is legacy-only pending a source-to-target reconciliation, duplicate policy, and signed-off record-count/ID comparison. Do not drop or bulk-copy either table in this phase.

### B. Contacts versus legacy clients

- Preview has `contacts` and normalized contact extension tables; no `clients` table was present.
- Legacy `Client` model and `ClientRepository` target `clients`; the repository also supplies a hard-coded `created_by = 1` fallback.
- The Neon Contact repository deliberately omits PAN and raw JSON.

Decision: route new client/customer/owner/tenant/agent person records through Contact 360° and role/link tables. Remove the hard-coded user fallback when the legacy repository is retired. Do not create a new `clients` master.

### C. Legacy Eloquent models and repositories

The April 2026 bootstrap migrations define older `projects`, `properties`, `leads`, `employees`, and `invoices` structures. Those definitions differ materially from the deployed Preview schema.

Examples:
- Legacy `Lead` model expects `lead_no`, `temperature`, `next_followup_at`, etc.; canonical lead storage is `pfre_crm_leads` with `name`, `phone`, `stage`, `follow_up_at`, etc.
- Legacy `Property` model expects `prop_no`, `asking_price`, `owner_client_id`, etc.; canonical property storage uses `title`, `price_display`, `property_type`, `project_id`, organization-scoped links and other normalized fields.
- Legacy `Employee` model and `EmployeeRepository` expect incompatible employee table names/columns; canonical team directory is `pfre_team_members`.
- Legacy `ClientRepository` targets absent `clients`.
- Legacy `Lease` model targets a lease workflow that is not the canonical Leave & License aggregate.

Decision: migrate each live controller/service to canonical repositories in small vertical slices. Do not mass-edit models or globally rename tables before checking every route, service, job, view and test reference.

### D. Invoice / Finance

- The inspected Preview schema did not contain `public.invoices`.
- The legacy April 2026 invoice migration incorrectly constrains `client_id` to `leads`, while the legacy Invoice model expects a Client relationship.
- The Invoice model also expects deal, lease, journal and fiscal-year relationships whose canonical ownership must be decided.

Decision: define an organization-scoped finance aggregate with invoice parties linked to Contact 360°, optional deal/agreement/property references, immutable invoice numbering, line items, tax breakdown, payment allocations, credit notes, journal posting and audit events. No invoice writes until its schema, tax rules and accounting invariants are approved and tested.

### E. Team member key uniqueness

Preview currently has a global unique constraint on `pfre_team_members.employee_code`, although the table is organization-scoped.

Decision: desired uniqueness is `(organization_id, employee_code)`, but changing the constraint requires a duplicate scan and an additive migration. Do not drop the global constraint until duplicate codes across organizations and all dependent references are checked.

### F. Migration history / fresh-install safety

The inspected Preview database did not expose `public.migrations`. The repository contains legacy April 2026 migrations that conflict with the live canonical schema. Therefore a normal fresh Laravel migration run cannot be assumed to reproduce the deployed Preview database.

Decision: establish a single reproducible baseline and migration ledger in a disposable Neon branch before attempting a reset, replay, or production migration. Never run `migrate:fresh`, `db:wipe`, destructive rollback, or a legacy create-table migration against Preview/Production as a shortcut.

## Route and call-site inventory

The registered route declarations were inspected in `routes/web.php` and `routes/api.php`.

### Registered paths already using canonical tables

| Route group | Active handler | Canonical persistence |
|---|---|---|
| Web CRM lead create/store | `LeadController` | `pfre_crm_leads` |
| API CRM lead list/detail/create/update/delete/activity | `TenantReadController` / `CrmLeadController` | `pfre_crm_leads`, `pfre_crm_lead_activity` |
| Web property inventory list/create/store | `PropertyController` | `properties`, `projects` |
| API projects/buildings/floors/configurations | `TenantReadController` / `ProjectStructureController` | `projects`, `project_buildings`, `project_floors`, `project_unit_configurations` |
| API property and contact reads | `TenantReadController` | `properties`, `contacts` via tenant-scoped Neon repositories |
| API property/contact ownership links | `PropertyOwnershipController` | `property_contact_links`, `properties`, `contacts` |
| API Leave & License | `LeaveLicenseController` | `leave_license_agreements`, parties, payments and documents/events |
| Web HRMS directory | `EmployeeController` → `EmployeeService` | `pfre_team_members` through `TeamMemberRepository` on this feature branch |

### Legacy paths requiring a second-pass usage audit

- `LeadService` / generic `LeadRepository` still target the legacy `leads` table; the registered website/API lead routes do not use them.
- `PropertyService` / generic `PropertyRepository` retain old property field allowlists; the registered web property routes use `PropertyController` directly.
- `TaskController` / `TaskService` / `TaskRepository` target `tasks`; no task route is declared in the inspected web/API route files.
- `InventoryController` / `InventoryService` / `InventoryRepository` target `inventory_items`; no inventory-items route is declared in the inspected web/API route files.
- `ClientRepository` targets absent `clients`; no registered route in the inspected route files calls it.
- `EmployeeRepository` targets legacy `employees`; the registered HRMS directory no longer uses it after this branch's read-path migration.
- `LeadRepository::getNextAgentInQueue()` still queries legacy `employees`; it must not be used for canonical team assignment.

Absence from `routes/web.php` and `routes/api.php` does not prove a class is unused: scheduled commands, event listeners, jobs, service-container bindings, tests, views or external callers may still reference it. Do not delete or disable these classes until those references are checked.

## Implementation progress

### HRMS directory read path — implemented on this feature branch

The authenticated HRMS employee directory previously called the generic `EmployeeRepository`, which queried a legacy `employees` table and did not apply tenant scoping. Preview instead has `pfre_team_members`.

This feature branch now:
- adds `TeamMemberRepository`, extending the existing organization-scoped Neon read repository;
- selects only directory-safe fields and excludes account/identity data;
- updates `EmployeeService` to use the canonical repository;
- updates the HRMS view to render `employee_code` and `full_name` from the canonical schema;
- adds tests for organization isolation, field allowlisting and active sales-agent filtering.

This is a read-path migration only. Employee creation, status mutation, payroll and HR identity workflows remain out of scope and must be designed separately. The old generic EmployeeRepository remains present until all its call sites are inventoried.

## Implementation order

1. Freeze this contract and capture the current Preview schema as a versioned baseline.
2. Inventory every route, controller, service, job, command, view and test that references legacy models/tables.
3. Make `pfre_crm_leads` the sole new-write path; build a dry-run reconciliation report for `pfre_leads`; preserve all IDs and audit history.
4. Replace `ClientRepository` usage with Contact 360° repositories and explicit contact roles/links. Keep identity fields behind authorized access controls.
5. Replace legacy Property/Project paths with the existing organization-scoped project/property repositories and controllers. Enforce project-derived location display.
6. Reconcile team assignment with `pfre_team_members` and `pfre_team_member_accounts`; fix employee-code uniqueness only after duplicate analysis.
7. Design and test Finance/Invoice schema as a separate additive module.
8. Reconcile Leave & License models/controllers to the existing agreement/party/document/payment/event aggregate.
9. Add tenant-isolation, cross-tenant-FK, soft-delete, lifecycle, import-provenance, and regression tests.
10. Run the full test suite and migration rehearsal on a disposable Preview child branch; compare schema and data checksums.
11. Submit a reviewed PR. Production migration remains a separately approved release step.

## Release gate

No schema migration or Production deployment is authorized by this audit document. Release requires:
- a complete call-site inventory;
- additive migration(s) tested against a disposable branch;
- duplicate/orphan checks returning zero unresolved violations;
- preserved source IDs and import/audit provenance;
- automated tenant-isolation and regression tests passing;
- rollback/recovery rehearsal;
- explicit confirmation that Production is the intended target.

## Immediate next engineering task

Complete the route/service/job/view call-site inventory for remaining legacy model/repository paths. Then migrate CRM leads and Contacts one module at a time, without changing the existing canonical Preview tables. HRMS directory read-path changes on this branch require CI verification before merge.
