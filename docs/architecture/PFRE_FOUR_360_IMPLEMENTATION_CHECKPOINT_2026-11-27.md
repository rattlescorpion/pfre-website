# PFRECRM Four 360° — Implementation checkpoint

**Date:** 2026-11-27  
**Canonical repository:** `rattlescorpion/pfre-website`  
**Working branch:** `consolidate-pfre-omni`  
**Scope:** Source changes and isolated Neon Preview-child validation. No shared Preview migration, Production write, merge or deployment.

## Completed in this continuation

6. Created an isolated Neon validation branch `pfre-360-company-validation-2026-11-27` from Preview branch `pfre-unified-preview-2026-11-19`. Applied the Company 360° draft schema and RBAC permission seed in one transaction on that child branch only. All 19 schema statements and both RBAC statements succeeded; verified all eight tables and the four `companies.*` permissions, assigned to the existing owner role. The shared Preview branch and Production were not modified.
7. Added tenant-scoped `api/companies.js` with permission checks, company listing/profile aggregation, create/update, append-only registration records and soft-archive behavior.
8. Added the responsive `company-360.html` directory/profile/create screen and protected its route with `companies.view`.
9. Drafted and successfully tested 13 additional Contact 360° schema statements on the same isolated validation child branch: soft-archive fields, professions, qualifications, professional registrations, Contact↔Company employment links and timeline events. Inspected all five new tables and their tenant-aware foreign keys/check constraints.

1. Re-inspected the live Preview definitions for `contacts`, `contact_names`, `contact_phone_numbers`, `contact_email_addresses`, `contact_identity_documents`, `contact_relationships`, `branches`, `projects`, `properties` and `property_contact_links`.
2. Confirmed the existing tenant-aware Project→Property building/floor/unit references and Property→Contact ownership/relationship table.
3. Corrected the connected architecture document so it no longer describes those already-existing Preview relationships as missing.
4. Added a draft additive schema proposal for Company 360° and the shared phone/email endpoint registry:
   - `db/migrations/drafts/20261127_company_360_identity_registry.sql`
   - `docs/architecture/PFRE_COMPANY_360_IMPLEMENTATION_DRAFT.md`
5. Preserved existing production fallback behavior in `api/contacts.js`; no API or deployment behavior was changed.

## Confirmed implementation blockers

- Company 360 and Contact 360 API/UI source files are on the working Git branch, but have not yet been deployed or end-to-end tested against the shared Preview branch. The shared Preview branch does not yet contain the new Company/Contact 360 tables and permissions.

- No legal business-entity `companies` master exists. `organizations` is the SaaS tenant and `branches` are tenant office records; neither is a substitute.
- Contact phone/email tables are currently tenant-scoped per contact and do not implement the approved reusable endpoint registry.
- `api/contacts.js` now writes parent contact data plus normalized legal-name, phone and email records when those fields are supplied, and soft-archives contacts with timeline events. Other normalized child records (identity documents, relationships, addresses, professions, qualifications, registrations and employment) are not yet synchronized by the API.
- Production uses the legacy Contacts handler unless `PFRE_SAAS_TENANT_AUTH_ENABLED=true`; preserve this gate until a separately approved rollout.
- Project promoter remains free text in `projects.developer_name`; phase-wise MahaRERA registrations are not yet modeled.
- Property area columns require semantic reconciliation before adding RERA carpet/balcony/verandah/terrace/garage fields.

## Migration proposal status

The Company 360° schema and RBAC seed were successfully applied and inspected on the isolated child branch `pfre-360-company-validation-2026-11-27`, created from the intended Preview branch. All eight tables were confirmed and the four `companies.*` permissions were confirmed assigned to the existing owner role. The shared Preview branch was not changed, and Production was not changed. The earlier failed preparation attempt used the wrong base branch; it is superseded by this successful isolated validation. The migration remains a proposal until reviewed and separately applied to the shared Preview environment.

## Next execution sequence

