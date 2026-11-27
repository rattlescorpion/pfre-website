# Contact 360° — normalized profile schema proposal

**Status:** Validated only on isolated Neon branch `pfre-360-company-validation-2026-11-27`; not applied to shared Preview or Production.

## Added schema proposal
- `contacts.deleted_at` and `contacts.deletion_reason` for archive/restore workflows without physical deletion.
- `contact_professions`: multiple current and historical professions/specializations.
- `contact_qualifications`: multiple qualifications, institutions, award year, certificate, validity and verification.
- `contact_professional_registrations`: authority/jurisdiction-aware registrations, including MahaRERA and other professional authorities.
- `contact_employment_links`: effective-dated Contact↔Company relationships and reporting-manager links.
- `contact_timeline_events`: tenant-scoped activity timeline with visibility classification.

## Existing tables reused
- `contacts`, `contact_names`, `contact_phone_numbers`, `contact_email_addresses`, `contact_identity_documents`, `contact_relationships`, `contact_address_links`.
- The reusable `contact_endpoint_assignments` registry from Company 360° is the target for explicit shared phone/email assignments.
- Existing `property_contact_links` remains the ownership/transaction relationship source; family relationships remain separate.

## Persistence rules
- Never physically delete a contact to represent archive, deceased or inactive status.
- Keep family relationships distinct from company employment and property ownership.
- Registration and qualification history is appendable and date-effective; verification status is explicit.
- Do not place PAN/Aadhaar or other identity numbers in timeline descriptions or source references.
- All queries and foreign keys remain organization-scoped.

## Required API work
Refactor `api/contacts.js` to transact parent and child updates, write communication endpoint assignments, append timeline events, and archive instead of physical DELETE. Preserve the Production legacy-handler feature flag until rollout is explicitly approved.
