# Omni 360° — implementation plan

**Decision status:** Approved by the product owner on 7 December 2026  
**Product name:** Omni 360°  
**Initial organisation:** Property Finder Real Estate (PFRE)  
**Initial industry vertical:** Real Estate  
**Data sources:** Android Contacts, personal WhatsApp exports, WhatsApp Business  
**Synchronisation policy:** Controlled; deduplication, staging, review and explicit approval  
**Consolidation decision:** PFRECRM is to be absorbed into Omni 360° as its sole successor. Do not maintain PFRECRM as a separate product, parallel CRM, independently branded application or competing navigation experience. Preserve all existing PFRECRM data, capabilities, workflows and integrations inside Omni 360°. No Production schema, data, credentials or deployment changes are authorised by this plan.

## 1. Product consolidation, identity and compatibility

- **Omni 360° is the one and only CRM product going forward. PFRECRM is not to remain as a separate product or parallel CRM.**
- Absorb the existing PFRECRM application, modules, workflows, permissions, integrations and data into Omni 360°. Reuse and refactor existing code rather than rebuilding equivalent features from scratch.
- Migrate the authenticated CRM interface, navigation, product references, login/application shell and internal documentation to Omni 360° in a staged, tested manner. Remove obsolete PFRECRM product branding from CRM surfaces once their Omni 360° replacements are verified.
- PFRE remains the first organisation/tenant and its real-estate business identity. Do not replace PFRE's public brokerage identity, website brand, domain, legal name, customer-facing marketing or official PFRE logo.
- Keep existing routes, API URLs, authentication/session cookies, permission keys, organisation IDs, contact IDs, database tables and integration contracts compatible during and after consolidation. Where a legacy route or identifier must remain for compatibility, treat it as an internal compatibility alias, not a separately supported product.
- Do not perform a blind global string replacement of PFRE/PFRECRM. Distinguish product branding from tenant/business branding, legacy identifiers, legal references and public website content.
- Apply product branding through a central platform configuration and shared authenticated UI shell; keep organisation branding tenant-configurable.
- Do not rename database schemas or tables solely for branding. Preserve data and stable identifiers; use additive migrations and reversible rollout steps.
- After feature parity and migration are verified, retire obsolete PFRECRM-specific product entry points and duplicated UI surfaces. Do not delete historical records, code needed for compatibility, or audit evidence as part of brand retirement.

## 2. Current repository foundations observed

Repository: `rattlescorpion/pfre-website`  
Working branch: `consolidate-pfre-omni`  
Existing review: PR #4, draft and unmerged.

Relevant existing components include:
- `contacts.html`, `api/contacts.js`, `lib/contact-normalized-sync.js`.
- Existing contact master and normalized phone/email/name records.
- Tenant-aware contact API and permission checks.
- `backend/laravel/config/whatsapp.php`, with Meta WhatsApp Business Cloud API settings and template configuration.
- Laravel website-tenant middleware and existing CRM routes.
- `manifest.json` currently identifies the public PFRE website/PWA; it must not be blindly changed to Omni 360° because that manifest serves the public PFRE website.

This is a consolidation into one product, not a second CRM build. Existing Contact 360° implementation and the in-progress Project/Property/Leave & License work become Omni 360° capabilities and must remain intact.

## 3. Integration boundaries and realistic device access

### Android Contacts
- A web page/PWA cannot silently read the Android address book or continuously monitor it.
- Initial import will use a user-selected VCF/vCard file, selected through the Android file picker/share sheet.
- A future native Android companion may request Android Contacts permission and read contacts through the Android Contacts Provider. Permission must be explicit, revocable and scoped to the import/sync purpose.
- Do not request broad device permissions from the existing website without a separately reviewed native-app implementation.

### Personal WhatsApp
- There is no supported general-purpose API that grants this CRM access to the user's entire personal WhatsApp database.
- Initial import is by user-exported chat TXT files, with optional media handled separately and only where required.
- Exported personal chat data must be treated as sensitive personal information. Import only selected conversations for which the user has authority and a legitimate purpose.
- Do not scrape WhatsApp, read private app databases, bypass Android sandboxing, collect OTPs or automate the personal WhatsApp UI.
- Personal WhatsApp import is historical evidence/CRM context; it does not create a live personal-account sync.