1. Review the validated Company 360° migration and apply it to the shared Preview branch after approval.
2. End-to-end test Company 360° API and UI; add branch/contact/project relationship editing and audit events.
3. Extend Contact 360° persistence to identity documents, relationships, addresses, professions, qualifications, professional registrations and employment; add safe read aggregation and automated transaction/tenant tests.
4. Add Project phases, MahaRERA registration records, promoter/professional links and due-diligence tabs.
5. Build Property 360° over existing project/unit and property-contact relationships; complete area semantics, listing lifecycle and transaction timeline.
6. Add automated tests for tenant isolation, permissions, effective dates, ownership percentages, duplicate endpoint handling, audit history and API rollback.

## Release gates

- No Production schema change until Production schema equivalence, backup and explicit migration approval are confirmed.
- No PR auto-merge or deployment.
- No global endpoint match or cross-tenant identity disclosure to tenant users.
- Do not hard-delete contacts or ownership history.


## Additional execution — Contact lifecycle and Project phases

10. Updated `api/contacts.js` on `consolidate-pfre-omni`:
    - Requires the Contact 360 lifecycle migration capabilities before using the tenant API; returns an explicit 503 `CONTACT_360_MIGRATION_REQUIRED` if the environment has not received the migration.
    - GET excludes archived contacts and includes the contact timeline.
    - POST/PUT append a timeline event in the same transaction as the contact write.
    - DELETE now soft-archives the contact and appends an archive event; it no longer issues SQL DELETE.
    - The Production legacy handler fallback remains unchanged when `PFRE_SAAS_TENANT_AUTH_ENABLED` is not enabled.
11. Added `db/migrations/drafts/20261127_project_phase_rera_registry.sql`:
    - `project_phases`: independent phase-level MahaRERA registration, promoter company, status, dates and verification.
    - `project_phase_approvals`: authority approvals and validity/verification metadata.
    - `project_phase_professional_links`: tenant-scoped links to a contact or company professional, with role and registration reference.
    - Composite organization foreign keys prevent cross-tenant references; phase registration numbers are unique within an organization and authority.
12. Successfully applied all seven Project phase DDL statements on isolated child branch `pfre-360-company-validation-2026-11-27` and inspected the three tables, their indexes, checks and composite foreign keys. An initial validation caught a missing composite unique key on the phase parent; the draft was corrected and the complete transaction then succeeded.
13. Corrected `js/auth-guard.js` so `company-360.html` requires `companies.view` at the route guard as well as at the API.

## Current source and validation status

- Contact API lifecycle code: committed to the working branch; not yet executed against a database-backed API test harness. It deliberately fails closed until the Contact 360 migration is present in the target environment.
- Project phase registry: migration draft committed and schema validated on the isolated Preview child branch only. No phase records were created.
- Company route guard: committed. The Company API/page remain untested end-to-end against the shared Preview database.
- No migration was applied to shared Preview or Production. No deployment or merge was performed.


14. Added `db/migrations/drafts/20261127_property_360_measurements_timeline.sql`:
    - `property_area_measurements` records dated, sourced and verified measurements (carpet, built-up, super built-up, usable, plot, MOFA, builder, balcony, verandah, open terrace, garage, common area and other) with explicit units.
    - Existing legacy area columns remain unchanged; this avoids silently treating MOFA/builder/usable/carpet area as equivalent or overwriting prior assertions.
    - `property_timeline_events` records property lifecycle events with visibility controls.
15. Successfully applied all four Property 360 DDL statements to the isolated validation child branch and inspected both tables, checks, indexes and tenant-scoped property foreign keys. No property measurement or timeline data was inserted.

## Four 360° foundation status at this checkpoint

| Area | Source implementation | Isolated schema validation | Shared Preview / Production |
|---|---|---|---|
| Company 360° | API + page + route guard | Company tables + RBAC | Not applied / not deployed |
| Contact 360° | API soft archive + timeline lifecycle | Contact profile tables + archive fields | Not applied / not deployed |
| Project 360° | Phase/RERA migration draft | Phase, approval and professional-link tables | Not applied / not deployed |
| Property 360° | Measurement/timeline migration draft | Measurement and timeline tables | Not applied / not deployed |

**Validation branch:** `pfre-360-company-validation-2026-11-27` (isolated child of Preview). Company, Contact, Project-phase and Property schema objects exist only on this child branch as a validation environment. No business records were created by these DDL tests.

