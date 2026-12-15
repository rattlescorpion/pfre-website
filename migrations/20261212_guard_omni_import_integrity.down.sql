-- Roll back Omni 360° import integrity guardrails.
DROP TRIGGER IF EXISTS omni_import_audit_events_no_mutation ON public.omni_import_audit_events;
DROP TRIGGER IF EXISTS omni_import_audit_events_no_truncate ON public.omni_import_audit_events;
DROP TRIGGER IF EXISTS omni_import_batches_guard_update ON public.omni_import_batches;
DROP TRIGGER IF EXISTS omni_import_batches_no_delete ON public.omni_import_batches;
DROP TRIGGER IF EXISTS omni_import_batches_no_truncate ON public.omni_import_batches;
DROP TRIGGER IF EXISTS omni_import_items_guard_update ON public.omni_import_items;
DROP TRIGGER IF EXISTS omni_import_items_no_truncate ON public.omni_import_items;
DROP TRIGGER IF EXISTS omni_contact_field_provenance_guard_update ON public.omni_contact_field_provenance;
DROP TRIGGER IF EXISTS omni_contact_field_provenance_no_truncate ON public.omni_contact_field_provenance;

DROP FUNCTION IF EXISTS public.omni_guard_contact_field_provenance();
DROP FUNCTION IF EXISTS public.omni_guard_import_item_update();
DROP FUNCTION IF EXISTS public.omni_guard_import_batch_update();
DROP FUNCTION IF EXISTS public.omni_reject_append_only_mutation();

-- Restore the original nullable actor-reference behavior when rolling back.
ALTER TABLE public.omni_import_audit_events
  DROP CONSTRAINT IF EXISTS omni_import_audit_events_actor_user_id_fkey;
ALTER TABLE public.omni_import_audit_events
  ADD CONSTRAINT omni_import_audit_events_actor_user_id_fkey
  FOREIGN KEY (actor_user_id) REFERENCES public.app_users(id) ON DELETE SET NULL;

ALTER TABLE public.omni_contact_field_provenance
  DROP CONSTRAINT IF EXISTS omni_contact_field_provenance_actor_fk;
ALTER TABLE public.omni_contact_field_provenance
  DROP CONSTRAINT IF EXISTS omni_contact_field_provenance_recorded_by_user_id_fkey;
ALTER TABLE public.omni_contact_field_provenance
  ADD CONSTRAINT omni_contact_field_provenance_actor_fk
  FOREIGN KEY (recorded_by_user_id) REFERENCES public.app_users(id) ON DELETE SET NULL;

ALTER TABLE public.omni_import_items
  DROP CONSTRAINT IF EXISTS omni_import_items_reviewed_by_user_id_fkey;
ALTER TABLE public.omni_import_items
  ADD CONSTRAINT omni_import_items_reviewed_by_user_id_fkey
  FOREIGN KEY (reviewed_by_user_id) REFERENCES public.app_users(id) ON DELETE SET NULL;
