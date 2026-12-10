# Omni 360° Contact Merge Preview — Read-only API specification

**Status:** Read-only Preview endpoint implemented on the consolidation branch; integration/security tests and permission verification remain pending. No merge writes are enabled.  
**Environment inspected:** Neon Preview branch `br-jolly-morning-bev7eorj`, project `nameless-morning-40071811`.  
**Date:** 9 December 2026.

## Purpose

Provide an authenticated, organisation-scoped, non-mutating preview before any Contact 360 merge. This endpoint must never update, delete, soft-delete, or reassign records. Its output is a decision aid, not permission to merge.

## Proposed route and contract

- Route: `POST /api/contact-merge-preview`
- Permission: dedicated `contacts.merge.preview` (grant only to authorised administrators; do not silently alias `contacts.update`).
- Authentication and tenant: use the existing signed-session `getTenantContext`; derive organisation and actor exclusively from that context.
- Request: `{ "sourceContactId": "...", "targetContactId": "..." }`.
- Reject missing, malformed, identical IDs; require both contacts to exist, be active/not deleted, and belong to the active organisation.
- Response contains only masked contact summaries, relation counts, conflict counts, blockers and a preview identifier/hash. Never return PAN/Aadhaar, document values, phone/email values, encrypted payloads, raw JSON, message bodies, or document metadata.
- Set `Cache-Control: no-store, private`; require same-origin/CSRF protections consistent with existing authenticated write APIs.
- Run all reads in a single `REPEATABLE READ READ ONLY` transaction. No row locks or writes are permitted in this preview endpoint.

## Preview output

1. Source and target masked identity summaries (display name and stable internal IDs only).
2. Existence, organisation, lifecycle and deletion-state checks.
3. Per-FK relation counts for source and target, including each referencing column separately where a table has multiple contact references.
4. Protected-history counts: family audit, identity-document access events, timeline events, signed Leave & Licence parties, project approvals/documents, and import audit references. These remain attached to their original subject and are not reassigned by a merge.
5. Self-reference/cycle warnings: relationships that would become source=target, reciprocal duplicate edges, adoption/marriage self-links, and reporting-manager cycles.
6. Unique-index collision checks. Start with exact supported simple btree unique indexes; if a relevant unique index is partial, expression-based, or cannot be evaluated safely, return an explicit unsupported/manual-review blocker rather than assuming no conflict.
7. Source-identity collisions: an external identity already attached to the target must be reported as a conflict; never reassign it automatically.
8. An overall `mergeAllowed: false` until every dependency has a documented action policy and reversible write/undo implementation has passed tests. The preview may report `candidateForReview`, never `safeToMerge`.

## Schema facts verified on Preview

- PostgreSQL catalog query returned 30 FK constraints referencing `public.contacts`, spanning 25 distinct dependent tables. Expanding composite FK constraints by column yielded 45 source/target column mappings.
- Some relationships use composite tenant FKs `(organization_id, contact_id) → contacts(organization_id,id)`; others use legacy single-column FKs to `contacts(id)`. Every count must be tenant-scoped, and legacy single-column relations require an organisation join through the related contact or table organisation column.
- `contact_address_links` has a unique key on `(contact_id,address_record_id,address_role)`; merging can collide on address+role.
- `omni_source_identities` has a unique key on `(organization_id,source_type,source_account_key,source_identity_hash)`; a duplicate source identity attached to a different contact is a hard conflict.
- `omni_import_items` has unique batch/item idempotency constraints; its resolved-contact association must remain historically attributable.
- `contact_company_links` and `contact_employment_links` have soft-delete-aware non-unique indexes, not uniqueness guarantees. Do not invent a unique rule for them.
- Two user-defined immutable triggers exist on `contact_identity_document_access_events`: one blocks UPDATE/DELETE and one blocks TRUNCATE. The merge must never attempt to reassign or rewrite these records. No other user-defined triggers were returned for the inspected FK-dependent tables; recheck all trigger types and partition/inheritance relationships immediately before implementation.
- RLS is disabled and no policies are defined on the 27 inspected contact/dependent tables. Tenant isolation is therefore entirely application-enforced in this environment; the preview endpoint must scope every query by the active `organization_id` and must not rely on database RLS.
- No public views referencing `contacts` were returned by the catalog query. JSON/array and free-text references still need a targeted application/data inventory: `contacts.raw_json`, `contact_family_audit_log.changed_fields`, `contact_identity_document_access_events.metadata`, and `omni_import_items.candidate_contact_ids` require explicit preservation/interpretation rules.
- `omni_contact_field_provenance` was not present in the inspected Preview table listing, despite the current import commit code referencing it. Resolve this schema/code mismatch before enabling imported-contact commits or merge provenance handling.
- The inspected schema contains no merge-operation, merge-snapshot, or undo tables. Do not apply a migration until the full data model and retention/encryption approach are reviewed.

