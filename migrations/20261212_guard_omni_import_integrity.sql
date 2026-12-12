-- Omni 360° import integrity guardrails.
-- Apply only after the controlled import staging and provenance tables exist.
-- Audit rows are append-only; provenance permits only one-way verification decisions.
-- Import batch/item state transitions and counters are guarded at the database boundary.

CREATE OR REPLACE FUNCTION public.omni_reject_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% is append-only; % is not permitted', TG_TABLE_NAME, TG_OP
    USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS omni_import_audit_events_no_mutation ON public.omni_import_audit_events;
CREATE TRIGGER omni_import_audit_events_no_mutation
BEFORE UPDATE OR DELETE ON public.omni_import_audit_events
FOR EACH ROW EXECUTE FUNCTION public.omni_reject_append_only_mutation();

DROP TRIGGER IF EXISTS omni_import_audit_events_no_truncate ON public.omni_import_audit_events;
CREATE TRIGGER omni_import_audit_events_no_truncate
BEFORE TRUNCATE ON public.omni_import_audit_events
FOR EACH STATEMENT EXECUTE FUNCTION public.omni_reject_append_only_mutation();

CREATE OR REPLACE FUNCTION public.omni_guard_import_batch_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  allowed boolean := false;
BEGIN
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id
     OR NEW.id IS DISTINCT FROM OLD.id
     OR NEW.source_type IS DISTINCT FROM OLD.source_type
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Import batch identity fields are immutable'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.item_count < OLD.item_count
     OR NEW.approved_count < OLD.approved_count
     OR NEW.rejected_count < OLD.rejected_count THEN
    RAISE EXCEPTION 'Import batch counters cannot decrease'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.approved_count + NEW.rejected_count > NEW.item_count THEN
    RAISE EXCEPTION 'Approved and rejected counts cannot exceed item count'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    allowed := CASE OLD.status
      WHEN 'staged' THEN NEW.status IN ('processing', 'rejected', 'failed')
      WHEN 'processing' THEN NEW.status IN ('ready_for_review', 'rejected', 'failed')
      WHEN 'ready_for_review' THEN NEW.status IN ('partially_approved', 'completed', 'rejected', 'failed')
      WHEN 'partially_approved' THEN NEW.status IN ('completed', 'rejected', 'failed')
      ELSE false
    END;
    IF NOT allowed THEN
      RAISE EXCEPTION 'Invalid import batch status transition: % -> %', OLD.status, NEW.status
        USING ERRCODE = '23514';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS omni_import_batches_guard_update ON public.omni_import_batches;
CREATE TRIGGER omni_import_batches_guard_update
BEFORE UPDATE ON public.omni_import_batches
FOR EACH ROW EXECUTE FUNCTION public.omni_guard_import_batch_update();

DROP TRIGGER IF EXISTS omni_import_batches_no_delete ON public.omni_import_batches;
CREATE TRIGGER omni_import_batches_no_delete
BEFORE DELETE ON public.omni_import_batches
FOR EACH ROW EXECUTE FUNCTION public.omni_reject_append_only_mutation();

DROP TRIGGER IF EXISTS omni_import_batches_no_truncate ON public.omni_import_batches;
CREATE TRIGGER omni_import_batches_no_truncate
BEFORE TRUNCATE ON public.omni_import_batches
FOR EACH STATEMENT EXECUTE FUNCTION public.omni_reject_append_only_mutation();