### WhatsApp Business
- Use the official Meta WhatsApp Business Platform / Cloud API for supported ongoing business messaging, with webhooks for inbound events and delivery/read statuses.
- Existing WhatsApp Business app history is not automatically available through the Cloud API. Historical messages require supported export/import or Meta-approved migration/coexistence capabilities; eligibility must be verified with the actual WABA/account.
- Do not promise coexistence, historical backfill or app/API dual operation until Meta confirms eligibility and account configuration.
- Keep template approval, customer opt-in, the service window, opt-out handling and Meta policy compliance in the sending workflow.

## 4. Canonical data model and import pipeline

Use one organisation-scoped Contact Master. Do not create a separate contact record for each source.

Proposed logical records (reuse existing canonical tables where suitable; exact migration design requires schema inspection):
- Import batch: organisation, source type, initiating user, file metadata, status, timestamps and checksum.
- Import item: source row/message reference, parsed payload, validation state and review decision.
- Source identity: source system, source account/device label, source-native identifier where available, and link to canonical contact.
- Contact endpoint: normalized phone/email, endpoint type, primary flag, verification state and source provenance.
- Conversation/message: external provider ID, channel/account, direction, timestamp, participants, content or approved reference, delivery state and retention classification.
- Consent/preference: channel, purpose, evidence/source, granted/revoked time and scope.
- Audit event: import, match, merge, approval, rejection, edit, send, opt-out and access events.

Every imported field should preserve provenance (source, import batch, source timestamp, importer, and confidence). Do not treat a WhatsApp display name as verified legal identity.

### Matching and duplicate resolution
1. Normalize Indian and international phone numbers to E.164 where possible; preserve original raw value for review.
2. Normalize email case and whitespace.
3. Generate match candidates using exact normalized phone/email and existing source identities.
4. Use names and other details only as secondary evidence; never auto-merge on name alone.
5. If a source endpoint matches multiple contacts, or a contact has conflicting identity data, route to manual review.
6. Show a field-level diff before approval.
7. Append source records and new endpoints without deleting existing values.
8. Merge only with explicit permission and approval; record reversible merge history and preserve original IDs/relationships.
9. Never overwrite an existing verified value with an unverified import.

## 5. Controlled synchronisation and approval policy

- Imports first enter a staging/review queue; no bulk write directly into canonical Contacts.
- The user can approve, reject, edit or defer each proposed contact match or field update.
- Low-risk routine metadata updates may be applied only after the user configures an explicit rule. Identity, ownership, consent, communication and financial changes always require human approval.
- WhatsApp inbound messages may be captured automatically after the business account and webhook are authorised, but contact linking and sensitive CRM actions must follow the configured review/permission policy.
- Outbound messages require an approved template where applicable, valid channel consent, role permission and the configured approval threshold.
- Opt-outs must suppress future marketing sends promptly and be auditable.
- Provide dry-run preview, idempotency keys, retry handling, import rollback/compensation and a batch audit report.
- Do not delete source contacts or messages when a CRM record is merged or archived.

## 6. Security, privacy and governance

- Enforce organisation isolation server-side on every import, endpoint, conversation, message and audit query.
- Use least-privilege permissions for import, view, match, merge, export, approve and message-send actions.
- Encrypt sensitive content and tokens at rest; keep Meta access tokens, webhook secrets and encryption keys in hosting secret storage, never in source control or browser code.
- Redact phone numbers and message bodies from application logs and error traces.
- Apply retention limits and deletion/export workflows appropriate to the source, user consent and applicable Indian privacy obligations.
- Do not import PAN, Aadhaar, OTP, bank credentials, authentication tokens or unrelated personal conversation content into general contact notes.
- Separate personal WhatsApp exports from official business conversations and clearly label source/account ownership.
- Record access and export audit events; require re-authentication or elevated permission for bulk exports and merges.

## 7. Delivery phases and release gates

### Phase 0 — baseline and compatibility audit
- Map current contact schema, APIs, permissions, audit facilities, tenant boundaries and existing WhatsApp code.
- Inventory existing records and define non-destructive migration requirements.
- Capture baseline tests for existing contact create/read/update/archive and CRM workflows.

### Phase 1 — Omni 360° product identity
- Add central Omni 360° product branding configuration and migrate the authenticated CRM navigation, login and application shell to the single Omni 360° identity.
- Consolidate existing PFRECRM screens and workflows into the Omni 360° navigation; do not expose PFRECRM as a second product or parallel CRM.
- Keep public PFRE website branding and PFRE organisation identity unchanged.
- Verify existing links, API routes, auth/session and public PFRE PWA branding remain unchanged; retain legacy technical aliases only where required for compatibility.

### Phase 2 — import staging foundation
- Design additive, organisation-scoped import batch/item/source-identity schema.
- Add VCF parser, validation, preview, duplicate candidate detection and approval/rejection workflow.
- Add unit, tenant-isolation, idempotency and rollback tests.
- Run migrations only on disposable/approved Preview branch after review.