**Remaining release work:** API/UI implementation and automated tests for Contact, Project phases and Property; Company end-to-end tests; migration ordering and backfill plan; review the large divergent working branch against current `main`; then request explicit approval before shared Preview migration. The working branch has diverged from `main` (the GitHub compare reports 663 commits ahead and 167 behind at the latest check), so it must not be merged or deployed as-is.


## Vercel Hobby Serverless Function limit remediation

16. Confirmed the connected Vercel team is on the Hobby plan and the `pfre-website` project is linked to this repository.
17. Inspected the repository's `api/` directory. Before remediation it contained 12 root API function files plus `api/auth/[action].js` = 13 deployable Serverless Function entry points, exceeding the Hobby limit of 12. The auth dynamic route already consolidates login/logout/session into one function.
18. Reduced the deployment entry-point count to exactly 12:
    - Moved the Company 360 handler implementation from `api/companies.js` to `lib/companies-handler.js` (library module, not a Serverless Function entry point).
    - Added a Vercel rewrite from `/api/companies` to `/api/contacts?__pfre_resource=companies`.
    - Updated `api/contacts.js` to dispatch the Company handler when that internal rewrite marker is present. Company authorization and handler logic remain separate; public `/api/companies` URL is preserved.
    - Removed the standalone `api/companies.js` function file.
    - Restored the explicit import for `legacyContactsHandler` in `api/contacts.js`, ensuring the existing Production legacy fallback reference is defined.
19. Recounted the GitHub API directory after the change: 11 root-level `.js` functions plus `api/auth/[action].js` = **12 total**.
20. Vercel automatically started a new Preview deployment for commit `14456aeb335975b5404e34a2d208076d4792ec4e` while this check was recorded. Its build was still in progress at the time of this update; the 12-function cap is addressed in source, but a successful Vercel build and endpoint smoke tests are still required.
21. This change does not upgrade the Hobby plan, does not create a Team/Pro subscription, and does not touch Production database data.


## Latest continuation — normalized Contact 360° persistence

22. Added `lib/contact-normalized-sync.js` and integrated it into the same transaction as the parent contact write in `api/contacts.js`.
23. The synchronizer handles explicitly supplied `name.displayName`, `phones[]` and `emails[]`:
    - Writes legal-name assertions to `contact_names` and retains prior names as non-current history.
    - Upserts phone entries by tenant, contact, number and type; updates primary/WhatsApp flags without deleting historical rows.
    - Upserts email entries by tenant, contact and case-insensitive address; updates primary/type flags without deleting historical rows.
    - Does not clear normalized records when an array is omitted or empty; this avoids accidental destructive sync from partial form payloads.
24. PUT now locks only an active contact (`deleted_at IS NULL`); archived records cannot be edited through this API.
25. This implementation uses the actual columns inspected on the isolated validation branch. It does not yet synchronize identity-document numbers, relationships, address links, professions, qualifications, professional registrations or employment links. Sensitive identity document numbers are intentionally not written as plaintext.
26. GitHub commit: `9de7ee07c00b4d72b994a210fbf5b18f4a1aa07d`. Vercel automatically created Preview deployment `dpl_FSEzdbvWSXGAj3wMnyWbxFrrEyrf` for this commit; reached READY. The deployment is Preview only; authenticated API smoke tests remain pending.
27. No shared Preview/Production migration, business-record backfill, merge or Production deployment was performed.


## Continuation — Contact normalized profile coverage and Project phase API

