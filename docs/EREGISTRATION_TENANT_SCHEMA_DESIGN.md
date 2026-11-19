# PFRE e-Registration tenant-safe schema design

**Status:** Proposed additive design — not applied to any database  
**Target:** Neon Preview branch `pfre-unified-preview-2026-11-19`  
**Canonical entities:** `public.organizations`, `public.app_users`, `public.properties`

## Why the imported Laravel migration cannot be used

The imported migration assumes:
- `properties.id` is an auto-incrementing bigint.
- a global unique `document_number`.
- no `organization_id`.
- PAN/Aadhaar columns named as ordinary strings.
- a publicly serializable `scan_copy_path`.

The actual PFRE schema has `properties.id varchar`, and every property belongs to an organization through `properties.organization_id uuid NOT NULL`. The Laravel migration would therefore have an incompatible property foreign key and no tenant boundary.

## Proposed registration table

Create a new organization-owned table only after the field list, workflow and document retention policy are approved. Proposed key fields:

| Field | Type | Rule |
|---|---|---|
| id | bigint generated identity or UUID | Primary key; decide consistently with module conventions |
| organization_id | uuid | Required FK to organizations |
| property_id | varchar | Required; must reference a property in the same organization |
| document_number | varchar | Unique within organization, not globally |
| party_one_name / party_two_name | varchar | Required |
| execution_date | date | Required |
| expiry_date | date | Nullable; must be on/after execution date |
| agreement_value | numeric(15,2) | Required, non-negative |
| stamp_duty_paid | numeric(15,2) | Required, non-negative |
| registration_fee | numeric(15,2) | Required, non-negative |
| gst_amount | numeric(15,2) | Non-negative; nullable or zero by business rule |
| pan_ciphertext | text | Encrypted at application layer; never returned in ordinary API resources |
| aadhaar_ciphertext | text | Encrypted at application layer; never returned in ordinary API resources |
| filing_status | varchar | Pending, Submitted, Approved, Rejected; constrained |
| filed_by_user_id | uuid | Optional FK to app_users for audit attribution |
| created_at / updated_at | timestamptz | Required |
| deleted_at | timestamptz | Soft-delete only |

The final primary key type should follow the chosen module standard. It must not imply that `property_id` is numeric.

## Tenant integrity

1. Add a unique constraint on `properties(organization_id, id)` if the existing schema does not already have one.
2. Add a composite FK from `e_registrations(organization_id, property_id)` to `properties(organization_id, id)`. This prevents cross-organization property references even if application code has a defect.
3. Add `UNIQUE(organization_id, document_number)`.
4. Every list, read, update, verification, export and delete query must filter by the authenticated `organization_id`.
5. Do not accept `organization_id` or `filed_by_user_id` from the request payload; derive them from the authenticated membership principal.
6. Approval is a separate permission. Creation always starts Pending. Only a membership with the approval permission can change the filing status.
7. A property must be checked against the active organization before creating or changing a registration.

## Document security

- Replace `scan_copy_path` in public resources with a private object-storage key held server-side.
- Store documents in a private bucket/container, not the public web root.
- Download through an authenticated, organization-scoped controller or short-lived signed URL.
- Validate MIME type, extension, file signature, size and malware-scanning result.
- Log uploads, downloads, replacements and deletion requests.
- Never accept an arbitrary storage path from a client.
- Define retention, legal hold, backup and permanent-erasure rules before launch.

## KYC and privacy

- Encrypt PAN and Aadhaar with an application-managed key outside the database.
- Do not log plaintext identifiers; do not include ciphertext or plaintext in ordinary API resources.
- Mask values for any authorized display; decryption requires a specific permission and audit event.
- Define key rotation and recovery procedures before production.
- Confirm applicable legal basis, consent/notice, retention and access rules with qualified Indian counsel before collecting Aadhaar or other identity data.

## Preview acceptance tests

- A registration for an organization A property cannot be created under organization B.
- Organization A cannot list, read, update, approve, export or download organization B registrations.
- A duplicate document number is rejected within one organization but may exist in another organization if business policy permits.
- A user without `e-registrations.approve` cannot approve, reject or otherwise change filing status.
- Suspended users, memberships and organizations cannot access records.
- Soft-deleted registrations are excluded from ordinary list/search.
- Private document URLs and KYC values are absent from ordinary API responses and logs.
- Existing project, property, contact and unit-configuration records remain unchanged.

## Release gate

Do not run the current imported `create_e_registrations_table` migration on Neon. Build a new additive migration from this reconciled design, review it, apply it only to the disposable Neon Preview branch, and compare schema/data before and after. No production migration is authorized by this document.
