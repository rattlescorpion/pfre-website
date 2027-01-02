-- Preview-only additive migration: store an exact follow-up instant without
-- rewriting historical date-only follow-ups. All instants are timestamptz.
-- Apply only to the disposable Neon Preview branch after review.
ALTER TABLE public.pfre_crm_leads
    ADD COLUMN IF NOT EXISTS follow_up_at_time timestamptz NULL;

COMMENT ON COLUMN public.pfre_crm_leads.follow_up_at_time IS
    'Exact CRM follow-up instant. API accepts ISO-8601 with offset; UI displays in Asia/Kolkata. Historical follow_up_at dates remain date-only and are not assigned an invented time.';
