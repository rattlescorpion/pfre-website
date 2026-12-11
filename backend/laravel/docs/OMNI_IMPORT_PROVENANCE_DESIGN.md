# Omni 360° Controlled Import & Provenance Design

**Status:** implementation contract / read-only Preview audit, 11 December 2026  
**Scope:** Android Contacts VCF, personal WhatsApp exports and WhatsApp Business Cloud source identities.  
**Safety:** no import rows were created and no source data was modified during this audit.

## 1. Preview schema evidence

The Neon Preview branch `br-jolly-morning-bev7eorj` already contains the following tenant-scoped import/provenance tables:

- `omni_import_batches`
- `omni_import_items`
- `omni_import_audit_events`
- `omni_source_identities`
- `omni_contact_field_provenance`

All five tables had zero rows at audit time. Their existing constraints enforce supported source types, batch/item tenant consistency, contact ownership, idempotency within a batch, allowed review states, source-identity uniqueness and SHA-256 value hashes. Audit event ID is identity-generated. A trigger inspection found no non-internal triggers on these tables; immutability, legal state transitions and counter consistency therefore need application enforcement and a separate database-hardening gate. Do not recreate these tables or introduce a parallel import schema.

The same read-only aggregate check found zero rows in legacy `pfre_leads` and one row in canonical `pfre_crm_leads` for the inspected Preview database. This is a Preview-only observation, not a statement about Production or other branches. It means there is currently no legacy lead population on this Preview branch to reconcile; preserve the legacy table and repeat the report against the intended target before any future migration.

## 2. Canonical staging contract

### Batch

`omni_import_batches` is the parent for one source upload or source synchronization run. It records the tenant, source type, initiating app user, source filename/hash, safe source metadata, counters and lifecycle status.

Allowed source types from the database constraint:

- `android_contacts_vcf`
- `personal_whatsapp_export`
- `whatsapp_business_cloud`

Allowed batch statuses:

- `staged` → `processing` → `ready_for_review`
- `ready_for_review` → `partially_approved` or `completed`
- Terminal outcomes: `completed`, `rejected`, `failed`

Status transitions must be enforced by the application; clients must not set counters, organization IDs, actor IDs or terminal status directly.

### Item

`omni_import_items` is one source entity/event, not necessarily one Contact. Its unique `(organization_id, batch_id, item_fingerprint)` index provides retry/idempotency protection inside a batch.

- `encrypted_payload` contains the complete source payload only after encryption with a versioned key.
- `safe_preview` contains a strict allowlist of fields suitable for reviewer display. Never include PAN, Aadhaar, raw WhatsApp message bodies, attachment contents, access tokens, secrets or unredacted source payloads.
- `source_item_key_hash` and `item_fingerprint` are keyed/hash-derived identifiers; do not store raw provider IDs or phone numbers in these fields.
- `candidate_contact_ids` and `match_signals` are tenant-local duplicate suggestions, not automatic merge instructions.
- `resolved_contact_id` is populated only after an authorized reviewer approves a link or a new Contact is committed.
- `validation_status`: `valid`, `warning`, `invalid`.
- `review_status`: `staged`, `needs_review`, `approved`, `rejected`, `committed`, `failed`.

### Audit, identity and field provenance

- Append an `omni_import_audit_events` row for each batch/item creation, review decision, edit, commit, merge approval/reversal and terminal batch transition. Its `id` is database-generated identity. The Preview audit found no non-internal triggers on these five tables, so append-only behavior is **not database-enforced** by a trigger in this branch; enforce it through application permissions/repositories and add a database-level immutability control before Production release.
- `omni_source_identities` uniquely binds one source account + source identity hash to one tenant Contact. Never infer a cross-account identity match solely from a phone number.
- `omni_contact_field_provenance` records the source batch/item and SHA-256 of the normalized source value for each field path. Verification state is one of `unverified`, `verified`, `rejected`.

## 3. Required workflow

1. **Authorize:** derive `organization_id` and actor from the authenticated TenantContext and verified app-user mapping. Ignore tenant/actor IDs supplied by the browser.
2. **Stage:** validate file type, size, source type and parser limits; compute source file SHA-256; create batch and items idempotently.
3. **Protect:** encrypt raw payload before persistence. Store only redacted safe preview. Record encryption key version. If encryption key/configuration is missing or invalid, fail closed and do not persist raw payload.
4. **Normalize:** canonicalize phone numbers and email addresses without discarding original source values from the encrypted payload. Retain source account identity and timestamps where available.
5. **Match:** search only within the same organization. Use normalized phone/email and known source identity hashes to produce candidate matches and explainable match signals. Never auto-merge contacts or overwrite verified contact fields.
6. **Review:** show a reviewer the safe preview, validation warnings and candidate Contacts. Require an explicit decision per item: approve new Contact, link to existing Contact, or reject. Conflicts require human review.
7. **Commit:** process only approved items. Revalidate the tenant and selected Contact inside the transaction. Use ContactWriteService/normalized channel repositories; write source identity and field provenance in the same transaction; append audit event. Do not bypass duplicate confirmation.
8. **Reconcile:** update batch counters/status from persisted item outcomes. Failed items remain retryable without duplicating committed identities or provenance.
9. **Reverse:** never hard-delete imported Contacts or erase provenance. A future merge reversal must be an audited compensating operation with before/after references.

## 4. Data authority and conflict policy

- A manually verified value is not replaced by an unverified import.
- A verified source can propose a correction but still requires a reviewer if the target field is already verified or conflicts with another source.
- A contact's primary phone/email is not automatically replaced merely because an imported record labels it primary.
- WhatsApp conversation/message imports do not create Contacts automatically unless a reviewer explicitly approves a Contact identity; message content is a separate restricted data class.
- WhatsApp Business Cloud synchronization must respect provider authorization, account ownership, consent and retention policy. Do not treat personal WhatsApp exports as WhatsApp Business account data.
- Deceased, archived or soft-deleted Contacts remain part of historical/legal identity matching; imports must not silently reactivate them.

## 5. Security and retention gates

- No plaintext raw payload in logs, exceptions, audit metadata, preview JSON or analytics.
- Encryption key material must come from managed server configuration, never a browser request or repository constant. Support key rotation through `encryption_key_version`.
- Restrict import permissions separately for upload, review, commit, identity resolution and sensitive message access.
- Audit reviewer and actor identity; redact source content from logs.
- Apply source-specific retention and deletion policy, including provider terms and user consent.
- Rate-limit file upload and parser work; enforce decompression and item-count limits.
- Do not stage message bodies or attachments until the separate access/retention policy is approved.

## 6. Release gates before enabling import writes

- Confirm the current encryption-key mechanism and rotation process on Preview; fail closed when absent.
- Implement tenant-scoped repository/service and authorization policies.
- Add parser tests for malformed VCF, duplicate phone/email, invalid encoding, oversized files, malformed exports and replayed batches.
- Add tenant-isolation, idempotency, audit completeness, field-provenance and no-overwrite-of-verified-value tests.
- Rehearse stage/review/commit on a disposable Neon child branch with synthetic data only.
- Prove rollback/reversal and verify no raw payload appears in logs or ordinary Contact 360 reads.
- Obtain explicit release approval before importing any live personal/WhatsApp data or enabling Production synchronization.

**Current decision:** staging tables are present, but no import endpoint or automatic synchronization is enabled by this design. This document authorizes no database writes, no live imports and no Production changes.
