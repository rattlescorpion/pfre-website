# PFRECRM Four Connected 360° Modules

**Target repository:** `rattlescorpion/pfre-website`  
**Target branch:** `consolidate-pfre-omni` (existing draft consolidation PR #4)  
**Status:** Canonical architecture and implementation plan. No Neon schema writes or production changes are authorized by this document.  
**Sources:** PFRECRM Advanced Contact, Company, Profession, Registration, Compliance & Credential Management specification supplied by PFRE; MahaRERA Real Estate Agent Handbook 2025 (117 pages); verified Neon schema reconciliation and Project–Property–Ownership design dated 2026-11-19.

## 1. Architecture decision

Implement Company 360°, Contact 360°, Project 360° and Property 360° as connected modules in the canonical PFRECRM monorepo. Do not implement them as separate apps or create duplicate business masters.

The verified canonical data layer is the existing organization-aware Neon `public` schema. Business identifiers for projects, properties and contacts are varchar IDs; the tenant key is `organization_id uuid`. Building, floor and unit-configuration IDs are bigint. Do not run the imported legacy Laravel business migrations or use legacy bigint business models against this schema.

The current website already has tenant-aware Contacts and related APIs; the root `api/contacts.js` tenant-auth feature flag and legacy-handler fallback must be preserved until an explicit rollout. Root `api/projects.js` and `api/properties.js` must be reviewed and adapted to the same tenant context before being treated as the full CRM source of truth. No public website endpoint may expose private CRM records.

## 2. Canonical relationship model

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ CONTACTS : owns
  ORGANIZATIONS ||--o{ COMPANIES : owns
  ORGANIZATIONS ||--o{ PROJECTS : owns
  ORGANIZATIONS ||--o{ PROPERTIES : owns
  COMPANIES ||--o{ COMPANY_BRANCHES : has
  CONTACTS ||--o{ CONTACT_COMPANY_RELATIONSHIPS : participates
  COMPANIES ||--o{ CONTACT_COMPANY_RELATIONSHIPS : engages
  COMPANIES ||--o{ PROJECTS : promotes
  PROJECTS ||--o{ PROJECT_PHASES : contains
  PROJECTS ||--o{ PROJECT_BUILDINGS : contains
  PROJECTS ||--o{ PROPERTIES : groups
  PROJECTS ||--o{ PROJECT_PROFESSIONALS : engages
  PROPERTIES ||--o{ PROPERTY_CONTACT_LINKS : associates
  CONTACTS ||--o{ PROPERTY_CONTACT_LINKS : participates
```

The diagram is the target logical model. The 2026-11-27 Preview audit confirms `properties.project_id`, `building_id`, `floor_id`, `unit_configuration_id` and `flat_number`, plus a tenant-aware `property_contact_links` table. The schema still lacks the legal business Company 360° master, normalized project-to-company promoter links, project phases and several Contact 360° relationship/profile modules. See the live Preview audit for exact observed constraints.

### Cardinality rules

- One organization has many contacts, companies, projects and properties.
- One company has many branches, registrations, contacts/office holders and projects.
- One contact may have many companies/roles over time; one company may have many contacts.
- One project belongs to one promoter/developer company in its primary role, but can have additional related companies (joint developer, landowner, contractor, channel partner) through typed relationships.
- One project has multiple separately registered phases. A phase is treated as a stand-alone registration record.
- One project has many buildings/wings, floors, unit configurations and property inventory records.
- A property may be standalone with no project. A project-linked property may be progressively linked to building, floor and unit configuration.
- One property may have multiple owners/co-owners, landlords, tenants, sellers, buyers or representatives over time. One contact can relate to many properties.
- Do not infer relationships from names, phone numbers, PAN, flat numbers or free-text addresses. Require explicit user selection or verified source evidence.

## 3. Company 360°

### Company identity and legal profile
- Legal name, trade/brand name, former names, short name, entity type and business status.
- Entity types are configurable: sole proprietorship, partnership, LLP, OPC, private/public limited company, Section 8, trust, society, cooperative, HUF, government, PSU, NGO, association and other.
- Incorporation/formation date, jurisdiction, registered office, business description, website and industry classifications.
- Corporate identifiers as applicable: CIN, LLPIN, PAN, TAN, Udyam, GSTINs and other licences. Multiple state GST registrations must be supported.
- MSME classification must be date-effective/configurable, not hard-coded to historical thresholds.

### Branches and establishments
- Multiple branches and operating locations; branch name/code, type, address, phone/email links, manager/contact, opening/closing dates and active/inactive state.
- Separate registered office, principal place of business, additional place of business, billing, correspondence and operational locations.
- Preserve branch/address history; do not overwrite a former location.

### People and ownership
- Directors, designated partners, partners, proprietors, promoters, shareholders, beneficial owners, authorized signatories, founders and CXOs are links to Contact 360° records.
- Relationship role, share/ownership percentage, shares/share class where relevant, appointment/effective dates, resignation/end date, status and supporting document.
- Employment, vendor, consultant, customer, agent and channel-partner relationships are separate typed, effective-dated links.
- A person can be associated with several companies simultaneously or over time.

### Company registrations, documents and compliance
- Reusable registration/authority masters; multiple registration records with jurisdiction, number, issue/expiry/renewal dates, status, verification status/date/source and certificate.
- GST registrations are multiple per company and state-aware; GSTIN must not be a single company column.
- MSME/Udyam, Shops & Establishments (including local Gumasta terminology), professional tax, FSSAI, IEC, EPFO, ESIC, trade licences and other configurable types.
- Company documents: incorporation, MOA/AOA, partnership deed, LLP deed, PAN, GST, Udyam, licences, board resolutions, KYC, contracts and audit reports.
- Expiry/reminder dashboard statuses: expired, expiring soon, renewal due, valid, not applicable and verification pending.
- Promoter project track record: prior project name/location/type, land type, reported status, completion, delay details, pending cases/payments and source/evidence. This is specifically required by MahaRERA Section 4(2)(b), which asks about projects launched in the preceding five years.

## 4. Contact 360°

### Person master
- First, middle, last, father name (where applicable), display/full/preferred name, salutation, date of birth, nationality, languages, contact type/status, source/referral, tags, assigned team/branch, lifecycle state and notes.
- Do not put hundreds of nullable attributes on one contacts row. Keep profile, identities, communication points, addresses, professions, registrations, employment and documents normalized.
- Contact types are multi-role tags/relationships: owner, co-owner, buyer, seller, landlord, tenant, employee, former employee, director, partner, promoter, agent, channel partner, professional, vendor, customer, investor and others.
- Deceased/inactive people remain visible for authorized legal, ownership and historical workflows; do not hard-delete them.

### Communication registry
- Multiple mobile/phone numbers and email addresses per person and company, with type, country code, extension, primary flag, WhatsApp capability, verified status/date and notes.
- Follow the previously approved reusable mobile/email assignment model: a communication endpoint may be linked to more than one person/company only through explicit, auditable assignments. Do not duplicate a shared number into multiple independent values or silently change its owner.
- Keep contact/company communication access scoped by organization and role. Normalize phone/email for matching but preserve original display value.

### Identity, addresses and relationships
- Multiple identity document types per person (PAN, Aadhaar, passport, driving licence, voter/EPIC, ration card and other configured IDs). Encrypt/mask sensitive values and store documents in protected storage; never duplicate raw identifiers into relationship tables or search logs.
- Multiple dated addresses: current/permanent/previous residential, office, registered, billing, shipping, correspondence, property and emergency. Include locality, landmark, district, division, sub-division, sub-district/taluka, village, road, police station, post office, PIN and geolocation where available.
- Person-to-person relationships (family, emergency contact, referral and other defined types) are not property ownership links.
- Person-to-company employment/office-holder/ownership links are effective-dated, with designation, department, relationship type, joining/leaving/appointment dates, reporting manager and supporting documents.

### Profession and qualifications
- Multiple current/previous professions and qualifications, not one free-text profession.
- Profession and qualification are separate masters. Qualification record includes institution/university, year, certificate/registration number, issue/expiry dates, document and verification status.
- Professional registrations are separate, jurisdiction-aware records (e.g., Council of Architecture, ICAI, Bar Council, medical council, state RERA). RERA is not assumed to exist for every person.
- Real-estate agent profile supports RERA authority/state, number, registration type, individual/entity, issue/expiry/renewal, status, certificate and verification source/date.

### Contact timeline and workflow
- Unified timeline of creation, communication, employment changes, address changes, registrations, KYC/document changes, property/project relationships, tasks and follow-ups.
- Duplicate detection by normalized phone/email and, only with authorized access, identity/registration attributes. Suggest possible duplicates; never auto-merge. Merge must preserve all relationships, documents, timeline and audit history.
- Import/export: CSV/XLSX/API with field mapping, preview, validation, duplicate review, error report, rollback and import history. Exports obey field-level permissions.

## 5. Project 360°

### Project identity
- Marketing name, legal/RERA name, project code, project type (residential, commercial, mixed, plotted, redevelopment or configurable), promoter/developer, joint developer/landowner relationships, project address/locality, description, website, launch and proposed/actual completion dates, status and source.
- Project developer and professionals must link to Company/Contact 360°; do not copy duplicate company/contact records.
- Keep marketing name and official MahaRERA registered name separately.

### Land, approvals and development
- Land parcels with survey/hissa/CTS, area and original unit, land type, title/tenure review state, encumbrance records, boundaries and latitude/longitude end points.
- Approval register: authority, approval type, application/reference number, status, date, expiry, phase/building/floor scope and evidence. Include land-use/NA, layout, IOD, commencement certificate (including plinth/zero FSI/floor limits), fire/environment/other NOCs, sanctioned plans, occupancy/completion and lease certificates where relevant.
- Proposed development works/facilities including fire safety, drinking water, emergency evacuation and renewable energy; record the approved plan/specification version and change history.
- FSI, sanctioned/proposed units and other project metrics retain source, date and unit.

### Phases and MahaRERA
- Each phase has its own MahaRERA authority, registration number, application/registration/validity dates, proposed completion, current status and source. Do not assume one parent registration covers every phase.
- Track application submitted, registered, extended, lapsed, revoked, abeyance, de-registered, exemption claimed (pending review) and unknown/not provided. Keep status history and evidence; do not infer legal status from a registration number alone.
- Registration verification stores official source URL, checked by/on and captured evidence. Public marketing must be blocked or flagged for review if registration is required but not confirmed; this is a workflow warning, not an automated legal conclusion.
- Promoter five-year project track record is linked to Company 360° and can be referenced here.

### Buildings, configurations and properties
- Project → buildings/wings/blocks → floors → exact unit configurations.
- Preserve building name and society name as separate concepts; wing, floor and flat/shop/office/plot identifier remain separate.
- Exact unit configurations retain configuration name, carpet area, price/price range and associated building/floor where applicable.
- Link existing property inventory through the reviewed property-project relationship. Standalone properties remain supported.
- Capture MahaRERA carpet area separately from exclusive balcony/verandah/open terrace; capture garage number/area separately. Keep built-up/super-built-up/chargeable areas distinct and preserve original measurement unit/value.

### Professionals, disclosures and due diligence
- Project agents, architects, engineers, structural engineers, contractors, chartered accountants and other development professionals link to Contact/Company 360°.
- Quarterly updates: period, publication date, apartment/plot/garage booking counts, approvals received/pending, construction progress and source.
- Financial compliance: 70% separate-account disclosure, proportional withdrawal, engineer/architect/CA certification and annual audit references. Never store bank credentials or expose bank account numbers in ordinary project records.
- Due-diligence checklist: promoter identity, project registration, title/encumbrances, approvals/CC, property tax/utility dues, litigation, allotment/agreement and carpet-area review. Each item has status, source, reviewer/date, evidence and action required. A checklist result is not a legal opinion.
- Documents are private by default, versioned and access-controlled. Public visibility requires explicit review and a safe public URL. Never publish PAN/Aadhaar, bank data, private agreements, title deeds, internal litigation notes or CRM comments.

## 6. Property 360°

### Property master and classification
- Property ID (string), title/reference, intent (sale/rent/lease/heavy deposit/PG/co-living/serviced/short stay), residential/commercial/industrial/plot/land/other category, property type, status and source.
- Standalone and project-linked properties both supported. A property is not assumed to belong to a project.
- Property location uses normalized address records and property-address links; retain locality, society/building, wing, floor and flat/shop/office/plot number separately.
- Project/building/floor/unit-configuration references are nullable and must be tenant-consistent. No guessed text-match backfill.

### Areas, pricing and features
- Carpet area, MahaRERA carpet area, built-up, super-built-up, chargeable, plot, balcony, verandah, open terrace, garden, parking and usable area as distinct measurement records.
- Preserve original amount and unit, normalized/base value, conversion factor/version and date. Do not overwrite the source measurement.
- Price amount/currency, price display, rent, deposit, brokerage, maintenance, taxes/charges and payment terms are separate. Store money as amount + ISO currency, not symbol-only.
- BHK/configuration, bathrooms, furnishing, floor, facing, age/condition, parking, lift, amenities, restrictions and utilities use validated configurable masters where practical.
- Keep RERA carpet area distinct from other area values; the handbook definition excludes external walls, service shafts, exclusive balcony/verandah and exclusive open terrace, while including internal partition walls.

### Ownership and counterparties
- Property-to-contact relationships are stored in a dedicated, organization-scoped `property_contact_links` table, not `contact_relationships`.
- Relationship types include owner, co-owner, landlord, tenant, seller, buyer, authorized representative, caretaker and other configured roles.
- Store ownership percentage (nullable for non-owners), primary flag, effective from/to, reported/verified/disputed state, evidence reference and notes.
- Support multiple owners and multiple properties per contact. Preserve previous ownership on transfer/sale. Do not hard-delete historical links.
- Company ownership/landlord relationships should use a typed company link where required; do not misrepresent a company as a person Contact.

### Property lifecycle and activity
- Listing lifecycle: draft, pending review, active, reserved, under offer, sold, rented, leased, withdrawn, expired, archived/deleted. Status transitions are audited.
- Property visits, enquiries, leads, offers, negotiation, booking, agreement, possession, renewal and maintenance should link to the relevant Contact, Project, Company and transaction records without copying master data.
- Keep the existing public property listing contract separate from private CRM inventory. Only approved public listing fields are exposed.

## 7. Shared platform services

### Identity, communications and data ownership
- Every record is organization-scoped. The server resolves organization identity from the signed website session and active membership; never trust `organization_id` from client input.
- Preserve the approved global identity and reusable phone/email assignment decisions from the earlier PFRECRM specification. Global matching does not mean cross-tenant disclosure: a tenant sees only authorized links and masked shared data unless access is granted.
- A person/company can have one global canonical identity with organization-specific CRM overlays (owner, assigned employee, notes, tags, internal classification, tasks and activity). Do not duplicate the master record per organization.
- Shared phone/email endpoints have explicit assignment and verification history; enforce uniqueness/ownership policy at the correct global/tenant scope after schema review.
- A user must not be able to discover another organization's contact/company/property existence through duplicate warnings, counts, autocomplete or search.

### Security and audit
- RBAC and field-level permissions for identity, tax, financial, KYC, registration and document data.
- Encrypt sensitive identifiers at rest; mask by default. Credential vault secrets are out of scope for normal 360° forms and must never be plaintext.
- Immutable audit events for create/update/link/unlink/merge/verification/export/status transitions and sensitive reads.
- Soft deletion with deleted-by, deleted-at and reason. Retain legal/ownership history and lifecycle states such as deceased/closed.
- File downloads must use authorization checks and private storage; public documents require explicit approval.

### Search and navigation
- One global search across Company, Contact, Project and Property using names, normalized phone/email, permitted identifiers, address and linked records.
- Search and duplicate suggestions are tenant-safe and field-permission-aware.
- Common profile header, breadcrumbs, tabs, activity timeline, documents, relationships and responsive forms across all 360° pages.
- Use consistent PFRE brand color #1155CC, Montserrat typography where the shared app design supports it, shared form controls, buttons, validation, spacing and status chips. Avoid page-specific design systems.

## 8. UI information architecture

| Module | Primary tabs |
|---|---|
| Company 360° | Overview; Branches; People & Ownership; Registrations & GST; Projects; Documents; Compliance; Timeline; Notes |
| Contact 360° | Overview; Phones & Emails; Addresses; Company & Employment; Professions & Qualifications; Registrations; Properties; Projects; Documents/KYC; Timeline |
| Project 360° | Overview; Promoter; Land Parcels; Phases & MahaRERA; Buildings/Floors/Configurations; Properties/Units; Approvals; Professionals; Documents; Financial Compliance; Progress; Due Diligence; Timeline |
| Property 360° | Overview; Location; Project/Unit; Areas & Measurements; Owners & Contacts; Pricing; Media/Documents; Enquiries/Visits; Offers/Transactions; Timeline |

Each module list page should support search, filters, sorting, pagination, saved views, create action and permission-aware bulk import/export. Each detail page should support quick actions, linked-record navigation, audit history and responsive layouts.

## 9. Existing Neon schema and safe integration

The canonical Neon `public` schema is organization-aware. Verified business IDs for contacts, projects and properties are varchar; tenant key is `organization_id uuid`. Building, floor and unit-configuration IDs are bigint.

A read-only inspection of Preview branch `pfre-unified-preview-2026-11-19` on 2026-11-27 is recorded in `docs/architecture/PFRE_FOUR_360_PREVIEW_SCHEMA_AUDIT.md`. It observed 6 contacts, 6 projects, 2 properties, 2 project buildings, 4 unit configurations, 0 project floors, 0 land parcels and 0 property-contact links at inspection time. The schema includes `properties.project_id/building_id/floor_id/unit_configuration_id/flat_number` and a tenant-aware `property_contact_links` table. The earlier 2026-11-19 design notes predate these additions and must not be treated as the latest Preview schema.

Existing tables include:
- Contacts: `contacts`, `contact_names`, `contact_phone_numbers`, `contact_email_addresses`, `contact_identity_documents`, `contact_relationships`, `contact_address_links`.
- Tenant identity: `organizations` and `organization_memberships`; these represent SaaS tenants, not legal business companies.
- Tenant branches: `branches`; these currently belong to an organization, not to a separate Company 360° business entity.
- Projects/units: `projects`, `project_buildings`, `project_floors`, `project_unit_configurations`, `project_land_parcels`, project address/amenity and redevelopment tables.
- Property: `properties`, `property_address_links`, `property_contact_links`.

Current implementation gaps:
- No dedicated legal business-entity/company master was present in the inspected table inventory. Do not misuse `organizations` or the legacy `contacts.company` text field as Company 360°.
- No `project_phases` table was present. Phase-wise MahaRERA registration is still required; a building type named "phase" is not a registration phase.
- Project developer is currently `developer_name` text, not a normalized company relationship. Promoter/company and professional links remain required.
- Contact phone/email child tables are currently organization-scoped. They do not yet implement the previously approved global reusable communication endpoint and explicit assignment model.
- Contact professions, qualifications, employment/company roles and professional registrations require normalized structures.
- Existing `contact_relationships` is constrained to person-to-person family relationships. It must not be used for company employment or property ownership.
- Existing property area columns include carpet, built-up, super-built-up, plot, usable, MOFA and builder area. Reconcile meanings and source units before adding separate MahaRERA carpet, balcony, verandah, open-terrace or garage fields to avoid duplicated/ambiguous measurements.

The earlier project/property SQL draft is no longer an accurate description of the current Preview state. The Preview schema now has the project/unit references and property-contact link table. Re-run the schema inventory and inspect the exact migration history before any additional DDL. Do not assume the Preview changes also exist in Production.

Imported Laravel repositories/migrations remain incompatible with the verified Neon schema unless explicitly adapted. Do not run legacy business migrations or enable unscoped legacy CRUD routes against Neon. Preserve the root Contacts API feature flag and production legacy fallback until a reviewed tenant-safe rollout.


## 10. Delivery sequence and release gates

1. **Architecture freeze:** approve this connected four-module model and reconcile existing contacts/company tables with the normalized master specification.
2. **Read-only schema inventory:** re-run table/column/index/foreign-key/duplicate/orphan checks on the disposable Neon Preview branch. Confirm global identity and shared phone/email tables and their ownership scope.
3. **Canonical API adapters:** tenant-safe read adapters for contacts, companies, projects and properties; no legacy Laravel business routes.
4. **Relationship schema:** review composite organization-aware constraints and add property-project/unit and property-contact links only after integrity preflight.
5. **Contact 360°:** complete people master, communication registry, address history, identity docs, professions, qualifications, registrations, employment/relationships and timeline.
6. **Company 360°:** legal entity, branches, registrations/GST, people/ownership, documents/compliance and promoter track record.
7. **Project 360°:** project, phase-wise RERA, land, approvals, professional links, progress, financial certificates, due diligence and public disclosure mapping.
8. **Property 360°:** inventory, project/unit links, measurement records, owners/co-owners and lifecycle/transaction timeline.
9. **Unified search, dashboards, import/export, notifications and audit.**
10. **Preview QA:** migration rollback/forward plan; two-organization isolation tests; duplicate/shared endpoint tests; multiple owners and historical transfer tests; permissions; private file access; public data leakage tests; responsive UI/browser tests.
11. **Release:** backup, reviewed schema diff, approved Preview migration and user acceptance. Production remains unchanged until explicit approval.

### Minimum acceptance tests

- Tenant A cannot read, create, update, link, search, count, export or infer Tenant B's records.
- Contact with multiple phones/emails, professions, qualifications, employers and addresses retains history.
- Shared mobile/email assignment is explicit, auditable and never silently reassigned.
- One company supports multiple branches, GSTINs, directors/partners and projects.
- One project supports multiple independently registered phases and linked properties.
- A property may be standalone or project-linked; one property can have multiple owners and a contact can own multiple properties.
- A transfer ends prior ownership links but retains their history.
- Invalid project/building/floor/configuration references across tenants are rejected.
- Sensitive identifiers and documents are masked/protected; exports enforce field-level permission.
- Public website receives only approved listing/project fields, never private CRM data.
- Deceased contacts and closed companies remain available for authorized historical/legal records.
- All major create/update/link/merge/delete/verify/export actions are auditable.

## 11. MahaRERA handbook source mapping

The supplied 2025 handbook supports the Project 360° requirements:
- Section 3 / project registration discussion: separate phases are stand-alone real-estate projects and must have separate registration; the handbook also describes the stated exemptions. These must be stored as source facts and checked against current law, not encoded as a blanket legal decision.
- Section 4(2)(a)–(b), pp. 56–57: promoter enterprise identity and five-year project history, including current status, delay, pending cases, land type and pending payments.
- Section 4(2)(c)–(f), p. 57: phase approvals/CC, sanctioned/layout plans, development works/facilities and boundary coordinates.
- Section 4(2)(g)–(k), p. 57: allotment/agreement/conveyance proformas, unit types/carpet areas, balcony/verandah/open terrace, garages, real-estate agents, contractors, architect and structural engineer.
- Section 4(2)(l), pp. 57–58: title/encumbrance declarations, completion period, separate account and engineer/architect/CA certification and annual audit.
- Sections 6.3–6.4, pp. 59–60: extension and revocation/lapse status.
- Section 11, pp. 61–63: promoter updates and allottees' project information.
- Chapter 8, pp. 76–78: agent due diligence on promoter identity, title, approvals/CC, taxes, litigation, allotment/agreement and MahaRERA carpet area.

The handbook is a training reference. Check the current Act, Maharashtra Rules/Regulations, MahaRERA circulars/orders and official portal before turning any item into a legal conclusion or automated compliance rule.

## 12. Explicit non-actions

- No Production database schema or data has been changed.
- No Neon migration has been executed by this document.
- No existing records are auto-merged, backfilled or reassigned.
- No private contact, identity, title, bank or litigation document is published.
- No separate legacy Laravel database is introduced as a parallel source of truth.
- The standalone legacy PR in `pfre-omni` is not the canonical delivery path; port only reviewed, schema-compatible logic into this monorepo.
