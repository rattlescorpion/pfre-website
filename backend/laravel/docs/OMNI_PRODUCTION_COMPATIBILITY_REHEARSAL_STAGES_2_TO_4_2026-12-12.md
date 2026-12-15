# Omni 360° Production Compatibility Rehearsal — Stages 2–4

Date: 2026-12-12

## Environment boundary

All DDL/DML described here was executed only on the disposable Neon child branch:

- Project: `spring-surf-95212426`
- Parent Production branch: `br-rough-shape-b5wlkrbs`
- Rehearsal branch: `br-snowy-block-b5xyjpk0` (`omni-prod-compatibility-rehearsal-2026-12-12`)

The Production parent was not modified. At final verification it still had only `contacts` and `properties`, with 0 contacts and 4 properties; `organizations` remained absent. No migration ledger was created. No Render or Production deployment occurred.

## Stage 2 — legacy Contact/Property compatibility

Added tenant ownership to the existing legacy tables, preserving their original table names and IDs. Added nullable Project/building/floor/unit references and canonical scalar fields. Legacy area columns `carpet_area` and `built_up_area` were widened from integer to numeric. Contacts gained the six canonical compatibility fields, including `organization_id` and team-member assignment.

The rehearsal organization is a PFRE tenant created on this branch only. Do not reuse its UUID on Production; the Production bootstrap must create and verify its own organization identity.

### Data preservation

- Properties: 4 rows before and after; 4 distinct original IDs.
- All 4 rows assigned to the rehearsal PFRE tenant; 0 unowned.
- All 4 remain active under legacy `is_deleted=false`.
- All 4 have `project_id`, `building_id`, `floor_id`, and `unit_configuration_id` NULL.
- All 4 have `publication_status='draft'`; 0 active rows are exposed by a `publication_status='published'` feed query.
- Contacts remain 0 rows.
- Comparing every original property field after excluding the newly added fields showed no value differences. The aggregate JSONB MD5 changed after integer-to-numeric type widening, so the earlier exact byte-hash comparison is not a valid equality proof for this stage. Use stable IDs plus field-by-field value reconciliation and numeric-scale-aware comparisons in any future release rehearsal.

The conservative `draft` state avoids falsely claiming the legacy records passed the new publication workflow. It also means a new canonical published-only feed would return no listings until an authorized publication action occurs. Do not switch the live website to a published-only filter until the four listings have been reviewed and deliberately published.

## Stage 3 — Project 360° and team prerequisites

Created empty tenant-scoped tables for:

- `projects`
- `project_buildings`
- `project_floors`
- `project_unit_configurations`
- `pfre_team_members`

Added composite organization-aware foreign keys from Properties to Project/building/floor/unit configuration and from Contacts to assigned team members. No actual PFRE project, building, floor, unit configuration or team member was fabricated. Final rehearsal counts for all five tables were zero.

A synthetic chain was inserted and queried successfully: Project → Building → Floor → Unit Configuration → Property. The synthetic rows were then deleted. The final counts for all five tables were zero.

## Stage 4 — Contact 360° communication channels and timeline

Created tenant-scoped `contact_phone_numbers`, `contact_email_addresses`, and `contact_timeline_events` tables. Their contact foreign keys include `organization_id`, preventing a child record from linking to a contact in another tenant.

A synthetic Contact with one phone, one email and one internal timeline event was inserted and queried successfully. All synthetic records were then deleted. Final counts for Contacts and all three child tables were zero. PAN and raw identity payloads were not copied into the channel/timeline tables.

## Verification and CI

Exact current PR head at verification: `391f6414fdf5e1c0eacae6d3fcccf6889a9f1ace`.

