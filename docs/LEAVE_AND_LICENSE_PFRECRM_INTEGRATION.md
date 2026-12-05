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
- Adds payment milestone tracking for stamp duty, registration fee, police verification, service charges and other costs. Payment status/method/reference/amount/date are recorded for internal reconciliation only; PFRECRM does not collect or process the government payment.
- Keeps the government portal as an external, human-operated workflow. The CRM page does not claim to submit, authenticate, execute or register an agreement.

## Existing architecture findings

- The Laravel repository already has an e-Registration placeholder, a legacy `Lease` model and e-Registration API classes.
- The old Laravel `e_registrations` migration assumes numeric property IDs and a non-tenant schema. It is not compatible with the current Neon Preview schema.
- The current Neon Preview branch did not contain a dedicated Leave and Licence agreement/lease registration table before this integration.
- A new additive schema is now applied to the Neon Preview branch only: `leave_license_agreements`, `leave_license_parties`, `leave_license_events`, `leave_license_documents`, and `leave_license_payments`.
- Agreement-to-property and party-to-contact relationships use composite `(organization_id, record_id)` foreign keys. Agreement references are unique within an organisation. Status and financial values are constrained in PostgreSQL.
- The Laravel migration is checked into the branch and skips creation if the Preview tables already exist, because the Preview schema was applied through the Neon migration runner.
- The old e-Registration migration remains incompatible and is not used.

## Next implementation phase: operational transaction workspace

Build a dedicated Leave and Licence workspace that:

1. Links to existing organisation-scoped Property 360 and Contact 360 records; never duplicates people or property masters.
2. Supports multiple licensors, licensees and witnesses through relationship records.
3. Captures residential/non-residential use, agreement term, commencement/expiry dates, licence fee, refundable/non-refundable deposits, escalation, lock-in, notice, maintenance, utilities and charge allocation.
4. Tracks the registration lifecycle: Draft → Data Ready → Draft Reviewed → Awaiting Payment → Payment Confirmed → Awaiting Execution → Executed → Submitted → Objection/Correction → Successfully Registered → Closed.
5. Tracks police intimation separately from IGR registration.
6. Stores the government application reference, registration number/date, Index II, registered agreement and payment acknowledgements.
7. Uses private document storage, signed download access, audit events, tenant isolation and role-based permissions.
8. Creates reminders for agreement expiry, renewal and pending registration actions.

## Required database design controls

Do not reuse the old Laravel migration as-is. First reconcile the actual Neon Preview schema. The agreement aggregate must include `organization_id`, tenant-safe property/contact foreign keys, organisation-scoped uniqueness, soft deletion, audit attribution and private object-storage keys. Validate property/contact references inside the active organisation. Never accept tenant identity from the request body.

Aadhaar/PAN data must be minimised, encrypted using an application-managed key, masked in normal responses and protected by specific audited permissions. Do not store OTPs, biometric templates or fingerprint images.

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
