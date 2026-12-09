# Omni 360° Contact Merge Preview — Read-only API specification

**Status:** Design checkpoint; no endpoint, merge writes, or database migration is enabled.  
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