## Required implementation sequence

1. Complete schema inventory for all 25 dependent tables: columns, FK mapping, unique and exclusion constraints, triggers, RLS, policies, views, JSON/text references, and application-level references.
2. Implement and test the read-only endpoint only.
3. Add fixture-based tests for tenant isolation, absent/deleted contacts, each FK type, multiple FKs per table, unique collisions, cycles, protected history, source identity conflicts, and unsupported indexes.
4. Review the preview output and policy with the product owner.
5. Separately design merge operation/snapshot/row-movement tables with encrypted sensitive snapshots, checksums, actor attribution, idempotency, retention and restore preconditions.
6. Implement writes only in a later reviewed change. Keep source contacts soft-merged/redirected; never physically delete them in the merge transaction. Preserve immutable historical attribution. Undo only rows changed by that operation and refuse unsafe restores after conflicting subsequent edits.

## Release gates

- No production access or migration.
- No actual contact merges in this phase.
- No raw personal exports or sensitive identity data in test fixtures.
- The merge feature remains disabled until preview, transaction, rollback and restoration tests pass.


## Additional catalog/reference inventory — 9 December 2026

- Re-enumerated all indexes and constraints on `contacts` plus every FK-dependent table. The catalog returned 90 indexes: 54 non-unique and 36 unique. Eight non-unique indexes are partial; no unique index in this inspected set is partial or expression-based. The endpoint must still detect collisions against the exact unique keys and recheck the catalog at implementation time.
- Rechecked all user-defined triggers across the same relation set. The only user-defined triggers returned are the two immutable identity-document access-event triggers recorded above.
- The FK-dependent relation set and `contacts` all report RLS disabled. No tenant security can be inferred from database policies.
- Read-only JSON key inventory found the following top-level `contacts.raw_json` keys in existing rows: `addresses`, `createdAt`, `dates`, `emails`, `groups`, `id`, `name`, `notes`, `organization`, `phones`, `relationship`, `rems`, `updatedAt`, and `websites`. No raw values were selected or exported. Preserve this payload byte-for-byte during any future merge unless a separately reviewed field-level reconciliation is approved; do not treat arbitrary nested content as safe to rewrite.
- No populated rows were returned for the inspected family-audit `changed_fields`, identity-access `metadata`, or Omni import JSON metadata key scans, so their future key structures remain unknown and must be treated as opaque historical payloads.
- `omni_import_items.candidate_contact_ids` currently has zero populated arrays in Preview. When populated, preserve candidate lists as historical matching evidence; do not rewrite them during merge. `resolved_contact_id` and source identity records retain their own explicit attribution policies.
- Application-level review confirms the existing JavaScript Contacts API derives organisation and actor from `getTenantContext`, and checks permissions with `requirePermission`. The Laravel website API uses a separate signed-session principal and middleware. The proposed preview endpoint must be placed in the correct deployed API surface and must not mix these authentication models.
- The JavaScript permission context is populated from database `permissions.permission_key` via role assignments. A dedicated `contacts.merge.preview` permission therefore requires a reviewed seed/grant path; do not silently substitute `contacts.update`.
- The existing Contacts API has a shared Vercel function/resource dispatcher and a Production legacy fallback. Any new resource route must be Preview-only/fail-closed until its own schema, auth and tests are verified.
- This remains a catalog and source review only. No schema/data writes, API changes, contact merges or Production operations were performed.


## Read-only endpoint implementation checkpoint — 9 December 2026

- Added `POST /api/contact-merge-preview`, routed through the existing shared Contacts serverless function to avoid consuming another Vercel Function slot.
- The handler derives organisation and actor from the signed-session tenant context and requires the dedicated `contacts.merge.preview` permission. It does not alias `contacts.update`.
- The handler is fail-closed in Production, validates distinct contact IDs, checks both contacts in the active organisation and rejects archived contacts.
- All relationship reads run in one PostgreSQL `REPEATABLE READ READ ONLY` transaction. The endpoint discovers FK references from PostgreSQL catalog metadata, counts each referencing contact column separately and applies organisation scoping to every count.
- The preview reports protected-history references and checks the known address-link and source-identity unique-key collisions. It returns only internal IDs, display names, counts, a deterministic preview hash, blockers and `mergeAllowed: false`; it does not return endpoint values, identity-document values, raw JSON or message bodies.
- Added the permission catalog entry in Neon Preview branch `br-jolly-morning-bev7eorj` and granted it only to PFRE's `owner` role. No admin/member/agent role grant was added. The matching Preview-only SQL seed is committed at `database/neon/preview-only/006_contacts_merge_preview_permission.sql`.
- Read-only verification confirmed the FK catalog query returns 30 contact-reference mappings and that all 30 referencing tables expose `organization_id`. Preview contacts currently have `life_status='unknown'`; that field describes the person's life status, not whether the contact record is active, so the endpoint uses `deleted_at` for archive eligibility.
- Important limitations: self-reference/cycle analysis, complete unique-index evaluation, unsupported-index detection, fixture/integration tests and authenticated browser verification remain pending. The endpoint deliberately includes blockers for these gaps and for the absence of reversible merge writes/snapshots.
- No contact rows were changed, no merge was performed, and Production was not accessed or modified. Keep the PR draft/unmerged.

