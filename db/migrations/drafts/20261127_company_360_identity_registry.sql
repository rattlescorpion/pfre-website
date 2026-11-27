-- PFRECRM Company 360° and reusable communication registry (DRAFT ONLY)
-- Target: Neon Preview after review. DO NOT execute against Production.
-- IDs use UUID for companies and retain varchar IDs for contacts and projects.
-- Encryption: encrypted_value must be encrypted by the application before insert.
-- normalized_hash: SHA-256 HMAC with a server-held secret (not a plain unsalted hash).
-- API must never reveal cross-organization matches or endpoint ownership.

ALTER TABLE contacts ADD CONSTRAINT contacts_org_id_id_fk_target UNIQUE USING INDEX ux_contacts_org_id;
ALTER TABLE projects ADD CONSTRAINT projects_org_id_id_fk_target UNIQUE USING INDEX ux_projects_org_id;

CREATE TABLE IF NOT EXISTS companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  legal_name varchar(255) NOT NULL,
  trade_name varchar(255),
  short_name varchar(100),
  entity_type varchar(40) NOT NULL,
  business_status varchar(30) NOT NULL DEFAULT 'active',
  incorporation_date date,
  jurisdiction varchar(120),
  website varchar(500),
  industry_code varchar(80),
  business_description text,
  registered_address jsonb NOT NULL DEFAULT '{}'::jsonb,
  former_names jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_reference varchar(500),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT companies_entity_type_ck CHECK (entity_type IN (
    'sole_proprietorship','partnership','llp','opc','private_limited','public_limited',
    'section_8','trust','society','cooperative','huf','government','psu','ngo',
    'association','other'
  )),
  CONSTRAINT companies_business_status_ck CHECK (business_status IN ('active','inactive','dissolved','under_liquidation','unknown')),
  CONSTRAINT companies_org_id_id_uq UNIQUE (organization_id,id)
);
CREATE INDEX IF NOT EXISTS ix_companies_org_name ON companies(organization_id, lower(legal_name)) WHERE deleted_at IS NULL;