### Phase 3 — personal WhatsApp export import
- Support selected TXT export parsing, contact/participant mapping and timeline preview.
- Treat attachments as optional, isolated and malware-scanned before storage.
- Do not provide live personal WhatsApp synchronisation.

### Phase 4 — WhatsApp Business Cloud API
- Verify Meta Business Portfolio, WABA, phone number, permissions, webhook verification and account eligibility.
- Implement signed webhook verification, idempotent event ingestion, provider message IDs, delivery states and consent/opt-out checks.
- Test only with an authorised test number/account before enabling PFRE customer traffic.

### Phase 5 — controlled sync and operations
- Add configurable approval rules, outbound message approval, reconciliation dashboard, failure queue and audit exports.
- Add monitoring, rate limits, retention enforcement and recovery procedures.

### Phase 6 — production readiness
- Complete authenticated end-to-end tests and organisation A/B negative tests.
- Review privacy notices, consent capture, retention and user permissions.
- Confirm backups/restore, secret rotation, webhook replay protection and incident handling.
- Obtain a separate explicit production release approval. This plan itself does not authorise production changes.

## 8. Acceptance criteria

The implementation is not complete until:
- Omni 360° is the sole authenticated CRM product identity; PFRECRM no longer exists as a separate product or parallel CRM.
- All existing PFRECRM capabilities, users, contacts, properties, projects, agreements, permissions, API URLs, sessions and business workflows are available within Omni 360° without loss.
- PFRE remains the first tenant/business brand and its public website identity is unchanged.
- VCF imports can be previewed and reconciled without silent duplicates or destructive overwrites.
- Selected WhatsApp TXT exports can be parsed and staged without claiming unsupported live personal-account access.
- WhatsApp Business Cloud API events are verified, idempotent, tenant-scoped and auditable.
- Every merge and sensitive field update is reviewable and reversible.
- No organisation can access another organisation's contacts or conversations.
- Automated tests and authenticated Preview end-to-end tests pass.
- Production remains unchanged until a separate release gate is approved.

## 9. User-provided inputs needed at the relevant phase

No mobile data or credentials are required to begin the architecture work. When Phase 2 is ready, the user will provide a selected VCF export through the ChatGPT file upload or Omni 360° import screen. For Phase 3, the user will select and export only the WhatsApp chats intended for CRM import. For Phase 4, the owner will connect/authorise the Meta Business Portfolio and provide configuration through secure hosting settings; secrets must not be sent in chat or committed to Git.


## 11. Implementation progress — 7 December 2026

### Completed on `consolidate-pfre-omni` (not Production)
- Authenticated sign-in now presents **Omni 360°** as the product and Property Finder Real Estate as the workspace/organisation context. Existing `/api/auth/login`, `pfre_session`, redirect allowlist and session compatibility remain unchanged.
- CRM lead pipeline, Contacts 360°, Company 360°, Project 360° and Project Structure entry surfaces now identify as Omni 360°. The public PFRE website, public manifest and PFRE business identity are unchanged.
- PR #4 title and review thread now describe the Omni 360° consolidation; the PR remains draft and unmerged.
- Added additive migration `migrations/20261207_create_omni_import_staging.sql` defining tenant-scoped import batches, staged items, source identities and append-oriented audit events. The staging design stores imported raw payloads only as application-encrypted ciphertext; safe previews are a separate allowlisted JSON field.
- The migration was prepared and executed successfully on a disposable Neon migration branch for SQL validation, then that validation branch was discarded. It was not applied to the shared Preview branch or Production.
- PostgreSQL CI now includes this migration in its path filters and applies it twice against isolated fixtures to check creation and idempotency. The PostgreSQL CI job passed the migration twice against isolated fixtures; the Laravel source-validation job also passed. Render container image build was still running at the latest status check.


- The Laravel Blade sign-in page, shared application title and navigation shell have also been moved to the Omni 360° product identity while retaining Property Finder Real Estate as the workspace context.

- Added pure in-memory parsers for Android-selected VCF/vCard files and exported WhatsApp TXT chats, with Node tests for multiple phone/email endpoints, folded vCard lines, escaped values and multiline WhatsApp messages. Parsers do not write records, merge contacts or send messages. GitHub Actions Laravel source-validation job passed with these tests.

