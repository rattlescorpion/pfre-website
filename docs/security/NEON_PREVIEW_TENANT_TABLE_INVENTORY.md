# Neon Preview tenant-table inventory

**Source:** Neon Preview catalog query, 2026-12-25. Project `nameless-morning-40071811`, branch `br-jolly-morning-bev7eorj`, database `neondb`, schema `public`.

This is an initial discovery inventory of the 84 tables with an `organization_id` column. The foreign-key column lists the distinct referenced tables reported by PostgreSQL. It is not a policy approval: each relationship, child-table behavior, and access path must be reviewed before enabling RLS.

| # | Table | Referenced tables (distinct) |
|---:|---|---|
| 1 | `address_land_parcels` | address_records, organizations |
| 2 | `address_nearby_places` | address_records, nearby_place_types, organizations |
| 3 | `address_records` | location_master, organizations |
| 4 | `branches` | organizations |
| 5 | `companies` | organizations |
| 6 | `company_branch_links` | branches, companies |
| 7 | `company_endpoint_assignments` | communication_endpoints, companies |
| 8 | `company_registrations` | companies |
| 9 | `contact_address_links` | address_records, contacts, organizations |
| 10 | `contact_adoptions` | contacts, organizations |
| 11 | `contact_company_links` | companies, contacts |
| 12 | `contact_email_addresses` | contacts, organizations |
| 13 | `contact_employment_links` | companies, contacts |
| 14 | `contact_endpoint_assignments` | communication_endpoints, contacts |
| 15 | `contact_family_audit_log` | contacts, organizations |
| 16 | `contact_identity_document_access_events` | app_users, contact_identity_documents, contacts, organization_memberships |
| 17 | `contact_identity_documents` | contacts, identity_document_types, organizations |
| 18 | `contact_marriages` | contacts, organizations |
| 19 | `contact_name_dictionary` | organizations |
| 20 | `contact_name_parts` | contacts, names |
| 21 | `contact_names` | contacts, organizations |
| 22 | `contact_phone_numbers` | contacts, country_calling_codes, organizations |
| 23 | `contact_professional_registrations` | contacts |
| 24 | `contact_professions` | contacts |
| 25 | `contact_qualifications` | contacts |
| 26 | `contact_relationships` | contacts, organizations |
| 27 | `contact_timeline_events` | contacts |
| 28 | `contacts` | organizations, pfre_team_members |
| 29 | `financial_account_company_usages` | companies, financial_accounts |
| 30 | `financial_account_contact_methods` | contact_email_addresses, contact_phone_numbers, contacts, financial_accounts |
| 31 | `financial_account_holders` | companies, contacts, financial_accounts |
| 32 | `financial_account_operators` | companies, contacts, financial_accounts |
| 33 | `financial_accounts` | organizations |
| 34 | `leave_license_agreements` | app_users, organizations, properties |
| 35 | `leave_license_documents` | app_users, leave_license_agreements |
| 36 | `leave_license_events` | app_users, leave_license_agreements |
| 37 | `leave_license_parties` | contacts, leave_license_agreements |
| 38 | `leave_license_payments` | app_users, leave_license_agreements |
| 39 | `membership_roles` | organization_memberships, roles |
| 40 | `names` | organizations |
| 41 | `omni_contact_field_provenance` | app_users, contacts, omni_import_batches, omni_import_items, organizations |
| 42 | `omni_import_audit_events` | app_users, omni_import_batches, omni_import_items, organizations |
| 43 | `omni_import_batches` | app_users, organizations |
| 44 | `omni_import_items` | app_users, contacts, omni_import_batches |
| 45 | `omni_source_identities` | contacts, omni_import_batches |
| 46 | `organization_industries` | organizations, platform_industries |
| 47 | `organization_memberships` | app_users, organizations |
| 48 | `organization_modules` | organizations, platform_modules |
| 49 | `pfre_crm_lead_activity` | organizations, pfre_crm_leads |
| 50 | `pfre_crm_leads` | organizations |
| 51 | `pfre_crm_notifications` | organization_memberships |
| 52 | `pfre_leads` | organizations |
| 53 | `pfre_team_member_accounts` | app_users, organization_memberships, pfre_team_members |
| 54 | `pfre_team_members` | organizations |
| 55 | `phone_number_assignments` | companies, contact_phone_numbers, contacts |
| 56 | `project_address_links` | address_records, organizations, projects |
| 57 | `project_amenities` | organizations, project_buildings, projects |
| 58 | `project_buildings` | app_users, organizations, project_buildings, projects |
| 59 | `project_company_links` | companies, projects |
| 60 | `project_floors` | app_users, organizations, project_buildings |
| 61 | `project_land_parcels` | organizations, projects |
| 62 | `project_phase_approvals` | project_phases |
| 63 | `project_phase_professional_links` | companies, contacts, project_phases |
| 64 | `project_phases` | companies, projects |
| 65 | `project_publications` | app_users, organizations, projects |
| 66 | `project_redevelopment_approvals` | contacts, organizations, projects |
| 67 | `project_redevelopment_documents` | contacts, organizations, project_redevelopment_approvals, project_redevelopment_members, projects |
| 68 | `project_redevelopment_inventory_components` | organizations, projects |
| 69 | `project_redevelopment_members` | contacts, organizations, projects |
| 70 | `project_redevelopment_milestones` | contacts, organizations, project_redevelopment_milestones, projects |
| 71 | `project_redevelopment_profiles` | organizations, projects |
| 72 | `project_unit_configurations` | app_users, organizations, project_buildings, project_floors, projects |
| 73 | `projects` | organizations |
| 74 | `properties` | app_users, organizations, project_buildings, project_floors, project_unit_configurations, projects |
| 75 | `property_address_links` | address_records, organizations, properties |
| 76 | `property_area_measurements` | properties |
| 77 | `property_contact_links` | contacts, properties |
| 78 | `property_publication_events` | app_users, organizations |
| 79 | `property_timeline_events` | properties |
| 80 | `roles` | organizations |
| 81 | `sim_service_providers` | organizations |
| 82 | `sim_subscriptions` | companies, contact_phone_numbers, contacts |
| 83 | `subscriptions` | organizations, subscription_plans |
| 84 | `website_audit_events` | app_users, organization_memberships, organizations |

