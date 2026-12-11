# Omni 360° Controlled Import & Provenance Design

**Status:** implementation contract plus isolated database guardrail rehearsal, 12 December 2026  
**Scope:** Android Contacts VCF, personal WhatsApp exports and WhatsApp Business Cloud source identities.  
**Safety:** no live imports or personal/WhatsApp payloads were staged. All write tests used synthetic data on a disposable Neon child branch.

## 1. Preview schema evidence

The Neon Preview branch `br-jolly-morning-bev7eorj` contains:

- `omni_import_batches`
- `omni_import_items`
- `omni_import_audit_events`
- `omni_source_identities`
- `omni_contact_field_provenance`

At the initial read-only audit, all five tables were empty. Existing constraints enforce supported source types, batch/item tenant consistency, contact ownership, idempotency within a batch, allowed review states, source-identity uniqueness and SHA-256 value hashes. Audit event ID is identity-generated.

The Preview audit found no non-internal triggers on the five tables. Database guardrails have since been authored in `migrations/20261212_guard_omni_import_integrity.sql` with rollback in `migrations/20261212_guard_omni_import_integrity.down.sql`. They have been rehearsed on disposable Neon child branch `br-wild-river-be9zuogl`, not applied to Preview or Production.

The same Preview-only aggregate check found zero rows in legacy `pfre_leads` and one row in canonical `pfre_crm_leads`. This is not a statement about Production or other branches. Preserve the legacy table and repeat reconciliation against the intended target before any future migration.

## 2. Canonical staging contract

### Batch

`omni_import_batches` is the parent for one source upload or synchronization run. It records tenant, source type, initiating app user, source filename/hash, safe metadata, counters and lifecycle status.

Supported source types:

- `android_contacts_vcf`
- `personal_whatsapp_export`
- `whatsapp_business_cloud`

Database-guarded batch transitions:

- `staged` → `processing`, `rejected` or `failed`
- `processing` → `ready_for_review`, `rejected` or `failed`
- `ready_for_review` → `partially_approved`, `completed`, `rejected` or `failed`
- `partially_approved` → `completed`, `rejected` or `failed`
- `completed`, `rejected` and `failed` are terminal.

The database also prevents batch identity changes, counter decreases, and approved + rejected counts exceeding item_count. Counters remain transactionally maintained by the application; this guardrail does not silently derive them from item rows. Clients must not set counters, organization IDs, actor IDs or terminal status directly.

### Item

`omni_import_items` represents one source entity/event, not necessarily one Contact. Its unique `(organization_id, batch_id, item_fingerprint)` index provides retry/idempotency protection inside a batch.

- `encrypted_payload` contains complete source payload only after application encryption with a versioned key.
- `safe_preview` contains a strict allowlist for reviewer display. Never include PAN, Aadhaar, raw WhatsApp message bodies, attachment contents, access tokens, secrets or unredacted source payloads.
- `source_item_key_hash` and `item_fingerprint` are keyed/hash-derived identifiers; never store raw provider IDs or phone numbers there.
- `candidate_contact_ids` and `match_signals` are tenant-local duplicate suggestions, not merge instructions.
- `resolved_contact_id` is populated only after authorized review.
- `validation_status`: `valid`, `warning`, `invalid`.
- `review_status`: `staged`, `needs_review`, `approved`, `rejected`, `committed`, `failed`.

Database-guarded item transitions:

- `staged` → `needs_review`, `approved`, `rejected` or `failed`
- `needs_review` → `approved`, `rejected` or `failed`
- `approved` → `committed` or `failed`
- `committed`, `rejected` and `failed` are terminal.

Item identity fields cannot be changed; encrypted payload and key version are write-once; they must be set together. Committed items require `committed_at`. Terminal items cannot be modified or deleted/truncated. Batches and items are retained for audit rather than physically deleted.

### Audit, identity and field provenance

- `omni_import_audit_events` is append-only at the database boundary: UPDATE, DELETE and TRUNCATE are rejected. Its actor foreign key uses RESTRICT so deleting an app user cannot mutate an immutable event. Prefer soft-deletion of app users.
- Append an audit row for each batch/item creation, review decision, edit, commit, merge approval/reversal and terminal batch transition.
- `omni_source_identities` uniquely binds one source account + source identity hash to one tenant Contact. Never infer a cross-account identity match solely from a phone number.
- `omni_contact_field_provenance` records source batch/item and SHA-256 of the normalized source value. Source attribution is immutable; `verification_status` may move once from `unverified` to `verified` or `rejected`. Its actor foreign key uses RESTRICT. Item reviewer references also use RESTRICT so terminal review records retain their reviewer. Prefer soft-deletion of app users. Record each verification decision in the append-only audit stream.