### Not yet implemented / release blockers
- No import parser, review API, approval/merge transaction, UI, webhook receiver or live sync is enabled yet. No Android Contacts or WhatsApp data has been imported.
- Before storing any imported payload, implement and configure application-level encryption and key-version handling. If the encryption key is unavailable, reject ingestion rather than storing plaintext.
- The source-specific Android VCF, personal WhatsApp TXT and official WhatsApp Business Cloud API adapters remain to be implemented and tested separately.
- No shared Preview or Production schema has been changed by the new staging migration. Production remains untouched.


## 12. Status correction and Preview checkpoint — 8 December 2026

This section supersedes earlier status statements above where they differ.

### 95 West brochure reconciliation
- Reopened the original four-page `95-west-brochure.pdf` from the Library. Page 2 describes a “ground +22 storeyed tower including Podium”; this conflicts with the original user marketing message stating G+14 and other previously noted developer/public descriptions. The brochure wording is retained as a reported claim only; no numeric floor or podium records are inferred from it.
- Page 3 labels the typical 1 BHK at 365 sq ft and typical 2 BHK at 530 sq ft and provides room-dimension schedules for those typical layouts. Those schedules are stored as brochure-reported room-layout JSON on the matching configuration rows. The 311 sq ft 1 BHK remains a separate reported configuration with no invented room dimensions.
- Page 3 also depicts other floor-plan variants/areas. No separate room schedule or stack/series assignment is inferred for those variants.
- Page 4 supplies the brochure site address, developer, architect/RCC consultant, legal advisor, elevation architect and printed MahaRERA number. The address has been added to the Preview Project record. The brochure disclaimer says the information is indicative and the proposed development is subject to competent-authority approvals; address, RERA status, floor count and actual approved plan remain subject to official verification.
- The brochure does not supply a current dated price sheet, unit-wise availability schedule, stack-wise inventory, floor-by-floor unit counts or a possession date. The user-provided prices remain separately sourced marketing claims.

### Project 360 inventory and actual Property summary
- Preview Project masters remain separate: 95 West and Marve Royal / Royal Marve. Marve Royal's RERA remains blank and no brochure was supplied; its provisional details are retained without fabricating approvals or inventory.
- The 95 West Preview record now includes one tower/building record, no derived floor records, and the three user-supplied configuration/price rows. The 365 sq ft 1 BHK and 530 sq ft 2 BHK rows contain page-3 brochure room-layout JSON; the 311 sq ft row has no inferred layout.
- The tenant-scoped `GET /api/website/v1/projects/{projectId}/inventory-summary` endpoint returns building, linked-wing, floor, configuration, planned-unit, actual-Property and active-Property counts. Project 360 consumes the endpoint and keeps planned inventory separate from saved Property records.
- Preview currently has zero actual Property records for both 95 West and Marve Royal. Do not interpret this as evidence that the developer has no sale inventory; it means no individual unit records have been entered in Omni 360°.

### Omni import staging migration
- Corrected the additive staging migration to add the logically redundant unique candidate key `contacts(organization_id,id)`, required by PostgreSQL to enforce the tenant-scoped composite foreign keys in the staging tables. The existing contacts primary key on `id` already guarantees uniqueness; this index adds no data mutation.
- Applied `migrations/20261207_create_omni_import_staging.sql` to Neon Preview branch `br-jolly-morning-bev7eorj` only. Created `omni_import_batches`, `omni_import_items`, `omni_source_identities`, and `omni_import_audit_events`; re-ran the migration successfully to verify idempotent creation.
- No rows were inserted into import staging. No contact records were modified, merged, or imported. Production remains untouched.
- Import parser code is in-memory only. Before any import payload can be persisted, server-side application encryption and key-version handling must be implemented and configured. If the key is absent, ingestion must fail closed; never store plaintext VCF or WhatsApp exports.

### Validation / release status
- The Render Preview service has a successful Live deployment for commit `ce73355648c35e44f8fb913c6e94b0d3bbf3be73` at the last recorded check. Commits made after that deployment (including the migration FK correction and the inventory-summary route test) must be rechecked for deployment status.
- Prior CI checks validated the earlier parser and migration fixture commits. The latest migration correction and route-test commit still require fresh CI execution; no passing result is claimed for those changes.
- Authenticated browser E2E for Project 360 inventory summary and Project → Building → Wing → Floor → Configuration → Property remains pending.
- Keep PR #4 draft and unmerged. Do not deploy to Production or apply any schema changes to Production without a separate explicit approval.


