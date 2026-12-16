-- Preview-only additive cursor for idempotent CRM follow-up reminders.
ALTER TABLE public.pfre_crm_leads
    ADD COLUMN IF NOT EXISTS follow_up_notified_at timestamptz NULL,
    ADD COLUMN IF NOT EXISTS follow_up_notified_for timestamptz NULL,
    ADD COLUMN IF NOT EXISTS follow_up_notified_membership_id uuid NULL;

COMMENT ON COLUMN public.pfre_crm_leads.follow_up_notified_at IS
    'When the current follow-up instant was notified in the in-app CRM inbox.';
COMMENT ON COLUMN public.pfre_crm_leads.follow_up_notified_for IS
    'Exact follow-up instant associated with the last in-app reminder.';
COMMENT ON COLUMN public.pfre_crm_leads.follow_up_notified_membership_id IS
    'Organization membership that received the last in-app reminder.';