- Tenant-isolation hardening: every FK count now checks both the referencing row's `organization_id` (when present) and the referenced contact's `organization_id`, covering legacy single-column FKs as well as composite tenant FKs.


## 10 Dec 2026 continuation — CI correction and provenance schema

- Fixed the prior CI failure: the unit test imported the full handler, which imports the PostgreSQL pool and requires the `pg` package. Extracted pure ID-validation and SQL-identifier quoting helpers into `lib/contact-merge-preview-utils.js`; tests now import the database-free module.
- The next workflow run reached successful completion for the Laravel/PostgreSQL migration validation job and the source/unit-test job, including the 38-test Node suite. The independent Render container build was still running at the last check. This run predates the newest self-reference scan and provenance migration commits, so it is not the final branch-head CI result.
- Added a read-only self-reference risk scan for contact relationships with multiple contact foreign keys (adoptions, employment reporting, marriages and contact relationships). Counts are organisation-scoped. Any found risk is surfaced; transitive multi-hop cycle analysis remains a blocker.
- Completed a fresh unique-index review across the dependent tables. The contact-related collision keys requiring explicit merge policy are the address-link key and Omni source-identity key; both are checked by the endpoint. Primary-key-only indexes and import/provenance idempotency keys do not change when a contact reference is replaced.
- Added `migrations/20261210_create_omni_contact_field_provenance.sql`. It stores source attribution and a SHA-256 digest only, never the imported plaintext value. It has organisation-scoped FKs to Contact, Import Batch and Import Item, actor FK, verification-state checks and source-field idempotency.
- Applied the provenance table and indexes to Neon Preview branch `br-jolly-morning-bev7eorj` only, then verified all 11 columns, 20 constraints, both indexes and the composite tenant FKs. The table is empty. No contact/import rows were created.
- The import commit's prior missing-table reference is now aligned with the Preview schema. Import remains disabled pending authenticated end-to-end tests, encryption round-trip through the actual API, provenance insertion rollback tests and final branch-head CI.
- No Production schema or data was changed. PR #4 remains draft/unmerged. Merge writes remain disabled; `mergeAllowed` remains false.


## 10 Dec 2026 continuation — permission unit-test coverage

- Added isolated tests for the dedicated `contacts.merge.preview` permission check. They verify that `contacts.update` does not authorise merge preview, an explicit grant does, and missing/malformed permission contexts fail closed.
- Added the test to the branch CI Node test command. This is unit coverage for the permission primitive, not a substitute for signed-session/API integration tests or an authenticated browser test.
- Read-only Preview data check found zero rows in `contact_relationships`, `contact_employment_links`, `contact_adoptions` and `contact_marriages`. No relationship-type values are available to establish directionality for the generic relationship table. Therefore multi-hop cycle analysis remains a blocker; no speculative relationship semantics have been introduced.
- No contact data or Production resources were changed. Import and merge operations remain disabled; PR #4 remains draft/unmerged.


## 10 Dec 2026 continuation — isolated API-handler coverage

- Refactored the read-only preview handler to expose a dependency-injected factory for deterministic tests; the deployed default export continues to use the real PostgreSQL pool, signed-session tenant resolver and environment configuration.
- Added synthetic-fixture handler tests for unauthenticated and insufficient-permission denial before database access, Production fail-closed behaviour, malformed/identical IDs, tenant-scoped contact lookup, read-only transaction boundaries, absence of mutation SQL, safe response fields and client release.
- The test injects a controlled tenant-context resolver and a fake PostgreSQL client. It validates handler permission enforcement and tenant scoping, but it does **not** exercise cryptographic signed-session verification or a live PostgreSQL instance. Those remain explicit authenticated integration/E2E gates.
- Updated CI to install the root API runtime dependencies before the Node handler suite, then include the new handler tests. Run 48593569874 passed all three jobs before this test was added. The new current-head workflow run must pass before treating this change as validated.
- No production data, Preview contact data, imports or merge operations were changed. mergeAllowed remains false; PR #4 remains draft/unmerged.