### Local import preview UI — 8 Dec 2026
- Added a Contacts 360° local-only preview panel for user-selected `.vcf`, `.vcard` and WhatsApp `.txt` exports.
- The panel parses the selected file in the browser using the existing in-memory parsers, caps local preview input at 10 MB, shows VCF contact names and endpoint counts, and shows WhatsApp message counts and sender labels without rendering message bodies.
- The file is not transmitted, staged, saved or merged. Clear preview removes the rendered results and file selection.
- Vercel Preview deployment for commit `d9ee8bc3f296d3064b0a191e14f1c1a1c7cd2032` reached READY. HTTP fetch verification returned 200 for `/contacts.html`, `/lib/omni-import-parsers.js` and `/project-360.html`. This confirms static delivery only, not interactive browser execution or authenticated E2E.
- Encrypted server-side staging, duplicate-candidate review, approve/reject/commit workflow and the required encryption key remain pending. The import staging tables are present on Neon Preview, but no import batches/items or source data have been written.


### Final recheck — 8 Dec 2026
- Neon Preview re-query confirms 95 West: 1 building record, 0 linked wings, 0 floors, 3 configurations, 0 planned units, 0 actual Property records. Marve Royal: 0 building records, 0 floors, 2 configurations, 0 planned units, 0 actual Property records. These are CRM record counts, not developer availability.
- All four import staging tables exist and contain zero rows. No VCF or WhatsApp file was uploaded or imported.
- Render Preview deployment for commit `d9ee8bc3f296d3064b0a191e14f1c1a1c7cd2032` is Live. Vercel Preview deployment for commit `ad67adc8650814e439d1e2175405cbc8cfcc85cd` is READY. HTTP checks of Contacts 360° and its parser module returned 200.
- GitHub Actions returned no workflow runs for the latest branch head; Render/Vercel deployment success is not a substitute for automated tests. Automated feature tests and authenticated interactive browser E2E remain pending.
- Next implementation step is encrypted server-side import ingestion plus duplicate review and explicit approval. Do not begin ingestion until encryption/key configuration and security tests are complete.

## 13. Omni navigation consolidation and static regression checks — 8 December 2026

- Completed a Phase 0 source-level compatibility review of the authenticated dashboard, sign-in, Contacts 360°, Lead Pipeline, Company 360°, Project 360°, tenant-scoped Contacts API, Company 360° handler, normalized contact synchronizer, WhatsApp configuration and import-staging migration.
- Confirmed the existing sign-in endpoint, `pfre_session` storage key, redirect allowlist, contact API route, organisation-scoped data access and Company 360° permission names remain in place. No table/column renames, contact ID changes, API URL changes or session-cookie changes were made for product branding.
- Confirmed the public `manifest.json` still identifies the public PWA as Property Finder Real Estate / PFRE; it is intentionally not rebranded as Omni 360°.
- Fixed malformed nested anchor elements in the authenticated admin sidebar. The dashboard now exposes distinct, correctly nested links for Project Structure, Project 360°, Property Owners, Property 360°, Company 360°, Contacts 360° and the Omni 360° CRM/Lead Pipeline.
- Aligned the Contacts 360° and Lead Pipeline sidebars with the same Omni 360° master-data navigation, using existing permission keys for Company, Project, Property and Contact modules. Existing page URLs and API contracts remain unchanged.
- Added `tests/omni-navigation.test.js` to check sidebar anchor nesting, module navigation and PFRE public PWA branding. Added `.github/workflows/omni-ui-validation.yml` to run these checks alongside the existing in-memory VCF/WhatsApp parser tests on relevant PR and branch changes.
- The login page already displayed Omni 360° and retains the existing authentication route and `pfre_session` compatibility key; its document title is already Omni-branded.
- These changes are committed only to `consolidate-pfre-omni` / PR #4. They do not change Production or the public PFRE website identity. The new workflow must complete successfully before treating the static navigation checks as passed.
- Remaining work: authenticated browser testing of the dashboard and all module links; inspect role/permission visibility for each account class; implement server-side encrypted import ingestion, duplicate candidate review and approval/commit transactions; implement WhatsApp Business webhook integration only after Meta account authorisation and policy checks.

## 14. Encrypted staging and controlled review workflow — 8 December 2026

