-- Preview-only additive CRM notification foundation.
-- Links a CRM team-directory record to a real organization membership.
-- Notifications remain in-app only; this migration does not enable email/WhatsApp.
BEGIN;

-- Required for a composite tenant-safe foreign key from the account mapping.
CREATE UNIQUE INDEX IF NOT EXISTS pfre_team_members_org_id_id_unique
    ON public.pfre_team_members (organization_id, id);

CREATE TABLE IF NOT EXISTS public.pfre_team_member_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL,
    team_member_id bigint NOT NULL,
    membership_id uuid NOT NULL,
    linked_by_user_id uuid NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT pfre_team_member_accounts_team_member_fk
        FOREIGN KEY (organization_id, team_member_id)
        REFERENCES public.pfre_team_members (organization_id, id)
        ON DELETE RESTRICT,
    CONSTRAINT pfre_team_member_accounts_membership_fk
        FOREIGN KEY (organization_id, membership_id)
        REFERENCES public.organization_memberships (organization_id, id)
        ON DELETE RESTRICT,
    CONSTRAINT pfre_team_member_accounts_linked_by_fk
        FOREIGN KEY (linked_by_user_id)
        REFERENCES public.app_users (id)
        ON DELETE SET NULL,
    CONSTRAINT pfre_team_member_accounts_org_team_member_unique
        UNIQUE (organization_id, team_member_id),
    CONSTRAINT pfre_team_member_accounts_org_membership_unique
        UNIQUE (organization_id, membership_id)
);

CREATE INDEX IF NOT EXISTS pfre_team_member_accounts_membership_idx
    ON public.pfre_team_member_accounts (organization_id, membership_id);

CREATE TABLE IF NOT EXISTS public.pfre_crm_notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL,
    recipient_membership_id uuid NOT NULL,
    idempotency_key varchar(240) NOT NULL,
    category varchar(60) NOT NULL DEFAULT 'crm_follow_up',
    title varchar(180) NOT NULL,
    body text NOT NULL,
    resource_type varchar(80) NOT NULL,
    resource_id varchar(180) NOT NULL,
    scheduled_for timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
    read_at timestamptz NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT pfre_crm_notifications_membership_fk
        FOREIGN KEY (organization_id, recipient_membership_id)
        REFERENCES public.organization_memberships (organization_id, id)
        ON DELETE RESTRICT,
    CONSTRAINT pfre_crm_notifications_recipient_idempotency_unique
        UNIQUE (organization_id, recipient_membership_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS pfre_crm_notifications_unread_idx
    ON public.pfre_crm_notifications (organization_id, recipient_membership_id, created_at DESC)
    WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS pfre_crm_notifications_due_idx
    ON public.pfre_crm_notifications (scheduled_for, organization_id)
    WHERE read_at IS NULL;

COMMENT ON TABLE public.pfre_team_member_accounts IS
    'Explicit tenant-scoped link between a PFRE team directory record and an authenticated organization membership. Never infer this link from email equality.';
COMMENT ON TABLE public.pfre_crm_notifications IS
    'Tenant-scoped in-app CRM notification inbox. Idempotency is enforced per organization and recipient membership. No external delivery is implied.';

COMMIT;