28. Extended `lib/contact-normalized-sync.js` to transactionally persist Contact 360 professions, qualifications, professional registrations, employment links, contact-to-contact relationships and structured addresses, in addition to names, phone numbers and emails. Operations are tenant-scoped and use existing normalized tables; matching rows are updated rather than duplicated where a stable natural key is available.
29. Added bounds for the new profile arrays in `api/contacts.js` and expanded the schema capability check so the API fails closed unless all normalized tables it reads/writes are present.
30. Expanded Contact GET to aggregate normalized names, phones, emails, professions, qualifications, professional registrations, employment, relationships, addresses and timeline. The API returns only masked identity fields in future work; identity document writes remain intentionally deferred until the server-side encryption/key-management contract is implemented. No plaintext PAN/Aadhaar/passport numbers are written to the identity-document table.
31. Corrected name-history reactivation and primary endpoint selection so a changed payload results in one current legal name and one primary phone/email, while historical entries remain stored.
32. Added `lib/project-phases-handler.js`: tenant-scoped Project 360 phase CRUD, phase-level MahaRERA registration fields, approvals and professional links, with composite-tenant FK enforcement inherited from the validated schema and permission checks using the existing real-estate project permissions.
33. Preserved the 12-function deployment limit by routing `/api/projects/phases` through the existing `api/projects.js` function via an internal rewrite; no new `api/*.js` function entry point was added.
34. Source commits in this continuation:
    - Contact normalized sync: `9cc516b32af1463c7994261b7ad17ba7a4c1e98f`
    - Contact profile GET aggregation: `6c6717075ae9a1189c2650b8e0e8774b652e7f31`
    - Contact schema capability gate: `87afffab40599e243dd2ae297cbf0bf7f34cd0fba`
    - Project phase API module: `b2b038158b86b089d15896e78a47890cff15ed0b`
    - Project API dispatch: `3baf494eb2824742c64431ab4ecffaa77c647e65`
    - Project phase rewrite: `c3ac59689b2829d611fa116c5d0e687dae26ab19`
35. These are source changes only. The Contact/Project phase schemas are still only on the isolated Neon validation branch. No shared Preview/Production migration, data backfill, merge or Production deployment was performed. Vercel Preview deployment for this branch reached READY on commit `af19d08f428f6cd71c608f64a98ef47894f6215c`. Authenticated API endpoint smoke tests remain pending; the Preview build is not proof of database-backed API correctness.


36. Vercel Preview deployment for commit `af19d08f428f6cd71c608f64a98ef47894f6215c` reached **READY**:
    - Deployment: `dpl_8T2K1VgKjyiMAcRJ2ApmHZYi3kGx`
    - Preview URL: `https://pfre-website-crx2k8z6o-rattlescorpion.vercel.app`
    - Build logs report `Deployment completed`; no build error was returned. One non-blocking npm configuration warning remains.
37. This deployment includes the Contact normalized profile and Project phase API commits on the same branch. It is a Preview deployment, not Production. Authenticated endpoint/database smoke tests are still outstanding because the target shared Preview database has not received the additive schema and no authenticated session was used.


38. Fixed a parameter-order/count defect found during code review in the Contact qualification upsert update path. The fix is committed as `40e51f5820d7af68ef38990e8babd3dc6222adb5`; Vercel automatically started a new Preview build `dpl_DB275GzjhSUfkG89CykLa8UKoUXT`. This newer build was still BUILDING at the last status check, so the prior READY build does not certify this final correction.
39. Recounted the `api/` directory after Project phase routing: 11 root-level JavaScript functions plus `api/auth/[action].js` = **12 total**. Project phase routing did not increase the Hobby-plan function count.


## Continuation — Property 360° history API (2026-11-28)

40. Added `lib/property-360-handler.js` for tenant-scoped Property 360° history. GET returns an active property profile plus dated area-measurement assertions and timeline events. POST appends a measurement and/or lifecycle event transactionally; new measurements supersede the prior current assertion for that measurement type without deleting history.
41. Enforced organization-scoped property lookup, `crm.view` / `crm.update` permissions (confirmed present in the isolated validation branch permission catalogue), validation against the actual measurement/unit/source/verification/visibility check constraints, and fail-closed behavior when the two Property 360 tables are absent.
42. Routed `/api/properties/360` through the existing `api/properties.js` function and added a Vercel rewrite. No new Serverless Function entry point was added.
43. Verified the actual table definitions and constraints for `properties`, `property_area_measurements`, and `property_timeline_events` on isolated Neon validation branch `br-misty-dawn-beqol4fh`. Confirmed the permission catalogue includes `crm.view` and `crm.update`; the initially assumed `properties.*` permissions do not exist and were replaced before commit.
44. Source commits: `6f18b63e409b5018b46895af580e2dd74d8b8e23` (handler), `bb87d3bfd6d6fc24fa550a9e072f24f4d50cd0bf` (API dispatch), `c9ecb41bdce570dadc496696e3dc14f6fe96c1ef` (rewrite), `1093f4d4fe05ab15fd18ab7437b34cb44ce0a646` (permission correction).
45. Not yet completed: automated API tests, authenticated endpoint smoke tests, Property 360 UI, shared Preview migration, merge and Production deployment. The handler deliberately returns `PROPERTY_360_MIGRATION_REQUIRED` until the additive schema is installed in the target environment. The isolated validation branch remains the only environment with the draft tables; shared Preview and Production remain unchanged.