- Added `lib/security/omni-import-encryption.js`: AES-256-GCM authenticated encryption for import payloads, fresh 96-bit nonces, authenticated organisation/source/item/fingerprint context, ciphertext versioning and key-version metadata. This uses a dedicated `OMNI_IMPORT_ENCRYPTION_KEY`; it does not reuse the separate PFRE identity-document key.
- Added `lib/omni-import-handler.js` and routed `/api/omni-import` through the existing `/api/contacts` serverless function. This avoids adding another Vercel function to the Hobby deployment. The endpoint is explicitly disabled in Production and available only in non-Production environments.
- The server accepts selected Android VCF and personal WhatsApp TXT exports only. It enforces a 4 MB server staging limit, hashes the source file for repeat-upload detection, serializes identical concurrent uploads with a PostgreSQL advisory lock, parses the records, encrypts each payload before persistence, and writes only allowlisted safe-preview metadata in plaintext.
- Added organisation-scoped exact phone/email candidate matching for VCF records using Contacts 360° endpoint tables and the canonical contact fields. Personal WhatsApp sender labels can produce weak name-only candidates, explicitly marked as weak and requiring human review. Names alone never trigger an automatic merge.
- Added GET endpoints for the current user's organisation-scoped import batches and safe item previews. Candidate contact labels are resolved through tenant-scoped joins; encrypted payloads and message bodies are never returned to the browser.
- Added explicit per-item approve/reject decisions using the existing Contacts update permission. Each decision is transactionally recorded with actor, timestamp and audit event. Approval means “approved for a later commit step” only; it does not create, update or merge a canonical Contact. Rejection also leaves the encrypted source payload in the audit trail.
- Connected Contacts 360° local preview to the explicit encrypted staging endpoint and added a recent-batch/review queue. The page displays sender labels, timestamps, contact names, endpoint counts and possible matches; it does not display WhatsApp message bodies.
- Added tests for encryption, tenant-bound authenticated context, phone/email normalisation, exact endpoint candidates and weak WhatsApp name-only candidates. Added/updated CI workflows to run these tests and static Omni navigation checks.
- **Configuration blocker:** `OMNI_IMPORT_ENCRYPTION_KEY` is not yet configured in the Vercel Preview environment. Until an administrator configures a valid base64-encoded 32-byte key in the hosting environment, the POST staging endpoint fails closed with HTTP 503 and saves no file content. Do not send the key in chat or commit it to Git. The key-version label can be set with `OMNI_IMPORT_ENCRYPTION_KEY_VERSION` (defaults to `v1`).
- The import staging tables were previously applied to Neon Preview and last verified empty. No source file has been uploaded or staged by this implementation. No canonical contacts have been changed.
- The latest code changes are committed to `consolidate-pfre-omni` / PR #4 only. Static Omni navigation CI has passed; the current PFRE Laravel CI run must finish before treating the encrypted import API and candidate matching tests as validated. Authenticated browser review tests and a real Preview import with the key configured remain pending.
- Remaining Phase 2 work: complete the encrypted commit transaction with append-only field provenance, verified-value protection, reversible merge history and rollback; add an edit/defer workflow; verify tenant A/B isolation against the Preview database; and run authenticated browser E2E. Do not enable imports in Production.

## 15. Validation result — 8 December 2026

- Omni UI validation passed for the expanded navigation checks, including the Property 360°, Property Ownership, Project Structure, Company 360° and Project 360° module links.
- PFRE Laravel source validation passed: PHP syntax, Laravel tests, Blade compilation, frontend asset build, identity-security tests, VCF/WhatsApp parser tests, Omni AES-256-GCM encryption tests and duplicate-candidate matching tests.
- PostgreSQL CI passed the full Laravel migration set and re-ran the Omni staging migration twice against isolated fixtures to verify idempotent creation.
- The Render Preview container image build is still running in the same CI workflow; this job builds an image only and does not push or deploy it.
- Vercel Preview Comments check passed for the latest documentation checkpoint. No Production deployment, Production database migration, Production secret change or PR merge was performed.
- The candidate-matching test initially exposed a test-mock branch-order issue (the email query also contained a shared CTE marker). The mock was corrected to distinguish the email query first; the subsequent source-validation run passed all tests.

## 13. Import review implementation checkpoint — 8 December 2026

- Added the organisation-scoped `omni_contact_field_provenance` table. It stores SHA-256 hashes of imported field values with source type, batch, item, contact and actor linkage; imported values default to `unverified`.
- New VCF-created Contacts 360 records now write field provenance entries inside the same transaction as contact creation and endpoint/timeline synchronisation.
- Added the authenticated `omni-import.html` review workspace. The server-verified route guard requires an admin role and `contacts.view`; each API action also enforces its own permission.
- Added explicit **Link to existing** handling for duplicate candidates. It stores the selected same-organisation contact ID and an audit event without changing or merging canonical contact fields. New-contact creation remains blocked when candidate IDs exist.
- Both new-contact commits and explicit duplicate links now record a tenant-scoped `omni_source_identities` entry using the selected export item's fingerprint. The unique source identity is insert-only (`ON CONFLICT DO NOTHING`) and does not reassign a prior identity to a different contact.
- Corrected the provenance unit-test assertion after CI exposed an incorrect parameter-index assumption.
- Latest Preview deployment is generated from the current `consolidate-pfre-omni` branch. Automated CI is being rerun after the test correction and duplicate-link workflow changes; do not consider this checkpoint fully validated until that run completes successfully.
- Reversible merge, merge restoration, import rollback/compensation, field-level review/verification UI, WhatsApp Business webhooks, and live sync remain unimplemented.
- Preview encryption key remains a manual setup dependency. Production remains untouched; PR #4 remains draft and unmerged.

