-- PFRE CRM: Contact professional, employment, business entity and compliance records.
-- Additive migration for isolated Preview database only.
-- Does not store plain-text passwords or copy sensitive credentials to GitHub JSON.

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.contacts') IS NULL THEN
    RAISE EXCEPTION 'Required table public.contacts does not exist. Initialize contacts before applying this migration.';
  END IF;
END
$$;

-- Organisations are canonical records. A person may be linked to many organisations.
CREATE TABLE IF NOT EXISTS public.pfre_organizations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  legal_name VARCHAR(255) NOT NULL,
  trade_name VARCHAR(255),
  entity_type VARCHAR(40) NOT NULL DEFAULT 'other'
    CHECK (entity_type IN (
      'individual', 'sole_proprietorship', 'partnership', 'llp',
      'one_person_company', 'private_limited', 'public_limited',
      'trust', 'society', 'cooperative', 'huf', 'government',
      'section_8_company', 'other'
    )),
  business_size VARCHAR(16)
    CHECK (business_size IS NULL OR business_size IN ('micro', 'small', 'medium', 'large', 'not_classified')),
  udyam_number VARCHAR(40),
  industry_sector VARCHAR(120),
  website VARCHAR(500),
  primary_email VARCHAR(255),
  primary_phone VARCHAR(32),
  registered_address TEXT,
  city VARCHAR(120),
  state_code CHAR(2),
  country_code CHAR(2) NOT NULL DEFAULT 'IN',
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS pfre_organizations_legal_name_idx
  ON public.pfre_organizations (LOWER(legal_name));

