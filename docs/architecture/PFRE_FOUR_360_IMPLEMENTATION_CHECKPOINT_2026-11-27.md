# PFRECRM Four 360° — Implementation checkpoint

**Date:** 2026-11-27  
**Canonical repository:** `rattlescorpion/pfre-website`  
**Working branch:** `consolidate-pfre-omni`  
**Scope:** Preview schema and source-code inspection only. No Production deployment or database writes.

## Completed in this continuation

1. Re-inspected the live Preview definitions for `contacts`, `contact_names`, `contact_phone_numbers`, `contact_email_addresses`, `contact_identity_documents`, `contact_relationships`, `branches`, `projects`, `properties` and `property_contact_links`.
2. Confirmed the existing tenant-aware Project→Property building/floor/unit references and Property→Contact ownership/relationship table.
3. Corrected the connected architecture document so it no longer describes those already-existing Preview relationships as missing.
4. Added a draft additive schema proposal for Company 360° and the shared phone/email endpoint registry:
   - `db/migrations/drafts/20261127_company_360_identity_registry.sql`
   - `docs/architecture/PFRE_COMPANY_360_IMPLEMENTATION_DRAFT.md`
5. Preserved existing production fallback behavior in `api/contacts.js`; no API or deployment behavior was changed.

## Confirmed implementation blockers

- No legal business-entity `companies` master exists. `organizations` is the SaaS tenant and `branches` are tenant office records; neither is a substitute.
- Contact phone/email tables are currently tenant-scoped per contact and do not implement the approved reusable endpoint registry.
- `api/contacts.js` currently writes the parent `contacts` row and raw JSON payload, not the complete normalized child-table model. Its DELETE path physically deletes a contact, which conflicts with the target legal/history retention policy. Do not expose a new UI that implies full Contact 360° lifecycle support until this is corrected.
- Production uses the legacy Contacts handler unless `PFRE_SAAS_TENANT_AUTH_ENABLED=true`; preserve this gate until a separately approved rollout.
- Project promoter remains free text in `projects.developer_name`; phase-wise MahaRERA registrations are not yet modeled.
- Property area columns require semantic reconciliation before adding RERA carpet/balcony/verandah/terrace/garage fields.

## Migration proposal status

The SQL file is a draft, not an applied migration. An automated migration-preparation attempt did not complete because the runner's base-branch key constraints did not match the Preview schema snapshot. No successful migration was applied and no Production change occurred. The SQL must be reconciled against the exact target Preview branch and run on a disposable branch before it can be approved.

## Next execution sequence

1. Resolve tenant composite-key prerequisites and validate the Company/communication migration against a disposable branch based on the intended Preview branch.
2. Implement tenant-scoped Company 360° APIs and UI with registration, branch, Contact role and Project promoter tabs.
3. Refactor Contact 360° API persistence to transact across parent and normalized child tables; implement soft deletion and timeline/audit events before exposing editing.
4. Add Project phases, MahaRERA registration records, promoter/professional links and due-diligence tabs.
5. Build Property 360° over existing project/unit and property-contact relationships; complete area semantics, listing lifecycle and transaction timeline.
6. Add automated tests for tenant isolation, permissions, effective dates, ownership percentages, duplicate endpoint handling, audit history and API rollback.

## Release gates

- No Production schema change until Production schema equivalence, backup and explicit migration approval are confirmed.
- No PR auto-merge or deployment.
- No global endpoint match or cross-tenant identity disclosure to tenant users.
- Do not hard-delete contacts or ownership history.
