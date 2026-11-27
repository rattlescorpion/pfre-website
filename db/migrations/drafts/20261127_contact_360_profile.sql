ALTER TABLE contacts ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS deletion_reason text;

CREATE TABLE IF NOT EXISTS contact_professions (
 id bigserial PRIMARY KEY, organization_id uuid NOT NULL, contact_id varchar(64) NOT NULL,
 profession_name varchar(160) NOT NULL, specialization varchar(160), industry varchar(120),
 valid_from date, valid_to date, is_current boolean NOT NULL DEFAULT true,
 source_reference varchar(500), notes text, created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT contact_professions_contact_fk FOREIGN KEY (organization_id,contact_id)
 REFERENCES contacts(organization_id,id) ON DELETE RESTRICT,
 CONSTRAINT contact_professions_dates_ck CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS ix_contact_professions_contact ON contact_professions(organization_id,contact_id);

CREATE TABLE IF NOT EXISTS contact_qualifications (
 id bigserial PRIMARY KEY, organization_id uuid NOT NULL, contact_id varchar(64) NOT NULL,
 qualification_name varchar(200) NOT NULL, qualification_level varchar(100), institution varchar(255),
 university_or_board varchar(255), year_awarded smallint, certificate_number varchar(160),
 issue_date date, expiry_date date, verification_status varchar(30) NOT NULL DEFAULT 'unverified',
 document_ref text, notes text, created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT contact_qualifications_contact_fk FOREIGN KEY (organization_id,contact_id)
 REFERENCES contacts(organization_id,id) ON DELETE RESTRICT,
 CONSTRAINT contact_qualifications_year_ck CHECK (year_awarded IS NULL OR year_awarded BETWEEN 1800 AND 2200),
 CONSTRAINT contact_qualifications_dates_ck CHECK (expiry_date IS NULL OR issue_date IS NULL OR expiry_date >= issue_date),
 CONSTRAINT contact_qualifications_status_ck CHECK (verification_status IN ('unverified','verified','expired','cancelled','under_review'))
);
CREATE INDEX IF NOT EXISTS ix_contact_qualifications_contact ON contact_qualifications(organization_id,contact_id);

CREATE TABLE IF NOT EXISTS contact_professional_registrations (
 id bigserial PRIMARY KEY, organization_id uuid NOT NULL, contact_id varchar(64) NOT NULL,
 authority_name varchar(200) NOT NULL, registration_type varchar(120) NOT NULL,
 registration_number varchar(160) NOT NULL, jurisdiction varchar(160), registration_class varchar(120),
 issued_on date, expires_on date, status varchar(30) NOT NULL DEFAULT 'unverified',
 verified_at timestamptz, verification_source varchar(500), document_ref text, notes text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT contact_professional_registrations_contact_fk FOREIGN KEY (organization_id,contact_id)
 REFERENCES contacts(organization_id,id) ON DELETE RESTRICT,
 CONSTRAINT contact_professional_registrations_dates_ck CHECK (expires_on IS NULL OR issued_on IS NULL OR expires_on >= issued_on),
 CONSTRAINT contact_professional_registrations_status_ck CHECK (status IN ('unverified','verified','expired','cancelled','under_review','not_applicable'))
);
CREATE INDEX IF NOT EXISTS ix_contact_professional_registrations_contact ON contact_professional_registrations(organization_id,contact_id);

CREATE TABLE IF NOT EXISTS contact_employment_links (
 id bigserial PRIMARY KEY, organization_id uuid NOT NULL, contact_id varchar(64) NOT NULL,
 company_id uuid NOT NULL, relationship_type varchar(50) NOT NULL,
 designation varchar(160), department varchar(120), employee_reference varchar(100),
 reporting_contact_id varchar(64), valid_from date, valid_to date,
 is_primary boolean NOT NULL DEFAULT false, verification_status varchar(30) NOT NULL DEFAULT 'unverified',
 source_reference varchar(500), notes text, created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 CONSTRAINT contact_employment_links_contact_fk FOREIGN KEY (organization_id,contact_id)
 REFERENCES contacts(organization_id,id) ON DELETE RESTRICT,
 CONSTRAINT contact_employment_links_company_fk FOREIGN KEY (organization_id,company_id)
 REFERENCES companies(organization_id,id) ON DELETE RESTRICT,
 CONSTRAINT contact_employment_links_manager_fk FOREIGN KEY (organization_id,reporting_contact_id)
 REFERENCES contacts(organization_id,id) ON DELETE RESTRICT,
 CONSTRAINT contact_employment_links_dates_ck CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);
CREATE INDEX IF NOT EXISTS ix_contact_employment_links_contact ON contact_employment_links(organization_id,contact_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_contact_employment_links_company ON contact_employment_links(organization_id,company_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS contact_timeline_events (
 id bigserial PRIMARY KEY, organization_id uuid NOT NULL, contact_id varchar(64) NOT NULL,
 event_type varchar(60) NOT NULL, title varchar(255) NOT NULL, description text,
 occurred_at timestamptz NOT NULL DEFAULT now(), source_type varchar(60),
 source_id varchar(100), visibility varchar(20) NOT NULL DEFAULT 'internal',
 created_by uuid, created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT contact_timeline_events_contact_fk FOREIGN KEY (organization_id,contact_id)
 REFERENCES contacts(organization_id,id) ON DELETE RESTRICT,
 CONSTRAINT contact_timeline_events_visibility_ck CHECK (visibility IN ('internal','restricted','customer_visible'))
);
CREATE INDEX IF NOT EXISTS ix_contact_timeline_events_contact_time ON contact_timeline_events(organization_id,contact_id,occurred_at DESC);
