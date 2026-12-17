-- Tenant-scoped, approval-gated public project catalogue.
-- Adds a separate publication record; project master records remain private by default.
-- Review and apply through the normal migration process. This file is NOT applied automatically.

BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'projects_id_organization_id_unique'
      AND conrelid = 'public.projects'::regclass
  ) THEN
    ALTER TABLE public.projects
      ADD CONSTRAINT projects_id_organization_id_unique
      UNIQUE (id, organization_id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.project_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL
    REFERENCES public.organizations(id) ON DELETE RESTRICT,
  project_id VARCHAR(64) NOT NULL,
  public_slug VARCHAR(255) NOT NULL,
  publication_status VARCHAR(20) NOT NULL DEFAULT 'draft'
    CHECK (publication_status IN ('draft', 'pending_review', 'published', 'unpublished')),
  public_data JSONB NOT NULL
    CHECK (jsonb_typeof(public_data) = 'object'),
  created_by_user_id UUID
    REFERENCES public.app_users(id) ON DELETE SET NULL,
  updated_by_user_id UUID
    REFERENCES public.app_users(id) ON DELETE SET NULL,
  approved_by_user_id UUID
    REFERENCES public.app_users(id) ON DELETE SET NULL,
  submitted_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT project_publications_project_org_fk
    FOREIGN KEY (project_id, organization_id)
    REFERENCES public.projects(id, organization_id) ON DELETE RESTRICT,
  CONSTRAINT project_publications_slug_format_check
    CHECK (public_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT project_publications_project_unique
    UNIQUE (project_id, organization_id),
  CONSTRAINT project_publications_slug_unique
    UNIQUE (public_slug)
);

CREATE INDEX IF NOT EXISTS project_publications_public_feed_idx
  ON public.project_publications (published_at DESC)
  WHERE publication_status = 'published';

CREATE INDEX IF NOT EXISTS project_publications_org_status_idx
  ON public.project_publications (organization_id, publication_status, updated_at DESC);

COMMIT;
