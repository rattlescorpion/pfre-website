# Omni 360° Contact Merge — Relationship Inventory

**Status:** Read-only schema inventory; no merge or data mutation performed.  
**Inspected environment:** Neon Preview branch `pfre-unified-preview-2026-11-19` (`br-jolly-morning-bev7eorj`), database `neondb`.  
**Inspection date:** 9 December 2026.

## Purpose

This inventory is the prerequisite for a safe, reversible Contact 360 merge. A merge must preserve every relationship, tenant boundary, audit record, source identity, and dependent record. It must not delete the losing contact until restoration is demonstrably possible; the preferred model is a soft-merged/redirected contact with an immutable merge operation record.

## Observed foreign keys referencing public.contacts

The Preview schema returned **30 foreign-key constraints** referencing `public.contacts`. This list is based on PostgreSQL catalog metadata (`pg_constraint` / `pg_get_constraintdef`), not guessed from table names.

| Referencing table | Contact reference(s) | Delete rule | Merge consideration |
|---|---|---|---|
| contact_address_links | contact_id | CASCADE | Move or deduplicate address links; do not rely on cascade deletion. |
| contact_adoptions | child_contact_id, adoptive_parent_contact_id | RESTRICT | Preserve both directions; detect self-links and duplicate family edges. |
| contact_company_links | (organization_id, contact_id) | RESTRICT | Tenant-scoped; detect duplicate company associations and role conflicts. |
| contact_email_addresses | contact_id | CASCADE | Preserve endpoint metadata; deduplicate only with explicit conflict policy. |
| contact_employment_links | contact_id, reporting_contact_id | RESTRICT | Both employee and reporting-manager references must be remapped; prevent self-reporting cycles. |
| contact_endpoint_assignments | (organization_id, contact_id) | RESTRICT | Preserve ownership/assignment history and resolve uniqueness conflicts. |
| contact_family_audit_log | contact_id | CASCADE | Append-only audit history should remain attributable to the original subject; do not rewrite history without a separate immutable mapping. |
| contact_identity_document_access_events | (organization_id, contact_id) | RESTRICT | Preserve security audit attribution; do not rewrite historical access events. |
| contact_identity_documents | (organization_id, contact_id) | RESTRICT | Sensitive document ownership needs explicit review and access-control preservation. |
| contact_marriages | person_contact_id, spouse_contact_id | CASCADE / RESTRICT | Remap both sides; detect self-marriage and duplicate spouse pairs. |
| contact_names | contact_id | CASCADE | Preserve aliases; resolve duplicate normalized names without deleting source lineage. |
| contact_phone_numbers | contact_id | CASCADE | Preserve labels, verification and WhatsApp flags; detect duplicate endpoints. |
| contact_professional_registrations | (organization_id, contact_id) | RESTRICT | Preserve registration identifiers and verification status; resolve uniqueness collisions. |
| contact_professions | (organization_id, contact_id) | RESTRICT | Preserve profession history and primary designation semantics. |
| contact_qualifications | (organization_id, contact_id) | RESTRICT | Preserve qualification evidence and verification. |
| contact_relationships | person_contact_id, related_contact_id | CASCADE | Remap both sides; collapse duplicate edges only with a reversible mapping. |
| contact_timeline_events | (organization_id, contact_id) | RESTRICT | Keep historical event attribution immutable; expose merged-contact timeline through a read-time union or explicit association. |
| leave_license_parties | (organization_id, contact_id) | RESTRICT | Preserve registered party roles and signed-agreement history; requires legal-document safeguards. |
| omni_import_items | (organization_id, resolved_contact_id) | RESTRICT | Preserve staged-item resolution and original decision history. |
| omni_source_identities | (organization_id, contact_id) | RESTRICT | Preserve external identity ownership and prevent reassignment conflicts. |
| project_phase_professional_links | (organization_id, contact_id) | RESTRICT | Preserve project professional assignments and role history. |
| project_redevelopment_approvals | responsible_contact_id | SET NULL | Remap optional approver/responsible reference; preserve approval record. |
| project_redevelopment_documents | verified_by_contact_id | SET NULL | Preserve document verifier attribution; avoid rewriting signed/verified evidence. |
| project_redevelopment_members | contact_id | SET NULL | Preserve membership history and status. |
| project_redevelopment_milestones | responsible_contact_id | SET NULL | Preserve milestone responsibility history. |
| property_contact_links | (organization_id, contact_id) | RESTRICT | Preserve owner/tenant/buyer/seller/agent roles and property association dates. |

## Merge safety rules

1. **Same-organisation only.** Both source and destination contacts must belong to the active organisation. Every composite tenant key must remain intact.
2. **No physical deletion in the merge transaction.** The source contact must be retained with a merge state and destination pointer. A separate retention policy may later archive it after a defined period.
3. **Pre-merge snapshot.** Capture the complete source and destination contact rows, normalized endpoint rows, and every relationship row that will be changed. Snapshot payloads must be access-controlled and integrity-hashed.
4. **Relationship-by-relationship policy.** Each table needs a declared action: reassign, preserve historical attribution, keep both, deduplicate with reversible row mapping, or block pending manual review.
5. **Unique-key conflict preview.** Dry-run must identify all target-side unique/index conflicts before any write. It must not silently discard endpoints, company links, property roles, professional records, or family relationships.
6. **Self-reference and cycles.** Detect source/destination references that become self-links, duplicate reciprocal edges, reporting cycles, and duplicate marriage/adoption relations.
7. **Audit immutability.** Historical identity-document access events, timeline events, family audit events, approval records, and legal agreement history must retain original actor/subject attribution. Use merge association metadata rather than rewriting history.
8. **Atomicity and concurrency.** Lock both contacts in deterministic ID order and run the complete merge in one transaction. Recheck organisation, permissions, status and all conflict counts under lock.
9. **Idempotency.** Require a unique merge operation key. Repeating the same request must return the original result, not reassign rows or duplicate audit events.
10. **Restoration.** Store exact before/after row images and row-level movement maps. Undo must restore only rows changed by that operation, refuse if subsequent edits make restoration unsafe, and itself append an immutable audit event.
11. **Sensitive records.** Identity documents, access events, Leave & Licence parties and legally relevant records require explicit handling rules and must never be silently combined.
12. **Preview before write.** The first executable feature should be a read-only merge preview that reports affected-row counts, duplicate/conflict groups, protected historical references, and blockers. No merge write should be enabled until this preview and restoration tests pass.

## Schema gaps / items to verify before implementation

- The inspected Preview branch returned 30 contact-referencing foreign keys. Confirm the current migration head and compare with the repository migration before writing merge SQL.
- The inspected Preview schema did not return a foreign key for `omni_contact_field_provenance`; verify whether this table exists in the active branch and whether its migration has been applied before including provenance in merge handling.
- Audit columns and row uniqueness rules must be inspected for every listed table; this inventory does not authorize a generic mass-update.
- Search for contact IDs stored in JSON/text columns or external systems that are not protected by a foreign key.
- Confirm any legacy tables, views, triggers, RLS policies, and application caches that reference contacts.
- The source identity key is currently organisation + source type + source account key + identity hash. A conflicting existing identity must block a merge/link operation rather than be reassigned.

## Explicitly not performed

- No Preview or Production data was changed.
- No contacts were merged, deleted, re-parented, or rewritten.
- No schema migration was applied.
- No Production database was accessed for this inventory.