## 14. Source-identity conflict hardening — 9 December 2026

- Tightened recordOmniSourceIdentity: a repeated export identity may refresh last_seen_at only when it is already associated with the same canonical contact.
- If the same organisation/source identity is already attached to a different contact, the insert/update returns no row and raises OMNI_IMPORT_SOURCE_IDENTITY_CONFLICT. The caller's transaction rolls back; the staged item cannot be marked committed against the wrong contact.
- Added a regression test for the conflicting-contact case and strengthened assertions for the conditional upsert.
- Latest Vercel Preview deployment is READY from commit 569560999980269d5b4a943d0ba08ec5deb35cef; the Omni UI validation workflow passed on that commit.
- The full PFRE Laravel CI workflow for that commit is still running; do not treat the latest source/migration/Render checks as passed until all jobs complete.
- Preview environment inspection still reports no configured OMNI_IMPORT_ENCRYPTION_KEY. Encrypted import staging therefore remains unavailable by design. Production and production data remain untouched.
- PR #4 remains open and draft. Reversible merge/restore is still not implemented; the next implementation stage must begin with a reviewed relationship inventory and non-mutating merge preview before any merge writes are enabled.

## 15. Reversible Contact 360 merge — prerequisite inventory — 9 December 2026

- Read-only inspection of the Neon Preview branch found 30 foreign-key constraints referencing public.contacts across 25 dependent tables, including family/adoption/marriage relationships, company/employment links, identity documents and access events, timeline, Leave & Licence parties, property/project associations, Omni import items, and source identities.
- Added docs/OMNI_CONTACT_MERGE_RELATIONSHIP_INVENTORY.md with the observed FK map, delete rules, merge policy, and safety requirements.
- The inventory explicitly protects historical audit/timeline/legal attribution and requires a dry-run conflict report, tenant checks, snapshots, deterministic row locking, idempotency, and tested restoration before enabling any merge writes.
- The inspection also flagged that omni_contact_field_provenance was not present in the inspected Preview schema result; verify migration status before merge implementation.
- This checkpoint is read-only: no Preview or Production records were changed and no migration was applied.
- Next implementation step: build a read-only merge preview against this relationship map, then implement transactionally reversible merge/undo only after every table's unique constraints, triggers, and non-FK references have been inventoried and covered by tests.


## 16. Contact merge preview specification — 9 December 2026

- Rechecked the Preview PostgreSQL catalog read-only. It confirms 30 foreign-key constraints across 25 dependent tables and 45 individual FK column mappings after expanding composite constraints.
- Identified legacy single-column FKs alongside organisation-composite FKs. Preview queries must scope every result to the active organisation; a simple count by contact ID alone is not sufficient.
- Verified the address-link unique collision key `(contact_id,address_record_id,address_role)` and Omni source identity key `(organization_id,source_type,source_account_key,source_identity_hash)`. These require explicit conflict reporting.
- No user-defined triggers were returned for the inspected FK-dependent tables. Trigger, RLS, policy, exclusion-constraint, view, partition and non-FK JSON/text reference checks remain required before implementation.
- `omni_contact_field_provenance` is absent from the inspected Preview table listing even though current import-commit code references it. This schema/code mismatch is a blocker for import commit and provenance-aware merge; resolve it before enabling either.
- Added `docs/OMNI_CONTACT_MERGE_PREVIEW_SPEC.md` defining a proposed authenticated, tenant-scoped, repeatable-read, read-only `POST /api/contact-merge-preview` contract. It returns counts and blockers only, never sensitive endpoint/document values, and must default to `mergeAllowed: false`.
- No API endpoint, merge tables, migration, contact data, or production resources were changed in this checkpoint. PR #4 remains draft and unmerged.
- Next: complete the remaining schema/reference inventory, implement and test the read-only preview endpoint, then seek review before separately designing encrypted merge snapshots and reversible writes.