- Laravel backend tests: success — run [48945626429](https://github.com/rattlescorpion/pfre-website/actions/runs/48945626429).
- PFRE Laravel CI: success — run [48945626502](https://github.com/rattlescorpion/pfre-website/actions/runs/48945626502).
- Vercel check: success — [deployment/check](https://vercel.com/rattlescorpion/pfre-website/J2KU8mRj1G5hEF2zy7rPCpTsDouQ).
- PR #9 remains draft, open, unmerged.

These CI results validate the repository head's configured workflows. They do not prove that the manually executed rehearsal DDL is identical to every committed SQL baseline artifact or that a Render deployment occurred.

## Outstanding engineering gates

1. Reconcile the committed Stage 2–4 SQL baseline files byte-for-byte and semantically with the actual rehearsal DDL and the canonical Preview schema. The rehearsal was executed through transactional SQL calls; do not represent the current baseline files as production-ready or fully validated until this reconciliation is completed.
2. Run the exact committed SQL artifacts, in order, on a newly created disposable branch from the untouched Production parent. Validate idempotency only if explicitly designed, rollback, all FKs/checks, and application compatibility.
3. Add a second synthetic organization and test that cross-tenant Project, Property, Contact, phone/email, timeline, and team assignment references are rejected.
4. Exercise the actual Laravel repository/controller paths against the rehearsal database; SQL-only relationship smoke tests are not a substitute.
5. Trace the live public website's current listing read filters and document how listings will be republished through the authorized workflow. The draft state is intentionally conservative.
6. Reconcile area units/casts and display-price semantics before mapping numeric values into public feeds.
7. Keep Production DDL/DML, PR merge, Render deployment, and Vercel Production deployment gated. No release authorization is implied by this rehearsal report.


## Public catalogue read-path inspection

The repository's active public read path was traced after the rehearsal:

- `api/properties.js` reads PostgreSQL rows only when `publication_status='published'` and `is_deleted=FALSE`. If the publication column is absent, it fails closed for PostgreSQL and uses the curated catalogue.
- The same endpoint separately reads `data/properties.json`, merges it with eligible PostgreSQL rows by immutable property ID, and removes IDs marked deleted in PostgreSQL.
- The current checked-in JSON catalogue contains exactly four active entries. Its four IDs match the four existing Production property IDs.
- Therefore, the rehearsal's conservative `draft` status does not remove these four entries from the current public JSON catalogue. It does mean the PostgreSQL source contributes zero of the four until an authorized publish action is performed.
- `api/manage-property.js` admin list filters by tenant and `is_deleted=FALSE`; it does not require publication status for the admin list. Its publish/unpublish action uses a row lock, updates publication timestamps/status, and inserts a publication event.

This supports retaining the JSON catalogue as the public source during migration. Do not remove that fallback or switch catalogue source until all four IDs and their public details have been reconciled and a controlled publish path has been tested.

The website write handlers currently validate `carpetArea` and `builtUpArea` as whole integers. The new database numeric types are a safe widening for existing integer values, but accepting fractional area values would require coordinated handler, validation, and UI changes. Keep area units explicit (the current UI labels these values as sq.ft.) and do not reinterpret legacy values as another area unit.


## Exact committed baseline replay and cross-tenant negative tests

A second disposable branch was created directly from the untouched Production parent:

- `omni-prod-artifact-replay-2026-12-12`
- Branch ID: `br-lingering-breeze-b5z58xtq`
- Parent: `br-rough-shape-b5wlkrbs`

The exact committed SQL files were then executed in order, with each file's statements parsed and run transactionally:

1. `001_pfre_organization_tenant_ownership.sql`
2. `002_omni_contact_property_compatibility.sql`
3. `003_omni_project_inventory_and_team_prerequisites.sql`
4. `004_omni_contact_channels_and_timeline.sql`

All four scripts completed successfully on this fresh branch. This closes the earlier artifact-replay blocker for syntax and dependency ordering on the tested Production baseline.

A second synthetic organization was then created temporarily. Five cross-tenant negative cases were attempted and correctly rejected by PostgreSQL foreign keys:

- Property in tenant B referencing a Project owned by tenant A.
- Contact in tenant B assigned to a Team Member owned by tenant A.
- Phone number in tenant B attached to a Contact owned by tenant A.
- Email address in tenant B attached to a Contact owned by tenant A.
- Timeline event in tenant B attached to a Contact owned by tenant A.

The post-test query returned zero rows for all five invalid inserts. All synthetic test records and the temporary second organization were deleted.

Final artifact-replay branch counts: 1 PFRE organization; 4 original Properties; 0 Contacts; 0 Projects, Buildings, Floors, Unit Configurations, Team Members, phone numbers, email addresses, timeline events or publication events. All four original Property IDs matched the Production parent exactly, and field-by-field comparisons of every original field returned zero value differences.

Production parent re-check remained unchanged: 0 Contacts, 4 Properties, no Organizations table. No Production DDL/DML occurred.

This proves that the committed baseline scripts execute in order on a fresh clone and that the tested tenant foreign keys reject the listed cross-tenant references. It does not yet prove Laravel application integration, a complete public feed cutover, or Production release readiness.


## Application query compatibility checks

The SQL statements used by the repository's public and tenant-admin paths were also executed against the exact artifact-replay branch:

- The PostgreSQL public feed projection from `api/properties.js` executed successfully and returned zero DB rows, as expected while all four legacy listings remain `draft`.
- The tenant-admin property list query returned all four original non-deleted PFRE properties, with their original IDs and draft status.
- The Project 360 inherited-location query executed successfully. All four standalone legacy properties correctly returned NULL project-derived location values while preserving their own legacy locality fields.
- The Contact 360 tenant-scoped read executed successfully and returned zero rows, matching the empty legacy Contact table.

The repository already has Laravel feature tests for Project location inheritance, cross-tenant Project lookup, Contact channel/timeline writes, Project structure controllers and Team Member reads. CI runs those tests, but the CI test database is not this disposable Neon replay branch. Therefore these checks are SQL/query-shape compatibility checks, not a full Laravel runtime integration test against Neon.