-- Employment and company associations preserve current and former employment.
CREATE TABLE IF NOT EXISTS public.pfre_contact_employments (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contact_id VARCHAR(64) NOT NULL,
  organization_id BIGINT NOT NULL,
  employment_type VARCHAR(24) NOT NULL DEFAULT 'employee'
    CHECK (employment_type IN ('employee', 'owner', 'director', 'partner', 'consultant', 'freelancer', 'channel_partner', 'other')),
  designation VARCHAR(160),
  department VARCHAR(120),
  employment_status VARCHAR(16) NOT NULL DEFAULT 'current'
    CHECK (employment_status IN ('current', 'former', 'on_leave', 'other')),
  start_date DATE,
  end_date DATE,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_contact_employments_contact_fk FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE,
  CONSTRAINT pfre_contact_employments_org_fk FOREIGN KEY (organization_id) REFERENCES public.pfre_organizations(id) ON DELETE RESTRICT,
  CONSTRAINT pfre_contact_employments_dates_check CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS pfre_contact_employments_contact_idx
  ON public.pfre_contact_employments (contact_id, employment_status);
CREATE INDEX IF NOT EXISTS pfre_contact_employments_org_idx
  ON public.pfre_contact_employments (organization_id);

-- Profession and qualification are separate from a contact's general classification.
CREATE TABLE IF NOT EXISTS public.pfre_contact_professional_profiles (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  contact_id VARCHAR(64) NOT NULL,
  profession_code VARCHAR(40) NOT NULL,
  profession_name VARCHAR(160) NOT NULL,
  qualification_code VARCHAR(40),
  qualification_name VARCHAR(160),
  specialization VARCHAR(180),
  practice_status VARCHAR(20) NOT NULL DEFAULT 'active'
    CHECK (practice_status IN ('active', 'inactive', 'retired', 'student', 'unknown')),
  years_experience NUMERIC(5,1) CHECK (years_experience IS NULL OR years_experience >= 0),
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_professional_profiles_contact_fk FOREIGN KEY (contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS pfre_professional_profiles_contact_idx
  ON public.pfre_contact_professional_profiles (contact_id, profession_code);

-- Supports multiple registrations per professional, authority and state, with renewal history.
CREATE TABLE IF NOT EXISTS public.pfre_professional_registrations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  professional_profile_id BIGINT NOT NULL,
  registration_type VARCHAR(50) NOT NULL,
  registration_number VARCHAR(120) NOT NULL,
  issuing_authority VARCHAR(180),
  authority_short_name VARCHAR(60),
  state_code CHAR(2),
  country_code CHAR(2) NOT NULL DEFAULT 'IN',
  issue_date DATE,
  expiry_date DATE,
  registration_status VARCHAR(20) NOT NULL DEFAULT 'pending_verification'
    CHECK (registration_status IN ('pending_verification', 'verified', 'active', 'expired', 'suspended', 'cancelled', 'not_applicable')),
  verification_reference VARCHAR(180),
  verified_at TIMESTAMPTZ,
  document_key TEXT,
  document_name VARCHAR(255),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_professional_registrations_profile_fk FOREIGN KEY (professional_profile_id) REFERENCES public.pfre_contact_professional_profiles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS pfre_professional_registrations_number_idx
  ON public.pfre_professional_registrations (registration_number);
CREATE INDEX IF NOT EXISTS pfre_professional_registrations_expiry_idx
  ON public.pfre_professional_registrations (expiry_date)
  WHERE registration_status IN ('verified', 'active');

-- Entity-level registrations: GSTIN can be held separately for each state.
CREATE TABLE IF NOT EXISTS public.pfre_organization_registrations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id BIGINT NOT NULL,
  registration_type VARCHAR(50) NOT NULL
    CHECK (registration_type IN (
      'gst', 'udyam', 'shops_establishment', 'gumasta',
      'fssai', 'pan', 'tan', 'cin', 'llpin', 'trade_license',
      'professional_tax', 'import_export_code', 'other'
    )),
  registration_number VARCHAR(140) NOT NULL,
  issuing_authority VARCHAR(180),
  state_code CHAR(2),
  country_code CHAR(2) NOT NULL DEFAULT 'IN',
  local_name VARCHAR(120),
  issue_date DATE,
  expiry_date DATE,
  registration_status VARCHAR(20) NOT NULL DEFAULT 'pending_verification'
    CHECK (registration_status IN ('pending_verification', 'active', 'expired', 'suspended', 'cancelled', 'not_applicable')),
  document_key TEXT,
  document_name VARCHAR(255),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_organization_registrations_org_fk FOREIGN KEY (organization_id) REFERENCES public.pfre_organizations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS pfre_organization_registrations_org_idx
  ON public.pfre_organization_registrations (organization_id, registration_type);
CREATE INDEX IF NOT EXISTS pfre_organization_registrations_number_idx
  ON public.pfre_organization_registrations (registration_type, registration_number);

-- Optional secure vault metadata. Ciphertext only; encryption/decryption must happen server-side
-- using a managed key (KMS or equivalent). Never mirror this table to GitHub JSON or logs.
CREATE TABLE IF NOT EXISTS public.pfre_secure_credentials (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_contact_id VARCHAR(64),
  organization_id BIGINT,
  service_name VARCHAR(160) NOT NULL,
  service_domain VARCHAR(255),
  account_label VARCHAR(160) NOT NULL,
  username_ciphertext TEXT,
  secret_ciphertext TEXT NOT NULL,
  encryption_key_version VARCHAR(80) NOT NULL,
  consent_recorded_at TIMESTAMPTZ NOT NULL,
  consent_reference VARCHAR(180),
  access_scope VARCHAR(20) NOT NULL DEFAULT 'owner_only'
    CHECK (access_scope IN ('owner_only', 'assigned_staff', 'organization_admin')),
  last_accessed_at TIMESTAMPTZ,
  last_accessed_by VARCHAR(254),
  credential_status VARCHAR(16) NOT NULL DEFAULT 'active'
    CHECK (credential_status IN ('active', 'rotated', 'revoked', 'expired')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT pfre_secure_credentials_contact_fk FOREIGN KEY (owner_contact_id) REFERENCES public.contacts(id) ON DELETE CASCADE,
  CONSTRAINT pfre_secure_credentials_org_fk FOREIGN KEY (organization_id) REFERENCES public.pfre_organizations(id) ON DELETE CASCADE,
  CONSTRAINT pfre_secure_credentials_owner_check CHECK (owner_contact_id IS NOT NULL OR organization_id IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS pfre_secure_credentials_contact_idx
  ON public.pfre_secure_credentials (owner_contact_id, credential_status);
CREATE INDEX IF NOT EXISTS pfre_secure_credentials_org_idx
  ON public.pfre_secure_credentials (organization_id, credential_status);

COMMIT;