## 17. Additional merge safety findings — 9 December 2026

- Extended the Preview catalog inspection to RLS, triggers, policies, constraints and views for the 25 dependent tables.
- RLS is disabled and no policies are defined on all 27 inspected contact/dependent tables (including contacts). The application must therefore enforce organisation scope on every endpoint/query; the merge preview cannot rely on RLS.
- Found two user-defined immutable triggers on `contact_identity_document_access_events`: UPDATE/DELETE and TRUNCATE are blocked. Access history must remain immutable and must not be reassigned during a merge.
- No public views referencing `contacts` were returned. Non-FK JSON/array/text references remain to be audited, including contacts.raw_json, family audit changed_fields, identity-access metadata and Omni import candidate_contact_ids.
- Corrected the merge-preview specification with these findings. This supersedes the earlier provisional note that no user-defined triggers were returned.
- No data, schema, RLS policy, trigger, or production resource was changed.


### Contact merge catalog/reference follow-up — 9 December 2026
- Completed another read-only pass over all indexes, constraints and triggers for contacts plus the 25 FK-dependent relations: 90 indexes (54 non-unique, 36 unique); eight non-unique partial indexes; no partial or expression unique indexes in this inspected set.
- Reconfirmed only two user-defined triggers in scope, both protecting immutable identity-document access events.
- Top-level keys in populated contacts.raw_json were enumerated without selecting payload values. The field is a legacy composite payload and must remain opaque/unchanged until a field-level reconciliation policy is reviewed.
- Family audit changed_fields, identity-document access metadata and Omni import JSON metadata had no populated rows in the inspected Preview; their structures remain unknown and must be preserved as opaque history.
- Preview has no populated omni_import_items.candidate_contact_ids arrays yet. Candidate lists, when present, are historical match evidence and must not be rewritten by merge.
- Inspected the current JS Contacts API auth path: tenant context is signed-session-derived and permissions are loaded from permissions.permission_key. A dedicated contacts.merge.preview grant requires a reviewed permission seed/grant mechanism. Laravel website-session auth is a distinct stack and must not be mixed into the JS API.
- The read-only preview endpoint is not yet implemented. Before coding, choose the correct API surface, add a narrowly scoped permission through the existing role/permission mechanism, and write tenant-isolation tests. No API, schema, or data changes were made in this follow-up.


## Contact merge preview implementation checkpoint — 9 Dec 2026

- Read-only Preview endpoint is implemented at `POST /api/contact-merge-preview` and routed through the shared Contacts serverless function.
- Tenant and actor come only from the signed session; the dedicated `contacts.merge.preview` permission is granted only to PFRE's owner role in Neon Preview. No other role is granted access.
- Relationship counts are derived from PostgreSQL FK metadata and scoped by `organization_id`; known address-link and source-identity unique collisions are checked. All reads use a read-only repeatable-read transaction.
- The endpoint returns `mergeAllowed: false` and explicit blockers. It does not update, delete, archive, or reassign any records.
- Unit tests cover identifier validation and identifier quoting. CI is pending; authenticated end-to-end tests and deeper conflict/cycle tests remain release gates.
- The Preview-only import encryption key is now configured in Vercel for `consolidate-pfre-omni`; the key value remains secret. A redeployment with the key was created and the latest code deployment reached READY.
- Production remains untouched. No contacts were merged or imported.


## 10 Dec 2026 — Contact Merge Preview and Import Provenance continuation

- CI failure root cause was isolated to the test importing the database-backed handler without the `pg` package. Extracted database-free validation helpers and updated the test import. The latest observed run passed source/unit-test and Laravel/PostgreSQL migration jobs; the Render container build was still in progress and this run predates the newest changes.
- The merge preview handler now counts potential self-reference risks across multi-contact relationship tables (adoption parent/child, employee/reporting contact, marriage person/spouse and generic relationship person/related contact), scoped to the active organisation. Multi-hop cycle detection is still outstanding and remains a blocker.
- Audited all unique indexes on the contact-FK dependent tables. The known contact merge collision policies are explicit for address links and source identities; immutable history, import idempotency and provenance source-field keys are preserved rather than reassigned.
- Added and applied the hash-only `omni_contact_field_provenance` schema to Neon Preview. The schema stores source type, batch/item references, field path, SHA-256 digest and verification status, never plaintext imported values. All FKs and indexes were verified. No rows inserted.
- Production remains untouched. Continue with current branch-head CI, authenticated API security tests, import encryption/staging/commit round-trip tests and multi-hop relationship-cycle analysis before enabling any data-changing workflow.