## Tables without organization_id (catalog query, 2026-12-26)

A fresh `information_schema` query found 16 of the 100 public tables do not have an `organization_id` column. Their absence is not evidence that they are public or safe for unrestricted runtime access. The initial classification below is provisional and must be checked against actual callers and foreign-key columns.

| Table | Provisional class | RLS / authorization consideration |
|---|---|---|
| `app_users` | Identity/control plane | User identity spans organizations. Restrict to authentication and explicitly authorized account-management operations; do not apply tenant equality. |
| `app_user_password_setup_tokens` | Identity/security control plane | Access only through narrowly scoped password-enrollment flow; validate token hash, user and expiry. |
| `communication_endpoints` | Shared sensitive identifier vault | Endpoint hashes/encrypted values are referenced by tenant assignment tables. Requires a dedicated access pattern; never expose through global catalogue access. |
| `country_calling_codes` | Global reference data | Read-only reference catalogue for normal runtime. |
| `dropdown_master` | Global reference/configuration | Public active labels may be readable; writes require platform-level authorization. |
| `identity_document_types` | Global reference data | Read-only document-type metadata; sensitive document values remain in tenant tables. |
| `location_master` | Global geographic reference data | Read-only lookup catalogue; self-referencing hierarchy requires integrity review. |
| `nearby_place_types` | Global reference data | Read-only lookup catalogue. |
| `organizations` | Tenant root/control plane | Organization selection and membership resolution require a carefully scoped control-plane path; it is not a public global table. |
| `permissions` | Global authorization catalogue | Read-only permission definitions; writes reserved for controlled platform administration. |
| `plan_module_entitlements` | Global plan configuration | Read-only plan/module entitlement metadata; access should be mediated by subscription/entitlement services. |
| `platform_industries` | Global reference data | Read-only platform industry catalogue. |
| `platform_modules` | Global product configuration | Read-only module catalogue; write access reserved for platform administration. |
| `project_redevelopment_milestone_templates` | Global reusable templates | Read-only template catalogue; copied/instantiated data must be tenant-owned. |
| `role_permissions` | Authorization join / mixed scope | Links tenant-scoped `roles` to global `permissions`; scope reads through the role's organization and restrict writes to role administration. |
| `subscription_plans` | Global commercial catalogue | Read-only plan catalogue; no direct tenant write access. |

### Inventory status and limits
- Public schema baseline remains 100 ordinary tables, 84 with `organization_id`, and 16 without it; no RLS is enabled.
- This 16-table list is a schema-column classification only. It does not classify views, materialized views, functions, triggers, sequences, or every application access path.
- The 84-table FK list above records referenced table names, not full source/target column mappings or composite-key semantics. The next schema audit should export exact constraint columns and validate tenant-key propagation.
- Before enabling RLS, identify whether each of these 16 tables is read by tenant runtime, platform administration, public endpoints, migrations or background tasks. Use separate database roles/views where the access models differ.
- No database objects, grants, roles, policies, credentials or Production resources were changed by this inventory update.
## Important caveats

- The inventory intentionally records table-level FK targets only; it does not replace a column-level constraint audit. Some composite foreign keys repeat target table references across multiple columns.
- Tables with no declared FK still need application-level relationship review.
- A table containing `organization_id` is only a candidate for direct organization equality policy. Some tables are control-plane or membership tables, and some have child/parent relationships that require additional checks.
- Tables without `organization_id` are outside this list and still need classification. Do not assume they are global or safe.
- Current Preview baseline: 100 ordinary public tables; 0 with RLS enabled. The SQL connection role `neondb_owner` has `BYPASSRLS=true`; it must not be the runtime role for RLS enforcement.
- No Production database was queried or changed for this inventory.


## Exact schema snapshot

See [NEON_PREVIEW_SCHEMA_INVENTORY.json](./NEON_PREVIEW_SCHEMA_INVENTORY.json) for the full machine-readable snapshot captured from Neon Preview on 2026-12-26. It contains all 100 public relations, including columns, defaults, nullability, constraints, exact composite foreign-key source/target columns, indexes, triggers, ownership and RLS flags. The snapshot records 214 validated foreign-key constraints and no unvalidated foreign keys. It is a point-in-time schema artifact, not a policy approval.
