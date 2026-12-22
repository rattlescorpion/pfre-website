-- Organisation-scoped SIM operator/provider directory. Built-in Indian providers are seeded lazily per organisation.
BEGIN;
CREATE TABLE IF NOT EXISTS public.sim_service_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  provider_name VARCHAR(80) NOT NULL,
  normalized_name VARCHAR(80) NOT NULL,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sim_service_providers_org_name_uq UNIQUE (organization_id, normalized_name),
  CONSTRAINT sim_service_providers_name_ck CHECK (BTRIM(provider_name) <> '' AND BTRIM(normalized_name) <> '')
);
CREATE INDEX IF NOT EXISTS ix_sim_service_providers_org_active
  ON public.sim_service_providers(organization_id, is_active, lower(provider_name));
COMMIT;
