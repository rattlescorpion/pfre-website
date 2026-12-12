-- Stage 4: Contact 360 normalized communication channels and internal timeline.
-- Additive; only on the disposable Production-derived compatibility rehearsal branch.
-- Does not copy or expose PAN, raw_json, or identity documents.

BEGIN;

CREATE TABLE public.contact_phone_numbers (
 id bigserial PRIMARY KEY,
 contact_id varchar(255) NOT NULL,
 country_calling_code_id bigint,
 phone_number varchar(64) NOT NULL,
 phone_e164 varchar(32),
 phone_type varchar(32) NOT NULL DEFAULT 'mobile',
 is_primary boolean NOT NULL DEFAULT false,
 is_whatsapp boolean NOT NULL DEFAULT false,
 verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
 organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
 CONSTRAINT contact_phone_numbers_contact_fk
  FOREIGN KEY (organization_id,contact_id)
  REFERENCES public.contacts(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX idx_contact_phone_numbers_contact ON public.contact_phone_numbers (contact_id);
CREATE INDEX idx_contact_phone_numbers_organization_id ON public.contact_phone_numbers (organization_id);
CREATE INDEX idx_contact_phone_numbers_lookup ON public.contact_phone_numbers (organization_id,phone_number);

CREATE TABLE public.contact_email_addresses (
 id bigserial PRIMARY KEY,
 contact_id varchar(255) NOT NULL,
 email_address varchar(254) NOT NULL,
 email_type varchar(32) NOT NULL DEFAULT 'personal',
 is_primary boolean NOT NULL DEFAULT false,
 verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
 organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
 CONSTRAINT contact_email_addresses_contact_fk
  FOREIGN KEY (organization_id,contact_id)
  REFERENCES public.contacts(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX idx_contact_email_addresses_contact ON public.contact_email_addresses (contact_id);
CREATE INDEX idx_contact_email_addresses_organization_id ON public.contact_email_addresses (organization_id);
CREATE INDEX idx_contact_email_addresses_lookup ON public.contact_email_addresses (organization_id,lower(email_address));

CREATE TABLE public.contact_timeline_events (
 id bigserial PRIMARY KEY,
 organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
 contact_id varchar(255) NOT NULL,
 event_type varchar(100) NOT NULL,
 title varchar(255) NOT NULL,
 description text,
 occurred_at timestamptz NOT NULL DEFAULT now(),
 source_type varchar(100),
 source_id varchar(255),
 visibility varchar(32) NOT NULL DEFAULT 'internal',
 created_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT contact_timeline_events_visibility_ck
  CHECK (visibility IN ('internal','restricted','customer_visible')),
 CONSTRAINT contact_timeline_events_contact_fk
  FOREIGN KEY (organization_id,contact_id)
  REFERENCES public.contacts(organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX ix_contact_timeline_events_contact_time
 ON public.contact_timeline_events (organization_id,contact_id,occurred_at DESC);

COMMIT;