## Continuation — Property 360° and Project 360° workspaces (2026-11-28)

46. Added `property-360.html`, a responsive Property 360° workspace using the shared Montserrat typography, PFRE blue, theme tokens and existing global styles. It loads the property directory, opens a selected property's history, displays measurement assertions and lifecycle events, and provides forms to append a new measurement or timeline event.
47. Added `project-360.html`, a responsive Project 360° phase registry workspace. It loads tenant projects from the existing organisation API, reads phase records from `/api/projects/phases`, and creates phase-level MahaRERA registration/status/date records.
48. Protected the new pages with server-verified route permissions: `crm.view` for Property 360° and `real_estate_projects.view` for Project 360°. The API handlers independently enforce their own tenant and permission checks; browser route checks are not treated as API authorization.
49. Added Project 360° and Property 360° links to the admin navigation, each permission-gated for display.
50. These are source implementations only. They rely on the additive Contact/Project/Property schema and RBAC state that currently exists only on the isolated Neon validation child branch. Until the migrations are approved and applied to the shared Preview database, the new history endpoints are expected to fail closed with their migration-required response. No shared Preview or Production schema was changed.
51. No authenticated browser/API end-to-end test has yet been performed. The frontend and handler integration still require syntax/build checks, role-specific UI checks, and API tests for tenant isolation, validation, transaction rollback and visibility policy. Do not interpret a successful Vercel build as database/API certification.


## Continuation — tenant-scoped Property 360 directory correction (2026-11-28)

52. During integration review, corrected Property 360's directory loader: it now obtains properties from the existing organisation-scoped Laravel CRM endpoint `/api/website/v1/properties?limit=200`, not the public property catalogue. This prevents the 360° workspace from presenting public listings as though they were the current organisation's private CRM inventory.
53. Tightened the Property 360 page route guard to require both `sales.view` (organisation property directory) and `crm.view` (Property 360 history API). Write operations continue to require `crm.update` server-side.
54. Read-only inspection of the isolated Neon validation branch confirmed that all five new Project/Property 360 tables exist and that the required `crm.view`, `crm.update`, `real_estate_projects.view`, and `real_estate_projects.create` permission catalogue entries exist. This does not prove that the shared Preview branch has these tables or that any particular staff membership has the grants.
55. No test records were inserted and no shared Preview or Production schema was changed. Authenticated endpoint tests remain blocked pending approved migration to shared Preview and a suitable test account/session.


## Continuation — tenant-scoped 360° directory integration corrections (2026-11-29)

52. Corrected Property 360° directory loading. The page previously called the public property listing endpoint, which is not an appropriate tenant-scoped source for the CRM workspace. `lib/property-360-handler.js` now supports an authenticated GET directory mode that returns only active properties for the resolved organization, and `property-360.html` uses that route. Detail/history reads and writes remain tenant-scoped.
53. Corrected Project 360° directory loading. The page previously called a legacy project listing route whose GET query was not tenant-filtered. `lib/project-phases-handler.js` now exposes a directory mode on the existing phase route, requiring `real_estate_projects.view` and filtering by `organization_id`; `project-360.html` now uses that directory endpoint. This avoids relying on the legacy global project list for this CRM view.
54. These corrections were committed after the last READY Preview build and require a new deployment. The next deployment must be checked before declaring the corrected pages available.
55. The shared Preview database still has not received the additive migrations. History reads/writes should return the explicit migration-required response until that is approved and applied. No shared Preview or Production database change was made.
56. Authenticated end-to-end tests remain pending. In particular, validate list visibility across two organizations, phase creation against an organization-owned project, Property 360 history creation, and all create/update permission boundaries. Do not test with real PAN/Aadhaar or other sensitive identifiers.


## Continuation — 2026-11-29 integration corrections

