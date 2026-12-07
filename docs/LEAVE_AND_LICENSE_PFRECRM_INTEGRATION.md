# PFRECRM – Leave and Licence 2.0 SOP Integration

**Status:** Preview-only SOP, tenant-safe schema and initial operational workspace  
**Repository:** rattlescorpion/pfre-website  
**Branch:** consolidate-pfre-omni  
**Production:** untouched

## Delivered in this change

- Adds an authenticated CRM route: `/crm/leave-and-license/sop`.
- Adds CRM sidebar entries for **Leave & Licence Workspace** and **Leave & Licence SOP**.
- Adds a responsive Blade SOP page with the 10-stage operational workflow, pre-entry and closure checklists, official IGR portal, calculator and manual links.
- Adds a tenant-scoped workspace to list agreements, create Draft records against an existing Property 360 property, inspect parties/activity/document metadata, and update lifecycle status through guarded transitions.
- Adds tenant-scoped API endpoints for property selection, agreement listing/detail/creation/update, party management and payment milestone recording. Creation always assigns the active organisation and authenticated user server-side.
- Adds government registration references/dates, Sub-Registrar office and separate police-intimation status/reference/date fields, with changes written to the agreement activity timeline.
- Adds payment milestone tracking for stamp duty, registration fee, police verification, service charges and other costs, including controlled status updates (pending/paid/failed/refunded), method, reference, amount and paid date. These records support internal reconciliation only; PFRECRM does not collect or process the government payment.
- Adds structured agreement particulars for premises use, refundable/non-refundable deposit allocation, escalation type/value/interval, maintenance responsibility/amount, utilities and repairs responsibility, permitted use/restrictions, and JSON charge allocation. These fields are validated by Laravel and constrained in PostgreSQL; edits are written to the agreement activity timeline.
- Adds district-based IGR portal routing: Mumbai City, Mumbai Suburban and Pune are assigned to eRegistration Leave & Licence 2.0; the remaining Maharashtra districts are assigned to 1.9, following the rollout scope supplied by PFRE. The server derives and stores the portal version from the required property-district selection; the browser does not submit a trusted portal-version value.
- Property 360 now stores structured `district`, `taluka` and `village` fields. The Property inventory create form requires a Maharashtra district; the Leave & Licence property picker displays it and pre-fills/locks the district when present. The API derives portal version from the linked property's district, rejects a conflicting submitted district, and allows manual district fallback only for legacy properties that have no district recorded.
- Adds receipt and police-output reconciliation fields based on the supplied completed examples: village/taluka/police station, receipt number/date, document number, article type, document-handling charges, GRN/PRN, police report reference/generated timestamp and CCTNS availability date.
- Updates the SOP with both official portal links and district scope, plus separate reconciliation checklists for the registered agreement, registration receipt and Tenant Information for Police Records output.
- Adds a tenant-scoped registration follow-up watchlist for Submitted and Objection / Correction agreements, showing the elapsed pending days and opening the agreement record for updates.
- Adds an in-app 60-day agreement expiry watchlist.
- Adds an idempotent tenant-scoped expiry-notification command for 30/7/1-day thresholds and schedules it for 9:10 AM India time. The current Render workspace has no Cron Job service, so automatic scheduled execution is not yet active; the command must be attached to a scheduler runner before notifications can be considered live.
- Keeps the government portal as an external, human-operated workflow. The CRM page does not claim to submit, authenticate, execute or register an agreement.

## Existing architecture findings

- The Laravel repository already has an e-Registration placeholder, a legacy `Lease` model and e-Registration API classes.
- The old Laravel `e_registrations` migration assumes numeric property IDs and a non-tenant schema. It is not compatible with the current Neon Preview schema.
- The current Neon Preview branch did not contain a dedicated Leave and Licence agreement/lease registration table before this integration.
- A new additive schema is now applied to the Neon Preview branch only: `leave_license_agreements`, `leave_license_parties`, `leave_license_events`, `leave_license_documents`, and `leave_license_payments`.
- Agreement-to-property and party-to-contact relationships use composite `(organization_id, record_id)` foreign keys. Agreement references are unique within an organisation. Status and financial values are constrained in PostgreSQL.
- The Laravel migration is checked into the branch and skips creation if the Preview tables already exist, because the Preview schema was applied through the Neon migration runner.
- The old e-Registration migration remains incompatible and is not used.

## Remaining implementation phase

The initial transaction register, party entry, payment milestone register, registration metadata and 60-day expiry watchlist are implemented. Continue with:

