# PFRECRM Four 360° — Live Preview Schema Audit

**Inspection date:** 2026-11-27  
**Target:** Neon project `nameless-morning-40071811`, branch `pfre-unified-preview-2026-11-19` (`br-jolly-morning-bev7eorj`), database `neondb`  
**Method:** Read-only catalog/schema inspection and SELECT COUNT queries.  
**Production impact:** None. No DDL or DML was executed.

## 1. Preview inventory observed

| Table | Current row count | Notes |
|---|---:|---|
| `contacts` | 6 | Tenant-scoped varchar IDs; legacy summary fields remain on parent row |
| `contact_names` | — | Normalized name history |
| `contact_phone_numbers` | — | Multiple phone endpoints, scoped by organization and contact |
| `contact_email_addresses` | — | Multiple email endpoints, scoped by organization and contact |
| `contact_identity_documents` | — | Encrypted document number bytes and masked value |
| `contact_relationships` | — | Person-to-person family relationships only |
| `contact_address_links` | — | Contact-to-address master links |
| `organizations` | — | SaaS tenant accounts; **not** the business Company 360° master |
| `branches` | — | Organization-owned office/branch records; not a legal company master |
| `projects` | 6 | Tenant-scoped varchar IDs; developer is currently text `developer_name` |
| `project_buildings` | 2 | Tenant/project-linked bigint IDs |
| `project_floors` | 0 | Tenant/building-linked bigint IDs |
| `project_unit_configurations` | 4 | Tenant/project-linked exact configurations |
| `project_land_parcels` | 0 | Tenant/project-linked land parcel records |
| `properties` | 2 | Tenant-scoped varchar IDs; project/building/floor/configuration references now exist |
| `property_contact_links` | 0 | Tenant-scoped property/contact relationship and ownership history table |

The table inventory did not include a dedicated business `companies` / `business_entities` table or a `project_phases` table. No company master should be inferred from the SaaS `organizations` table, from `contacts.company` text, or from branch names.

## 2. Schema facts confirmed

### Contacts
- `contacts.id` is varchar and `organization_id` is UUID.
- Contact parent has first/last/display name, primary phone, WhatsApp phone, email, contact type, PAN, raw JSON and life status/death date.
- Normalized child tables exist for name history, phone numbers, email addresses, identity documents, family relationships and address links.
- Phone and email child rows currently include `organization_id` and `contact_id`; they are not a cross-tenant global endpoint registry. The previously approved reusable/shared mobile-email assignment requirement therefore remains a schema gap.
- `contact_relationships` has constrained family relationship types. Do not use it for company employment or property ownership.

### Company
- `organizations` is the SaaS tenant table with slug, tenant status, currency and timezone.
- `branches` has organization_id, branch_code, name, branch_type, status and JSONB address.
- There is no separate legal business-entity master for developer companies, proprietorships, firms, LLPs, private/public companies, societies, trusts, promoter groups, vendors or channel partners.
- Create a separate business-entity master only after the approved global identity / tenant overlay model is finalized. Company registration, GSTIN, directors/partners, ownership and contacts must attach to that business entity, not to the SaaS tenant record.

### Projects and units
- `projects` includes name, project_type, property_types, developer_name text, project_rera_id, status, society/building defaults, normalized address fields, coordinates, land area and description.
- `project_buildings`, `project_floors` and `project_unit_configurations` exist with organization-aware composite references.
- `project_land_parcels` exists with survey/gat, hissa/subdivision, CTS, plot, area/unit, revenue reference, source reference and verification status.
- There is no `project_phases` table in the inspected inventory. Phase-wise MahaRERA registration remains a gap and must be modeled separately; do not assume `project_buildings.building_type='phase'` is a substitute for phase registration.
- There is no normalized project-to-company promoter FK; `developer_name` is currently text. Project promoter and professional relationships need explicit links to Company/Contact 360°.

### Properties and ownership
- `properties` now includes nullable `project_id`, `building_id`, `floor_id`, `unit_configuration_id`, `flat_number` plus organization-aware composite foreign keys and checks.
- `property_contact_links` exists with organization_id, property_id, contact_id, relationship_type, ownership_percentage, is_primary, effective dates, verification_status, source_reference, notes and soft deletion.
- The property ownership link table has composite tenant-aware FKs to `properties(organization_id,id)` and `contacts(organization_id,id)`. It supports the intended property-to-contact relationship without misusing person-to-person relationships.
- The current property row includes carpet, built-up, plot, usable, MOFA, builder and super-built-up area fields. Separate RERA carpet, balcony, verandah, open-terrace, garage and source-unit measurement details still require reconciliation before adding duplicate columns.

## 3. Four 360° status based on observed schema

| Module | Existing foundation | Main missing items |
|---|---|---|
| Contact 360° | Parent contacts + names, phones, emails, identity documents, family relationships, address links, lifecycle status | Shared global identity/communication assignment, employment, company roles, professions, qualifications, professional registrations, full timeline and consistent 360° UI |
| Company 360° | Organization tenant and tenant branch tables only | Separate business entity, legal structures, branch-to-company mapping, registrations/GST, people/ownership, documents, compliance, promoter track record |
| Project 360° | Projects, buildings, floors, exact configurations, land parcels, project addresses/amenities/redevelopment tables | Phase-wise MahaRERA registration, promoter company link, project professional links, approvals/documents, financial certification, quarterly disclosures, due diligence and timeline |
| Property 360° | Properties, project/unit references, address links, property-contact ownership history | Complete owner/company relationship UI, additional area/measurement semantics, listing lifecycle, enquiry/visit/offer/transaction links, documents, verification and timeline |

## 4. Immediate implementation sequence

1. Freeze the global identity and shared phone/email endpoint ownership model. Current contact child tables are organization-scoped and do not yet meet the approved cross-tenant reuse requirement.
2. Design Company 360° business-entity schema distinct from SaaS `organizations`; add tenant-visible overlays and explicit organization-company access links.
3. Add phase-wise Project 360° records and normalized project-company/project-professional links. Retain the existing `developer_name` as a historical/display field until a reviewed migration maps it.
4. Reconcile the existing `properties` area columns and add missing measurement types only where no equivalent exists; build Property 360° over the existing project/unit and ownership relationships.
5. Implement canonical tenant-scoped APIs and common 360° UI pages. Keep existing production API feature flags/fallbacks until reviewed rollout.
6. Run integrity, duplicate, orphan and cross-tenant tests on this Preview branch before any schema change. No production migration.

## 5. Explicit safety note

This audit is a snapshot of the named Preview branch only. It does not prove that Production has the same schema or row counts. The Preview branch is not permission to migrate Production. Re-run the same read-only inventory before any migration, and keep all new DDL on a disposable branch until the schema diff, rollback and test results have been reviewed.