52. Corrected the Property 360 directory loader to use the tenant-authenticated `/api/properties/360` endpoint instead of the legacy Laravel website properties endpoint. The handler now supports a directory GET (without an `id`) scoped by `organization_id`; opening a selected property still requires the additive measurement/timeline tables.
53. Aligned the Property 360 page route permission with the API's `crm.view` requirement. The mutation forms remain separately hidden by `crm.update`, and the API independently enforces that permission.
54. Confirmed on isolated Neon validation child branch `br-misty-dawn-beqol4fh` that the Project phase and Property history tables exist. A read-only catalog inspection confirmed the actual `properties` columns used by the handler, including `organization_id`, `project_id`, `building_id`, `floor_id`, `unit_configuration_id`, `flat_number`, and all area snapshot columns. No business records were inserted or modified during this inspection.
55. Confirmed the Project 360 page uses the tenant-scoped `/api/projects/phases?directory=1` directory action and then loads phase records for the selected project. The directory action is deliberately available before the phase migration capability gate, while phase history fails closed if tables are absent.
56. Latest Preview deployment after the route-permission change: `dpl_3txHf27mqNoUZUBoThy3SjszoZF8`, READY, commit `9ad89a90e4ec8e71a917345d5a8ddc07a9e2c2c8`. The subsequent Property directory loader correction is a newer source commit and must be deployed/verified separately.
57. Authenticated browser/API end-to-end tests remain outstanding. The isolated Neon child is not the shared Preview database. No shared Preview migration, Production change, branch merge, or PR merge has been performed.


## Continuation — 360° directory integration and validation hardening (2026-11-29)

52. Confirmed Property 360° now reads its directory through the tenant-scoped `/api/properties/360` route (no property ID) and reads one property's history through the same route with an ID. The handler returns only active properties belonging to the authenticated organisation.
53. Aligned the Property 360° route guard with the API's `crm.view` permission. Write controls remain gated by `crm.update`; the API independently checks permissions.
54. Hardened Property 360° timeline visibility: general CRM readers see internal events only; restricted events require `properties.timeline.restricted.view`; creating a non-internal event requires `properties.timeline.publish`. The current UI offers internal events only until the additional permissions are assigned and tested.
55. Hardened Property 360° measurement dates and Project 360° phase/approval dates against impossible calendar dates (not only malformed strings).
56. Expanded Project 360° to display phase approvals and professional links and to append approval records and professional-to-contact/company links through the phase update API. These child records are append-only in the current interface.
57. Aligned approval default status with the schema's allowed `unknown` value and added API validation for approval status and professional verification status.
58. Inspected the isolated Neon validation-child schemas for `property_area_measurements`, `property_timeline_events`, `project_phases`, `project_phase_approvals`, `project_phase_professional_links` and the `projects` directory fields. The current handler queries match the inspected table columns and tenant-aware foreign keys.
59. These changes are source-only until the Preview deployment completes. No migration was applied to shared Preview or Production; no customer or demo records were inserted or modified. Authenticated API/browser tests remain outstanding because the required schema and test identities are not present in shared Preview.


## Follow-up hardening — 2026-12-01

52. Corrected the Project 360° directory to load through the tenant-authenticated `/api/projects/phases?directory=1` endpoint rather than the legacy website API. The directory query is scoped by the active organization.
53. Added the Project 360° approval-record and professional-link forms to the phase cards; writes use the existing tenant-scoped phase API and its update permission. Dynamic edit affordances are removed for users without `real_estate_projects.update`; API authorization remains authoritative.
54. Corrected Property 360° timeline retrieval so both internal and customer-visible events are returned to authorized CRM viewers, while restricted events remain permission-gated. Publishing non-internal events still requires `properties.timeline.publish`.
55. No shared Preview or Production database changes were made. No migrations were applied, no business data was seeded, and no production deployment or merge was performed.
56. These are source-level fixes. Authenticated browser/API tests, tenant-isolation tests, role-specific verification, and migration approval remain outstanding. The latest previously inspected Preview deployment predates these two final code commits; a fresh deployment must be checked before these fixes can be called live.


57. Verified the resulting Vercel Preview deployment for commit `a378df904a0c4bbf23088c84c0bcbf5b682e48f0`: deployment `dpl_2onWb2iugifXz5vPKEmL597jgtQN` reached `READY`; build logs included “Build Completed” and “Deployment completed”. Preview URL: `https://pfre-website-kcpjk2di9-rattlescorpion.vercel.app`.
58. Rechecked the GitHub API tree: there are exactly 12 `api/*.js` entrypoints, including `api/auth/[action].js`, so the Hobby function-count ceiling is still respected.