1. Agreement particulars are now implemented in the Preview branch and Neon Preview schema; validate them through the authenticated CRM UI and automated tests.
2. Add document generation from approved PFRE agreement templates with field validation and version history.
3. Provision a private object-storage bucket and implement upload validation (allowed types, size limits, malware scanning), signed downloads, access logs and retention controls. Upload/download is deliberately not enabled while storage credentials and persistent storage are unavailable.
4. Provision a Render Cron Job or other scheduler runner for `php artisan schedule:run` every minute; the command and India-time schedule are defined, but the current Render workspace only has the Laravel web service. Then add pending-registration notifications.
5. Add editable payment status and refund/correction flows, and reconcile receipt attachments once private storage is enabled.
6. Complete authenticated end-to-end tests for tenant isolation, role/permission gates, payment recording, status transitions, transaction rollback, Property 360 and Contact 360 relationships.
7. Verify the final Preview UI with an authorised CRM user; only then prepare a separately reviewed Production rollout.


## Required database design controls

Do not reuse the old Laravel migration as-is. First reconcile the actual Neon Preview schema. The agreement aggregate must include `organization_id`, tenant-safe property/contact foreign keys, organisation-scoped uniqueness, soft deletion, audit attribution and private object-storage keys. Validate property/contact references inside the active organisation. Never accept tenant identity from the request body.

Aadhaar/PAN data must be minimised, encrypted using an application-managed key, masked in normal responses and protected by specific audited permissions. Do not store OTPs, biometric templates or fingerprint images.

## IGR portal routing and output references

The PFRE operating rule supplied for this rollout is:
- **2.0:** Mumbai City, Mumbai Suburban and Pune District — https://leaveandlicense.igrmaharashtra.gov.in/
- **1.9:** all remaining Maharashtra districts — https://efilingigr.maharashtra.gov.in/ereg/

The agreement stores the selected premises district and the server-derived portal version as a routing snapshot. Staff must confirm that the current IGR rollout scope still applies before starting a transaction; this implementation does not independently certify that the government's district rollout has not changed.

The uploaded completed examples are used as output-reconciliation references only:
- Registered agreement: parties/POA, dates, permitted use, licence term and fee, deposit, payment trail, charges, clauses, Schedule I, registration number/office, execution details and eKYC admission outcome.
- Receipt: receipt/document number, date, article type, village, presenter, stamp duty, registration fee, handling charges and GRN/PRN.
- Police tenant-information output: property and police station, licence period, parties, permanent/previous addresses, police station names, family details, report timestamp and CCTNS availability note.

Do not copy any real person's PAN, Aadhaar reference, phone, email, address, photo or biometric information from the examples into CRM fixtures. Never store Aadhaar OTPs, fingerprint templates/images or biometric payloads. The sample's next-day CCTNS availability statement is a statement printed on that report, not a guaranteed turnaround for every transaction. The separate blank agreement/template PDF is still awaited; no operative agreement template or automated legal document is generated from these completed examples.

## External portal integration

The current public IGR portal is the authoritative place for the actual registration process. Do not automate browser login, OTP, Aadhaar eKYC, biometrics or signing. Any future API integration must be based on a documented, authorised government API and its terms. The publicly catalogued API Setu service describes certificate retrieval, not full agreement submission or biometric execution.

## Release gates

- Run Laravel route/view tests and full feature tests.
- Verify CRM permission enforcement and organisation isolation.
- Verify no cross-tenant property/contact linking.
- Verify private documents cannot be accessed by unauthorised users.
- Validate the migration against the disposable Neon Preview branch only; this initial schema has been applied to Preview and must still pass the application deployment checks.
- Verify the latest Render Preview workspace with an authenticated account before calling the UI fully tested.
- PostgreSQL CI uses canonical public-schema fixtures for the additive tenant-safe tables and includes cross-tenant and financial constraint assertions.
- Keep PR #4 draft/unmerged and Production untouched until Preview end-to-end validation is complete.
- Preserve the Vercel Hobby maximum of 12 API entrypoints.


## Project to Property location ownership correction (2026-12-07)

The canonical hierarchy is **Project → Property → Leave & Licence Agreement**. Shared location fields belong to the parent Project record, not to each Property.

- Project 360 is the source of truth for district, taluka, village, locality, city, state, PIN code and project address. The Preview schema now includes the missing `projects.taluka` and `projects.village` columns; existing `projects.district` remains canonical.
- A Property must be linked to a Project when created in the CRM inventory workflow. The Property form selects the parent Project and displays its shared location details; it no longer asks staff to re-enter district, taluka or village.
- Property-specific address/unit identifiers remain on the Property record. Shared location values are read from the parent Project and displayed in Property Inventory and Project Structure.
- Leave & Licence property lookup and agreement creation now derive district, taluka and village through the Property's `project_id`. IGR portal routing is based on the Project district, not duplicated Property location columns.
- Existing `properties.district`, `properties.taluka` and `properties.village` columns are retained for backward compatibility and are no longer written by this Property creation flow. No existing records were overwritten or backfilled.
- The new Project location columns were added to the Neon Preview branch only. Production remains untouched.

Release follow-up: ensure Project 360's edit/create workflow exposes and persists taluka and village, and add authenticated end-to-end tests covering Project → Property → Leave & Licence inheritance. Do not treat the workflow as fully release-validated until those checks pass.
