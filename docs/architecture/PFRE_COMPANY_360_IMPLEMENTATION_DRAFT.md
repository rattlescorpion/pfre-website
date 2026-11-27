# Company 360° — Preview migration proposal

**Status:** Schema and RBAC seed successfully validated on isolated child branch `pfre-360-company-validation-2026-11-27` from the PFRE Preview branch. Not applied to shared Preview or Production.
**Repository:** `rattlescorpion/pfre-website`, branch `consolidate-pfre-omni`.

## What this adds

- A legal business entity master distinct from SaaS `organizations`.
- Links from existing tenant `branches` to legal companies without changing branch ownership.
- Multiple company registrations (including state-specific GSTIN records).
- Effective-dated Contact↔Company roles and Project↔Company roles.
- A reusable phone/email endpoint registry using keyed normalized hashes and encrypted values, with tenant-scoped assignment rows for contacts and companies.

## Compatibility with verified Preview

- Existing `contacts.id` and `projects.id` remain varchar; the draft uses matching varchar foreign keys.
- `organization_id` remains the tenant boundary.
- Existing `branches` are not reinterpreted as legal companies.
- Existing `contacts.primary_phone`, `contacts.email`, child phone/email tables and `projects.developer_name` are retained; no automatic backfill or destructive conversion is proposed.
- Existing `properties.project_id` and `property_contact_links` remain the foundation for Property 360°.

## Required safeguards before applying

1. Review SQL against a fresh Preview schema snapshot and run on a disposable Neon branch first.
2. Implement HMAC-SHA-256 normalization with a server-held secret and application-side authenticated encryption. Do not use plain SHA-256 for phone/email.
3. Never expose cross-organization endpoint matches, assignment counts, contact names or company names. Global deduplication is an internal registry only.
4. All reads/writes must use `getTenantContext`, permission checks, tenant predicates and composite foreign keys.
5. Add audit events for endpoint assignment/revocation and company/contact/project relationship changes.
6. Reconcile and manually approve legacy phone/email/developer-name mappings; never infer ownership from a matching string.
7. Add cross-tenant isolation, duplicate endpoint, effective-date, registration and rollback tests.
8. Do not apply to Production until Production schema equivalence, backup and migration approval are independently confirmed.

## Deliberately not included

- Project phases and phase-wise MahaRERA registration: separate additive migration.
- Company documents and contact professional qualifications/registrations: separate normalized modules.
- Property measurement changes: requires semantic audit of current carpet/built-up/MOFA/builder/super-built-up fields first.


## Validation outcome (2026-11-27)

- All 19 schema statements succeeded in a single transaction on the isolated Preview child branch.
- Verified the eight expected tables and their tenant-aware foreign keys and constraints.
- The four `companies.view/create/update/delete` permissions were seeded and assigned to the existing `owner` role on the isolated branch.
- The working repository now contains `api/companies.js`, `company-360.html`, and a route guard requiring `companies.view`.
- No company/contact/branch/project data was inserted, updated or deleted. No shared Preview or Production schema was changed.
- End-to-end API/UI tests and shared Preview rollout remain pending.