## Continuation — 2026-12-02 current-state reconciliation

1. Re-read the live working-branch checkpoint, Company/Contact/Project/Property handler modules, the four 360° screens, API dispatch and Vercel rewrites. The source branch remains `consolidate-pfre-omni`; the current branch head is `cd93f816b94353a6287468b1c50b336d3ad88e28`.
2. Rechecked Vercel deployment `dpl_E2FqsBfjHf3qwH3ry5qvH6smuHsz` (Preview URL `https://pfre-website-cxq9gukns-rattlescorpion.vercel.app`): state `READY`, source branch `consolidate-pfre-omni`, commit `cd93f816b94353a6287468b1c50b336d3ad88e28`. This confirms the Preview build completed, not that authenticated database-backed API flows passed.
3. Rechecked PR #4: open, draft, unmerged; GitHub reports `mergeable=false`. Its previous description understated the current Project 360° and Property 360° implementation. The PR description has been refreshed to distinguish implemented source from outstanding database migration and E2E release gates.
4. No migration was applied to shared Preview or Production. No customer records were inserted or modified. No merge or Production deployment was performed.
5. Remaining blockers: explicit approval for additive migration to shared Preview branch `br-jolly-morning-bev7eorj`; authenticated test account/session; database-backed API tests for all four modules; cross-tenant and role/permission tests; migration/backfill review; reconciliation of the working branch with `main` before any merge.
6. Sensitive identity-document values remain excluded from plaintext persistence. The identity-document encryption/key-management and safe masked-read contract must be completed before enabling that feature.

**Status:** Source implementation and Preview build are present; shared Preview schema rollout and authenticated end-to-end certification are not complete. Production remains untouched.


## Shared Preview migration — 2026-12-02

1. Received explicit user approval to apply the additive Company 360°, Contact 360°, Project phase/RERA and Property measurement/timeline schema to shared Neon Preview only.
2. Target verified as Neon project `nameless-morning-40071811`, database `neondb`, branch ID `br-jolly-morning-bev7eorj` (`pfre-unified-preview-2026-11-19`). Production branch was not targeted.
3. Re-read the five exact draft SQL files in `db/migrations/drafts/`. Applied the five migration groups as 43 SQL statements in one transaction. The two draft `ALTER TABLE ... ADD CONSTRAINT ... UNIQUE (organization_id,id)` statements were intentionally omitted because equivalent full, non-partial unique indexes already exist on Preview (`ux_contacts_org_id`, `ux_projects_org_id`); these indexes satisfy the composite foreign-key references and avoid redundant duplicate indexes/constraints.
4. The transaction completed successfully. Post-migration catalog checks confirm all 18 expected 360° tables, both Contact lifecycle columns, all four Company permissions, and all four permissions assigned to the existing owner role.
5. Verified 24 tenant-scoped foreign-key constraints across the new relationship/history tables. Verified Company, Contact, Project-phase and Property history tables are empty; no business records or demo/test records were inserted.
6. Representative table descriptions for `companies`, `contact_employment_links`, `project_phases` and `property_area_measurements` match the intended columns, composite tenant relationships and check constraints.
7. The Vercel Preview deployment for documentation commit `2e725690504f34046b3757d17636f28b131a9139` is `READY` (deployment `dpl_HPfAzDv37SBsgTn6eZNjjjsgjb1u`). This is a documentation-only deployment; it does not certify authenticated API behaviour.
8. Still outstanding: authenticated endpoint/browser smoke tests for all four modules; two-tenant isolation tests; role/permission matrix tests; create/update/rollback tests using controlled non-sensitive test records; identity-document encryption and masked-read implementation; UI responsive verification. No Production migration/deployment and no PR merge occurred.

**Shared Preview schema status:** Applied and catalog-verified. **Application E2E status:** Not yet certified.


## Production-readiness review — 2026-12-02 02:03 UTC

A read-only source review of the public property catalogue and legacy property write APIs identified additional release blockers. These are findings, not production changes:

