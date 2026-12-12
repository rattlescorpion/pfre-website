# Omni 360° — Companies 360° Implementation Contract

**Status:** Phase 0 audit and domain contract  
**Target:** `omni-schema-contract-2026-12-11` feature branch / Neon Preview only  
**Production:** No changes authorized or performed  
**Related module:** Contacts 360°, Projects 360°, Team Directory, Finance (future)

## 1. Objective

Companies 360° is the organization-scoped master record for legal entities and operating businesses. It must support PFRE's own business records and future multi-industry tenants without creating a separate company master for each module.

A Company is not the same thing as:
- a Contact (a person or business-contact identity);
- a Branch (an operating/registered location);
- an Organization (the Omni tenant/account);
- a Project (a development, construction or business project);
- a communication endpoint (a normalized, encrypted phone/email value).

## 2. Preview schema audit

The canonical Preview database already contains the following company-domain tables:

| Table | Purpose |
|---|---|
| `companies` | Legal entity / business master, tenant-scoped |
| `company_registrations` | CIN, LLPIN, PAN/GSTIN and other registration records with verification status |
| `branches` | Tenant-scoped business locations |
| `company_branch_links` | Company-to-branch relationship and role over time |
| `communication_endpoints` | Normalized, encrypted phone/email endpoint values |
| `company_endpoint_assignments` | Company-to-endpoint assignment, label, primary and validity |
| `contact_company_links` | Person-to-company relationship, designation, department and ownership percentage |
| `project_company_links` | Company-to-project role, promoter flag and verification status |

Audit counts on Preview at the time of inspection:
- companies: 0
- company_registrations: 0
- branches: 1 (PFRE Head Office, branch code `HO-MALAD`)
- company_branch_links: 0
- communication_endpoints: 0
- company_endpoint_assignments: 0
- contact_company_links: 0
- project_company_links: 0

The one existing PFRE Head Office branch is retained. It is not silently attached to a company until the intended PFRE legal-entity record and relationship are verified.

### Existing company master constraints

`companies.entity_type` currently permits:
- sole_proprietorship, partnership, llp, opc, private_limited, public_limited,
- section_8, trust, society, cooperative, huf, government, psu, ngo,
- association, other.

`companies.business_status` currently permits:
- active, inactive, dissolved, under_liquidation, unknown.

Company records have `deleted_at` for soft deletion. Registration records have verification lifecycle and issue/expiry dates. Branch records have active/inactive/closed status. Company-to-contact and company-to-project links enforce tenant-consistent composite foreign keys.

## 3. Canonical design decisions

1. **One legal entity, one company record per tenant.** Trade names, brands and aliases belong on the company record or a future explicitly modelled alias table; do not duplicate the legal entity.
2. **Tenant ownership is server-derived.** Every read and write obtains `organization_id` from authenticated TenantContext. Never accept it as authoritative from request payloads.
3. **People remain Contacts.** Directors, partners, proprietors, shareholders, employees, authorized signatories, accountants, advocates and other people are Contacts connected by typed `contact_company_links`.
4. **Branches are separate records.** A company can have many branches and a branch can be linked to multiple legal entities where justified; `company_branch_links` records the role and validity period.
5. **Registrations are multi-valued.** A company can hold multiple registrations and registration types. Keep number, jurisdiction, issue/expiry dates, verification status and source provenance distinct.
6. **Projects link to companies by role.** Promoter, developer, landowner, contractor, architect, PMC, JV partner and other roles belong in `project_company_links`; do not put project roles in free-text company fields.
7. **No sensitive plaintext in general reads.** PAN, GSTIN, CIN/LLPIN and personal identifiers must be masked or access-controlled as appropriate. Communication endpoint values are already designed as encrypted values plus normalized hashes and masked display values; endpoint writes must use the approved encryption service and key, never plaintext.
8. **Lifecycle is not deletion.** Inactive, dissolved, under-liquidation, merged, converted or closed entities must remain available for audit and historical project/contract relationships. Soft deletion is for erroneous/duplicate records under an authorized process.
9. **Preserve provenance.** Registration verification and relationship changes retain source, verification status, validity dates and audit history.
10. **No speculative corporate graph.** Company-to-company relationships (subsidiary, holding company, JV, merger, acquisition, predecessor/successor) are a schema gap. Design a tenant-scoped relationship table with typed edges, validity dates, ownership percentage, source and verification before enabling those workflows. Do not overload branch or contact links.
11. **Finance remains separate.** Bank accounts, invoices, tax returns, statutory filings, share capital, share transfers, journal entries and financial statements require separately approved models and permissions.
12. **Industry-neutral core, industry-specific extensions.** Common legal identity, registrations, branches, contacts and projects are shared. Real-estate promoter, manufacturing plant, trading outlet, service office, clinic, hotel or dealer-specific attributes belong in extension tables/modules, not a growing set of nullable columns on `companies`.

