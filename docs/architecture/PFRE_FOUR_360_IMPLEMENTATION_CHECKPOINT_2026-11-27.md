# PFRECRM Four 360° — Implementation checkpoint

**Date:** 2026-11-27  
**Canonical repository:** `rattlescorpion/pfre-website`  
**Working branch:** `consolidate-pfre-omni`  
**Scope:** Source changes and isolated Neon Preview-child validation. No shared Preview migration, Production write, merge or deployment.

## Completed in this continuation

6. Created an isolated Neon validation branch `pfre-360-company-validation-2026-11-27` from Preview branch `pfre-unified-preview-2026-11-19`. Applied the Company 360° draft schema and RBAC permission seed in one transaction on that child branch only. All 19 schema statements and both RBAC statements succeeded; verified all eight tables and the four `companies.*` permissions, assigned to the existing owner role. The shared Preview branch and Production were not modified.
7. Added tenant-scoped `api/companies.js` with permission checks, company listing/profile aggregation, create/update, append-only registration records and soft-archive behavior.
8. Added the responsive `company-360.html` directory/profile/create screen and protected its route with `companies.view`.
9. Drafted and successfully tested 13 additional Contact 360° schema statements on the same isolated validation child branch: soft-archive fields, professions, qualifications, professional registrations, Contact↔Company employment links and timeline events. Inspected all five new tables and their tenant-aware foreign keys/check constraints.

1. Re-inspected the live Preview definitions for `contacts`, `contact_names`, `contact_phone_numbers`, `contact_email_addresses`, `contact_identity_documents`, `contact_relationships`, `branches`, `projects`, `properties` and `property_contact_links`.
2. Confirmed the existing tenant-aware Project→Property building/floor/unit references and Property→Contact ownership/relationship table.
3. Corrected the connected architecture document so it no longer describes those already-existing Preview relationships as missing.
4. Added a draft additive schema proposal for Company 360° and the shared phone/email endpoint registry:
   - `db/migrations/drafts/20261127_company_360_identity_registry.sql`
   - `docs/architecture/PFRE_COMPANY_360_IMPLEMENTATION_DRAFT.md`
5. Preserved existing production fallback behavior in `api/contacts.js`; no API or deployment behavior was changed.

## Confirmed implementation blockers

- Company 360 and Contact 360 API/UI source files are on the working Git branch, but have not yet been deployed or end-to-end tested against the shared Preview branch. The shared Preview branch does not yet contain the new Company/Contact 360 tables and permissions.

- No legal business-entity `companies` master exists. `organizations` is the SaaS tenant and `branches` are tenant office records; neither is a substitute.
- Contact phone/email tables are currently tenant-scoped per contact and do not implement the approved reusable endpoint registry.
- `api/contacts.js` currently writes the parent `contacts` row and raw JSON payload, not the complete normalized child-table model. Its DELETE path physically deletes a contact, which conflicts with the target legal/history retention policy. Do not expose a new UI that implies full Contact 360° lifecycle support until this is corrected.
- Production uses the legacy Contacts handler unless `PFRE_SAAS_TENANT_AUTH_ENABLED=true`; preserve this gate until a separately approved rollout.
- Project promoter remains free text in `projects.developer_name`; phase-wise MahaRERA registrations are not yet modeled.
- Property area columns require semantic reconciliation before adding RERA carpet/balcony/verandah/terrace/garage fields.

## Migration proposal status

The Company 360° schema and RBAC seed were successfully applied and inspected on the isolated child branch `pfre-360-company-validation-2026-11-27`, created from the intended Preview branch. All eight tables were confirmed and the four `companies.*` permissions were confirmed assigned to the existing owner role. The shared Preview branch was not changed, and Production was not changed. The earlier failed preparation attempt used the wrong base branch; it is superseded by this successful isolated validation. The migration remains a proposal until reviewed and separately applied to the shared Preview environment.

## Next execution sequence

1. Review the validated Company 360° migration and apply it to the shared Preview branch after approval.
2. End-to-end test Company 360° API and UI; add branch/contact/project relationship editing and audit events.
3. Refactor Contact 360° API persistence to transact across parent and normalized child tables; implement soft deletion and timeline/audit events before exposing editing.
4. Add Project phases, MahaRERA registration records, promoter/professional links and due-diligence tabs.
5. Build Property 360° over existing project/unit and property-contact relationships; complete area semantics, listing lifecycle and transaction timeline.
6. Add automated tests for tenant isolation, permissions, effective dates, ownership percentages, duplicate endpoint handling, audit history and API rollback.

## Release gates

- No Production schema change until Production schema equivalence, backup and explicit migration approval are confirmed.
- No PR auto-merge or deployment.
- No global endpoint match or cross-tenant identity disclosure to tenant users.
- Do not hard-delete contacts or ownership history.


## Additional execution — Contact lifecycle and Project phases

10. Updated `api/contacts.js` on `consolidate-pfre-omni`:
    - Requires the Contact 360 lifecycle migration capabilities before using the tenant API; returns an explicit 503 `CONTACT_360_MIGRATION_REQUIRED` if the environment has not received the migration.
    - GET excludes archived contacts and includes the contact timeline.
    - POST/PUT append a timeline event in the same transaction as the contact write.
    - DELETE now soft-archives the contact and appends an archive event; it no longer issues SQL DELETE.
    - The Production legacy handler fallback remains unchanged when `PFRE_SAAS_TENANT_AUTH_ENABLED` is not enabled.
11. Added `db/migrations/drafts/20261127_project_phase_rera_registry.sql`:
    - `project_phases`: independent phase-level MahaRERA registration, promoter company, status, dates and verification.
    - `project_phase_approvals`: authority approvals and validity/verification metadata.
    - `project_phase_professional_links`: tenant-scoped links to a contact or company professional, with role and registration reference.
    - Composite organization foreign keys prevent cross-tenant references; phase registration numbers are unique within an organization and authority.
12. Successfully applied all seven Project phase DDL statements on isolated child branch `pfre-360-company-validation-2026-11-27` and inspected the three tables, their indexes, checks and composite foreign keys. An initial validation caught a missing composite unique key on the phase parent; the draft was corrected and the complete transaction then succeeded.
13. Corrected `js/auth-guard.js` so `company-360.html` requires `companies.view` at the route guard as well as at the API.

## Current source and validation status

- Contact API lifecycle code: committed to the working branch; not yet executed against a database-backed API test harness. It deliberately fails closed until the Contact 360 migration is present in the target environment.
- Project phase registry: migration draft committed and schema validated on the isolated Preview child branch only. No phase records were created.
- Company route guard: committed. The Company API/page remain untested end-to-end against the shared Preview database.
- No migration was applied to shared Preview or Production. No deployment or merge was performed.