## 3. Guardrail rehearsal results

On disposable child branch `br-wild-river-be9zuogl`, synthetic test records were inserted and the following database checks passed:

- Audit event UPDATE, DELETE and TRUNCATE rejected.
- Invalid batch transition rejected.
- Approved/rejected counters exceeding item_count rejected.
- Batch counter decrement rejected.
- Invalid item transition rejected.
- Encrypted payload mutation rejected after ciphertext was stored.
- Committed item mutation rejected.
- Encryption key version without ciphertext rejected.
- Valid staged → processing → ready_for_review batch progression accepted.
- Valid staged → needs_review → approved → committed item progression accepted.

The rehearsal did not alter Preview or Production. The child branch contains only synthetic test data and guardrail DDL.

## 4. Required workflow

1. **Authorize:** derive `organization_id` and actor from authenticated TenantContext and verified app-user mapping. Ignore tenant/actor IDs supplied by the browser.
2. **Stage:** validate file type, size, source type and parser limits; compute source file SHA-256; create batch/items idempotently.
3. **Protect:** encrypt raw payload before persistence. Store only redacted safe preview. Record encryption key version. If encryption configuration is missing or invalid, fail closed and do not persist raw payload.
4. **Normalize:** canonicalize phone numbers and email addresses without discarding original source values from encrypted payload. Retain source account identity and timestamps where available.
5. **Match:** search only within the same organization. Use normalized phone/email and known source identity hashes to produce candidate matches and explainable signals. Never auto-merge contacts or overwrite verified contact fields.
6. **Review:** show safe preview, validation warnings and candidate Contacts. Require explicit decision per item: approve new Contact, link existing Contact, or reject. Conflicts require human review.
7. **Commit:** process only approved items. Revalidate tenant and selected Contact inside transaction. Use ContactWriteService/normalized channel repositories; write source identity and field provenance in same transaction; append audit event. Do not bypass duplicate confirmation.
8. **Reconcile:** update batch counters/status from persisted item outcomes. Failed items remain retryable without duplicating committed identities or provenance.
9. **Reverse:** never hard-delete imported Contacts or erase provenance. A future merge reversal must be an audited compensating operation with before/after references.

## 5. Data authority and conflict policy

- A manually verified value is not replaced by an unverified import.
- A verified source can propose a correction but still requires reviewer approval if target field is already verified or conflicts with another source.
- A Contact's primary phone/email is not automatically replaced merely because an imported record labels it primary.
- WhatsApp conversation/message imports do not create Contacts automatically unless a reviewer explicitly approves a Contact identity; message content is a separate restricted data class.
- WhatsApp Business Cloud synchronization must respect provider authorization, account ownership, consent and retention policy. Personal WhatsApp exports are not WhatsApp Business account data.
- Deceased, archived or soft-deleted Contacts remain part of historical/legal identity matching; imports must not silently reactivate them.

## 6. Security and release gates

- No plaintext raw payload in logs, exceptions, audit metadata, preview JSON or analytics.
- Encryption key material must come from managed server configuration, never a browser request or repository constant. Support key rotation through `encryption_key_version`.
- Restrict upload, review, commit, identity resolution and sensitive message access separately.
- Audit reviewer and actor identity; redact source content from logs.
- Apply source-specific retention/deletion policy, including provider terms and user consent.
- Rate-limit file upload and parser work; enforce decompression and item-count limits.
- Do not stage message bodies or attachments until separate access/retention policy is approved.
- Confirm the current encryption-key mechanism and rotation process on Preview; fail closed when absent. The previously deferred `PFRE_IDENTITY_ENCRYPTION_KEY` configuration remains a release blocker until verified in the server environment.
- Implement tenant-scoped repository/service and authorization policies.
- Add parser tests for malformed VCF, duplicate phone/email, invalid encoding, oversized files, malformed exports and replayed batches.
- Add tenant-isolation, idempotency, audit completeness, field-provenance and no-overwrite-of-verified-value tests.
- Rehearse stage/review/commit on disposable Neon child branch with synthetic data only.
- Prove rollback/reversal and verify no raw payload appears in logs or ordinary Contact 360 reads.
- Obtain explicit release approval before importing live personal/WhatsApp data or enabling Production synchronization.

**Current decision:** database guardrail migration is authored and has passed an isolated synthetic rehearsal, but it is not yet applied to Preview or Production. No import endpoint or automatic synchronization is enabled by this design. No live imports, Preview migration, Production migration or Production deployment is authorized by this document.