-- Map an existing SaaS-office branch to a legal business entity; branches remain tenant-owned.
CREATE TABLE IF NOT EXISTS company_branch_links (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL,
  company_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  branch_role varchar(40) NOT NULL DEFAULT 'operating',
  valid_from date,
  valid_to date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_branch_links_company_fk FOREIGN KEY (organization_id,company_id)
    REFERENCES companies(organization_id,id) ON DELETE RESTRICT,
  CONSTRAINT company_branch_links_branch_fk FOREIGN KEY (organization_id,branch_id)
    REFERENCES branches(organization_id,id) ON DELETE RESTRICT,
  CONSTRAINT company_branch_links_dates_ck CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from),
  CONSTRAINT company_branch_links_role_ck CHECK (branch_role IN ('registered_office','principal_place','additional_place','operating','billing','correspondence'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_company_branch_active ON company_branch_links(organization_id,company_id,branch_id) WHERE valid_to IS NULL;

CREATE TABLE IF NOT EXISTS company_registrations (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL,
  company_id uuid NOT NULL,
  registration_type varchar(60) NOT NULL,
  registration_number varchar(160) NOT NULL,
  jurisdiction varchar(160),
  state_code varchar(10),
  issued_on date,
  expires_on date,
  status varchar(30) NOT NULL DEFAULT 'unverified',
  verified_at timestamptz,
  verification_source varchar(500),
  document_ref text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT company_registrations_company_fk FOREIGN KEY (organization_id,company_id)
    REFERENCES companies(organization_id,id) ON DELETE RESTRICT,
  CONSTRAINT company_registrations_status_ck CHECK (status IN ('unverified','verified','expired','cancelled','under_review','not_applicable')),
  CONSTRAINT company_registrations_dates_ck CHECK (expires_on IS NULL OR issued_on IS NULL OR expires_on >= issued_on)
);
CREATE INDEX IF NOT EXISTS ix_company_registrations_lookup ON company_registrations(organization_id,company_id,registration_type) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS contact_company_links (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL,
  contact_id varchar(64) NOT NULL,
  company_id uuid NOT NULL,
  relationship_type varchar(50) NOT NULL,
  designation varchar(160),
  department varchar(120),
  ownership_percentage numeric(7,4),
  valid_from date,
  valid_to date,
  is_primary boolean NOT NULL DEFAULT false,
  verification_status varchar(30) NOT NULL DEFAULT 'unverified',
  source_reference varchar(500),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT contact_company_links_contact_fk FOREIGN KEY (organization_id,contact_id)
    REFERENCES contacts(organization_id,id) ON DELETE RESTRICT,
  CONSTRAINT contact_company_links_company_fk FOREIGN KEY (organization_id,company_id)
    REFERENCES companies(organization_id,id) ON DELETE RESTRICT,
  CONSTRAINT contact_company_links_ownership_ck CHECK (ownership_percentage IS NULL OR ownership_percentage BETWEEN 0 AND 100),
  CONSTRAINT contact_company_links_dates_ck CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS ix_contact_company_links_contact ON contact_company_links(organization_id,contact_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_contact_company_links_company ON contact_company_links(organization_id,company_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS project_company_links (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL,
  project_id varchar(64) NOT NULL,
  company_id uuid NOT NULL,
  relationship_type varchar(50) NOT NULL,
  is_primary_promoter boolean NOT NULL DEFAULT false,
  valid_from date,
  valid_to date,
  verification_status varchar(30) NOT NULL DEFAULT 'unverified',
  source_reference varchar(500),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT project_company_links_project_fk FOREIGN KEY (organization_id,project_id)
    REFERENCES projects(organization_id,id) ON DELETE RESTRICT,
  CONSTRAINT project_company_links_company_fk FOREIGN KEY (organization_id,company_id)
    REFERENCES companies(organization_id,id) ON DELETE RESTRICT,
  CONSTRAINT project_company_links_dates_ck CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS ix_project_company_links_project ON project_company_links(organization_id,project_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_project_company_links_company ON project_company_links(organization_id,company_id) WHERE deleted_at IS NULL;

-- Global deduplication registry. Only keyed hashes and ciphertext are stored.
-- Application-level authorization must always scope assignments by organization_id.
CREATE TABLE IF NOT EXISTS communication_endpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint_type varchar(10) NOT NULL,
  normalized_hash bytea NOT NULL,
  encrypted_value bytea NOT NULL,
  masked_value varchar(80) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT communication_endpoints_type_ck CHECK (endpoint_type IN ('phone','email')),
  CONSTRAINT communication_endpoints_hash_uq UNIQUE(endpoint_type,normalized_hash),
  CONSTRAINT communication_endpoints_id_type_uq UNIQUE(id,endpoint_type)
);
CREATE TABLE IF NOT EXISTS contact_endpoint_assignments (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL,
  contact_id varchar(64) NOT NULL,
  endpoint_id uuid NOT NULL,
  endpoint_type varchar(10) NOT NULL,
  label varchar(40) NOT NULL DEFAULT 'personal',
  is_primary boolean NOT NULL DEFAULT false,
  is_whatsapp boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  valid_from date,
  valid_to date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contact_endpoint_assignments_contact_fk FOREIGN KEY (organization_id,contact_id)
    REFERENCES contacts(organization_id,id) ON DELETE RESTRICT,
  CONSTRAINT contact_endpoint_assignments_endpoint_fk FOREIGN KEY (endpoint_id,endpoint_type)
    REFERENCES communication_endpoints(id,endpoint_type) ON DELETE RESTRICT,
  CONSTRAINT contact_endpoint_assignments_dates_ck CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS ix_contact_endpoint_assignments_contact ON contact_endpoint_assignments(organization_id,contact_id);

CREATE TABLE IF NOT EXISTS company_endpoint_assignments (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL,
  company_id uuid NOT NULL,
  endpoint_id uuid NOT NULL,
  endpoint_type varchar(10) NOT NULL,
  label varchar(40) NOT NULL DEFAULT 'business',
  is_primary boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  valid_from date,
  valid_to date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_endpoint_assignments_company_fk FOREIGN KEY (organization_id,company_id)
    REFERENCES companies(organization_id,id) ON DELETE RESTRICT,
  CONSTRAINT company_endpoint_assignments_endpoint_fk FOREIGN KEY (endpoint_id,endpoint_type)
    REFERENCES communication_endpoints(id,endpoint_type) ON DELETE RESTRICT,
  CONSTRAINT company_endpoint_assignments_dates_ck CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS ix_company_endpoint_assignments_company ON company_endpoint_assignments(organization_id,company_id);

-- Deliberately no data migration from legacy contacts.primary_phone/email or
-- projects.developer_name. Backfill requires duplicate review and explicit mapping.
