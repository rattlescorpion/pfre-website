# Project Professional Associations

## Purpose

Allow every PFRE project to be associated with the qualified professionals and professional firms supporting that development. The initial professional roles are:

- Engineer
- Architect
- Chartered Accountant (CA)

The design must support multiple professionals in each role and must not create duplicate person or company records.

## Relationship and selection rules

1. A project can have many professional associations.
2. Each association has exactly one professional role: `engineer`, `architect`, or `chartered_accountant`.
3. The selected party is either:
   - an existing individual in Phonebook / Contacts 360°, or
   - an existing company in the Companies module.
4. The association stores a reference to the existing record; it must not copy names, phone numbers, email addresses, or addresses into the project.
5. Selecting an individual opens/searches Phonebook contacts. Selecting a firm opens/searches Companies.
6. The project detail view should show role, linked person/company name, contact shortcut, and association status. Clicking the name opens the source record.
7. A contact or company can serve multiple projects and can hold more than one role where appropriate.
8. Removing an association must not delete the underlying contact or company.
9. Respect organization-level access control, audit logging, soft-delete conventions, and existing authorization checks.

## Recommended data model

Create a `project_professionals` association table with:

- `id` — stable association ID
- `organization_id` — tenant/organization scope
- `project_id` — FK to the canonical CRM `projects` table
- `professional_role` — constrained enum/check for engineer, architect, chartered_accountant
- `party_type` — `contact` or `company`
- `party_id` — ID of the selected Contacts or Companies record
- `is_primary` — optional primary professional flag within a role
- `engagement_status` — active, completed, inactive
- `start_date`, `end_date`, `notes`
- `created_at`, `updated_at`, and audit actor fields consistent with the CRM standard

Use a polymorphic party reference only with server-side validation that confirms the referenced record exists in the same organization. Add indexes for project, role, party type, and party ID. Enforce uniqueness for duplicate active project/role/party associations.

## UI requirements

### Project create/edit

Add a **Project Professionals** section with repeatable rows. Each row contains:
- Professional role
- Party type: Individual / Company
- Search-and-select control sourced from Phonebook or Companies
- Primary toggle
- Engagement status
- Notes

Allow multiple Engineers, Architects, and Chartered Accountants.

### Project details

Show grouped sections for Engineers, Architects, and Chartered Accountants. Each linked entry opens its Contact 360° or Company 360° profile. Provide an explicit empty state and an add/edit action for authorized users.

### Source records

- Phonebook / Contacts 360° remains the source of truth for individuals.
- Companies / Company 360° remains the source of truth for firms.
- Project associations must not create or maintain duplicate contact/company data.

## Current repository dependencies and implementation order

1. The canonical project master is represented by `projects` and `migrations/20261023_add_project_master.sql`; the newer `api/projects.js` uses this project master.
2. Phonebook is `contacts.html` backed by `api/contacts.js`.
3. A Companies / Company 360° module and its API/schema are not currently present in the repository's default branch. Implement that source module and its organization-scoped identity before enabling company selections.
4. Add the association migration and authenticated API only after confirming the canonical organization/tenant context and company schema.
5. Add project create/edit and detail UI using the canonical project master; do not attach this to the public marketing project catalogue or its legacy `data/projects.json` storage.
6. Test individual and company links, multiple roles, cross-organization rejection, duplicate prevention, permission enforcement, soft deletion, mobile layout, and project/property relationship integrity in Preview before Production.

## Important implementation guardrails

- Do not use free-text professional names as a substitute for linked records.
- Do not introduce a second Companies table if a canonical Companies module is created elsewhere.
- Do not add a foreign key to a guessed company table or guess the company ID format.
- Do not run the migration against Production until Preview tests and explicit migration approval are complete.