CREATE OR REPLACE FUNCTION public.omni_guard_import_item_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  allowed boolean := false;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Import items are retained for audit; DELETE is not permitted'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
     OR NEW.batch_id IS DISTINCT FROM OLD.batch_id
     OR NEW.source_item_type IS DISTINCT FROM OLD.source_item_type
     OR NEW.item_fingerprint IS DISTINCT FROM OLD.item_fingerprint
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Import item identity fields are immutable'
      USING ERRCODE = '55000';
  END IF;

  IF OLD.review_status IN ('committed', 'rejected', 'failed')
     AND (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
    RAISE EXCEPTION 'Terminal import items are immutable'
      USING ERRCODE = '55000';
  END IF;

  IF OLD.encrypted_payload IS NOT NULL
     AND (NEW.encrypted_payload IS DISTINCT FROM OLD.encrypted_payload
       OR NEW.encryption_key_version IS DISTINCT FROM OLD.encryption_key_version) THEN
    RAISE EXCEPTION 'Encrypted import payload and key version are immutable once stored'
      USING ERRCODE = '55000';
  END IF;

  IF (NEW.encrypted_payload IS NULL) <> (NEW.encryption_key_version IS NULL) THEN
    RAISE EXCEPTION 'Encrypted payload and encryption key version must be set together'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.review_status IS DISTINCT FROM OLD.review_status THEN
    allowed := CASE OLD.review_status
      WHEN 'staged' THEN NEW.review_status IN ('needs_review', 'approved', 'rejected', 'failed')
      WHEN 'needs_review' THEN NEW.review_status IN ('approved', 'rejected', 'failed')
      WHEN 'approved' THEN NEW.review_status IN ('committed', 'failed')
      ELSE false
    END;
    IF NOT allowed THEN
      RAISE EXCEPTION 'Invalid import item status transition: % -> %', OLD.review_status, NEW.review_status
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.review_status = 'committed' AND NEW.committed_at IS NULL THEN
    RAISE EXCEPTION 'Committed import items require committed_at'
      USING ERRCODE = '23514';
  END IF;

  IF OLD.committed_at IS NOT NULL AND NEW.committed_at IS DISTINCT FROM OLD.committed_at THEN
    RAISE EXCEPTION 'committed_at is immutable once set'
      USING ERRCODE = '55000';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS omni_import_items_guard_update ON public.omni_import_items;
CREATE TRIGGER omni_import_items_guard_update
BEFORE UPDATE OR DELETE ON public.omni_import_items
FOR EACH ROW EXECUTE FUNCTION public.omni_guard_import_item_update();

DROP TRIGGER IF EXISTS omni_import_items_no_truncate ON public.omni_import_items;
CREATE TRIGGER omni_import_items_no_truncate
BEFORE TRUNCATE ON public.omni_import_items
FOR EACH STATEMENT EXECUTE FUNCTION public.omni_reject_append_only_mutation();

CREATE OR REPLACE FUNCTION public.omni_guard_contact_field_provenance()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Contact field provenance is retained for lineage; DELETE is not permitted'
      USING ERRCODE = '55000';
  END IF;

  IF (to_jsonb(NEW) - 'verification_status') IS DISTINCT FROM (to_jsonb(OLD) - 'verification_status') THEN
    RAISE EXCEPTION 'Contact field provenance source attribution is immutable'
      USING ERRCODE = '55000';
  END IF;

  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
     AND NOT (OLD.verification_status = 'unverified' AND NEW.verification_status IN ('verified', 'rejected')) THEN
    RAISE EXCEPTION 'Invalid provenance verification transition: % -> %', OLD.verification_status, NEW.verification_status
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS omni_contact_field_provenance_guard_update ON public.omni_contact_field_provenance;
CREATE TRIGGER omni_contact_field_provenance_guard_update
BEFORE UPDATE OR DELETE ON public.omni_contact_field_provenance
FOR EACH ROW EXECUTE FUNCTION public.omni_guard_contact_field_provenance();

DROP TRIGGER IF EXISTS omni_contact_field_provenance_no_truncate ON public.omni_contact_field_provenance;
CREATE TRIGGER omni_contact_field_provenance_no_truncate
BEFORE TRUNCATE ON public.omni_contact_field_provenance
FOR EACH STATEMENT EXECUTE FUNCTION public.omni_reject_append_only_mutation();

-- Immutable event rows cannot coexist with ON DELETE SET NULL actor FKs:
-- preserve the actor reference and require user soft-deletion instead.
ALTER TABLE public.omni_import_audit_events
  DROP CONSTRAINT IF EXISTS omni_import_audit_events_actor_user_id_fkey;
ALTER TABLE public.omni_import_audit_events
  ADD CONSTRAINT omni_import_audit_events_actor_user_id_fkey
  FOREIGN KEY (actor_user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;

ALTER TABLE public.omni_contact_field_provenance
  DROP CONSTRAINT IF EXISTS omni_contact_field_provenance_actor_fk;
ALTER TABLE public.omni_contact_field_provenance
  DROP CONSTRAINT IF EXISTS omni_contact_field_provenance_recorded_by_user_id_fkey;
ALTER TABLE public.omni_contact_field_provenance
  ADD CONSTRAINT omni_contact_field_provenance_actor_fk
  FOREIGN KEY (recorded_by_user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;

-- Terminal review rows must retain their reviewer reference; users are soft-deleted.
ALTER TABLE public.omni_import_items
  DROP CONSTRAINT IF EXISTS omni_import_items_reviewed_by_user_id_fkey;
ALTER TABLE public.omni_import_items
  ADD CONSTRAINT omni_import_items_reviewed_by_user_id_fkey
  FOREIGN KEY (reviewed_by_user_id) REFERENCES public.app_users(id) ON DELETE RESTRICT;