## 4. Naming convention\n\n- **Companies 360°** is the module name used in navigation, module headings, API documentation and permission namespaces.\n- **Company 360°** is the detail/profile view for one selected company.\n- This plural-module / singular-record convention is consistent with Contacts 360°, Projects 360° and Properties 360°.\n\n## 5. Companies 360° screen contract

### Overview
- Legal name, trade name, short name, entity type and business status.
- Company identifier and masked registration summary.
- Primary branch / registered office.
- Industry, jurisdiction, website and business description.
- Relationship summary: contacts, branches, projects and registrations.
- Created/updated timestamps and lifecycle history.

### Tabs / sections
1. **Overview** — identity, legal form, status and business summary.
2. **Registrations** — registration type/number, jurisdiction, issue/expiry dates, verification state and authorized document reference.
3. **Branches** — branch directory, branch code, type, address, status and company role.
4. **Contacts & People** — linked Contacts with designation, department, relationship type, ownership percentage, primary flag and validity.
5. **Projects** — linked projects with company role, promoter status and verification.
6. **Communication** — business phone/email assignments, masked by default, with primary/verified/validity metadata. Reveal and write operations require the approved encryption and permission service.
7. **Activity & Audit** — who changed company data or relationships, what changed, when, source and verification.
8. **Corporate Structure** — planned, not enabled until company-to-company relationship schema is reviewed.
9. **Documents & Compliance** — planned integration with private document storage; do not expose public object URLs.

## 6. Permissions

Introduce explicit granular permissions (exact keys to be reconciled with the canonical permissions catalogue before implementation):
- `companies.view`
- `companies.create`
- `companies.update`
- `companies.archive`
- `companies.registrations.manage`
- `companies.branches.manage`
- `companies.contacts.manage`
- `companies.projects.manage`
- `companies.communication.manage`
- `companies.communication.reveal`
- `companies.audit.view`

Do not reuse `contacts.manage` or `employees.manage` as a blanket company permission. A user with view-only access must not reveal encrypted endpoints or edit registration data.

## 7. Validation and integrity

- Require legal name and a supported entity type.
- Normalize legal-name search using case-insensitive matching; do not assume legal name is globally unique.
- Registration type and number uniqueness must be tenant/jurisdiction-aware. The current schema has a lookup index but no demonstrated business-key uniqueness; run duplicate analysis and define rules before adding a unique constraint.
- Validate date ranges: expiry cannot precede issue; relationship end cannot precede start.
- Ownership percentage is constrained to 0–100 by the existing contact-company link.
- Prevent duplicate active company-branch links using the existing partial unique index.
- All links must be tenant-consistent; preserve composite FK enforcement.
- Do not auto-merge duplicate companies. Produce a comparison/reconciliation preview and require authorized confirmation with an audit event.
- Do not delete historical companies with linked registrations, projects or contacts; archive/lifecycle status is preferred.

## 8. Implementation sequence

### Phase 0 — completed audit / contract
- Confirmed Preview company schema and table counts.
- Confirmed current PFRE Head Office branch record.
- Confirmed company, contact and project link tables.
- Identified company-to-company relationship model as a gap.
- No schema or data changed.

### Phase 1 — read-only Company 360° backend
- Add tenant-scoped CompanyRepository with safe allowlisted fields.
- Add detail aggregation for registrations, branches, contact links and project links.
- Add pagination, search, status and entity-type filters.
- Add API endpoints behind explicit company permissions.
- Add tests for tenant isolation, deleted-record filtering, pagination and cross-tenant links.
- Do not reveal endpoint ciphertext or registration identifiers beyond masked values.

### Phase 2 — controlled writes
- Create/update/archive company records.
- Manage registrations and company-branch links transactionally.
- Link existing Contacts and Projects using composite tenant-safe relationships.
- Add idempotency, validation, duplicate checks and audit events.
- Keep company-to-company graph, communication endpoint reveal, private documents and finance workflows disabled until their dependencies are approved.

### Phase 3 — user interface
- Company list, search/filter, create/edit and Company 360° detail tabs.
- Reuse Omni navigation, permission gates and existing design tokens.
- Provide mobile-first layout and accessible validation.
- Avoid dummy/demo company records in the real tenant.

### Phase 4 — verification and release
- Run tests on disposable Preview branch.
- Rehearse migrations only if schema additions are required.
- Verify no changes to existing PFRE branch/contact/project/property records.
- Run full CI and security tests.
- Keep PR draft until review and release gates pass.
- Production rollout requires a separate explicit approval.

## 9. Immediate engineering guardrails

- Do not create a second companies table or parallel CRM company master.
- Do not alter the existing PFRE Head Office branch record.
- Do not attach it to an invented company.
- Do not populate PFRE's legal registrations from assumptions; enter only verified records and keep unverified status until evidence is checked.
- Do not write phone/email endpoints until the encryption key and endpoint service are ready.
- Do not implement corporate ownership/JV/merger edges on top of unrelated tables.
- Do not modify Neon Production, Render Production or the public website during this phase.