1. `api/properties.js` public catalogue currently selects every active row from `properties` without an `organization_id` or explicit publication/visibility predicate. It merges those rows into the public website response. In a multi-tenant deployment this can expose another tenant's private inventory unless the product's publication model explicitly marks only public listings. The current query has no such predicate.
2. The same public catalogue executes runtime `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` statements during a read request. Schema changes must be moved into reviewed migrations before Production readiness; a public GET must not mutate schema.
3. `api/add-property.js` and `api/manage-property.js` are legacy role-cookie/global-property handlers. The inspected management query paths do not use the SaaS tenant context or organization-scoped predicates. They must be reconciled with the tenant-authenticated property model before enabling multi-tenant Production writes.
4. `api/manage-property.js` still executes runtime `CREATE TABLE IF NOT EXISTS` and `ALTER TABLE` statements. This is another Production migration-discipline blocker.
5. The correct remediation depends on an explicit property publication contract (for example, a tenant-owned property plus a separately controlled public-listing state). Do not simply add a guessed organization ID, filter all rows, or hide every listing: that could break PFRE's current public catalogue. No code or data was changed during this review.
6. Company, Project phase and Property 360 production routes are feature-gated by `PFRE_SAAS_TENANT_AUTH_ENABLED`; keep this unset in Production until Production schema equivalence, tenant identity/session setup, and the complete permission matrix are separately validated. The shared Preview migration does not migrate Production.
7. The current legacy public property response is therefore not yet certified for multi-tenant data isolation. Authenticated API/browser tests and two-tenant tests remain release gates.

**Updated release decision:** NOT READY FOR PRODUCTION. Preview schema and builds are not sufficient evidence for Production readiness. Required before release: define and implement listing publication/visibility, scope all private property reads/writes to the active organization, remove runtime DDL from request handlers, complete identity-data encryption/key management, run authenticated two-tenant and role tests for all four 360° modules, reconcile the 735-ahead/167-behind branch divergence, and obtain explicit approval before merge, Production migration or deployment.


## Follow-up — public listing source contract and branch count refresh (2026-12-02 02:35 UTC)

Read-only inspection of `data/properties.json` and the property API paths adds an important detail to the publication decision:

- The tracked GitHub catalogue currently contains four listing records and includes the public-facing listing fields (title, intent, locality, address, price, areas, amenities, images, RERA reference, and listing preferences).
- The public API currently merges GitHub catalogue records with all non-deleted PostgreSQL property rows. PostgreSQL records override matching GitHub IDs, but database-only records are also added to the public result.
- The current source does not contain a publication-state field, approval state, or explicit per-record public-visibility predicate. The four GitHub JSON records are clearly in the website catalogue, but the code alone does not establish that every other PostgreSQL row is approved for public release.
- Therefore, the safe target contract is **explicit publication state**: a property is private/draft by default; a designated authorized publisher explicitly publishes it; the public API returns only published properties; public catalogue enrichment must be limited to those published IDs. Existing live website records must be reconciled before enabling the filter, to avoid accidentally unpublishing legitimate listings.
- Do not treat `featured=true` as publication approval. Featured status is a merchandising attribute, not a privacy control.
- No source data or public endpoint behavior was changed in this review. A migration/backfill and UI workflow must be designed after reconciling the four GitHub catalogue records against the Preview/Production PostgreSQL records and confirming who is authorized to publish.
- `api/add-property.js` writes to the shared `properties` table and `api/manage-property.js` lists/updates/deletes/restores rows globally by property ID. Both are legacy global handlers and need a tenant-aware authorization contract before multi-tenant rollout.
- The latest GitHub compare now reports `consolidate-pfre-omni` **736 commits ahead and 167 behind** `main` (diverged). The prior 735-ahead figure is stale. No rebase, merge, or PR merge was attempted.

**Next implementation sequence:** (1) inventory existing Preview/Production property rows and reconcile IDs against the four published JSON records; (2) define publisher role and publication audit fields; (3) draft additive publication migration with safe backfill and rollback; (4) update create/edit UI and APIs with tenant checks and explicit publish/unpublish actions; (5) make public GET return only published rows and remove runtime DDL from request handlers; (6) test legacy compatibility, two-tenant isolation, and public visibility before release.
