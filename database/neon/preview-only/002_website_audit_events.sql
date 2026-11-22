-- Additive tenant-aware audit storage for PFRE website-session API writes.
-- Apply only to the disposable Neon Preview branch before enabling write routes.
CREATE TABLE IF NOT EXISTS public.website_audit_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL,
    user_id uuid NOT NULL,
    membership_id uuid NOT NULL,
    action_key varchar(160) NOT NULL,
    entity_type varchar(160) NOT NULL,
    entity_id text NULL,
    http_method varchar(12) NOT NULL,
    request_path text NOT NULL,
    request_id varchar(255) NULL,
    status_code smallint NOT NULL CHECK (status_code BETWEEN 100 AND 599),
    ip_address inet NULL,
    user_agent text NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT website_audit_events_organization_fk
        FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT,
    CONSTRAINT website_audit_events_user_fk
        FOREIGN KEY (user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT,
    CONSTRAINT website_audit_events_membership_fk
        FOREIGN KEY (organization_id, membership_id)
        REFERENCES public.organization_memberships(organization_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS ix_website_audit_events_org_created
    ON public.website_audit_events (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS ix_website_audit_events_org_entity
    ON public.website_audit_events (organization_id, entity_type, entity_id);

CREATE INDEX IF NOT EXISTS ix_website_audit_events_org_user_created
    ON public.website_audit_events (organization_id, user_id, created_at DESC);
