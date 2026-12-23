-- Stage 5: canonical tenant-scoped name-token dictionary and ordered Contact 360 name parts.
-- Idempotent additive compatibility step for the legacy-schema PostgreSQL integration suite.
-- Production/Preview data is not modified by this CI script unless explicitly replayed on a disposable baseline.

BEGIN;

ALTER TABLE public.contacts
  ADD COLUMN IF NOT EXISTS middle_name varchar(180);

CREATE TABLE IF NOT EXISTS public.names (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  name varchar(180) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT names_org_name_uq UNIQUE (organization_id, name),
  CONSTRAINT names_org_id_uq UNIQUE (organization_id, id),
  CONSTRAINT names_nonempty_ck CHECK (btrim(name) <> '')
);

CREATE TABLE IF NOT EXISTS public.contact_name_parts (
  id bigserial PRIMARY KEY,
  organization_id uuid NOT NULL,
  contact_id varchar(255) NOT NULL,
  name_id bigint NOT NULL,
  part_type varchar(16) NOT NULL,
  position integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contact_name_parts_position_uq UNIQUE (organization_id, contact_id, part_type, position),
  CONSTRAINT contact_name_parts_type_position_ck CHECK (part_type IN ('first', 'middle', 'last') AND position > 0),
  CONSTRAINT contact_name_parts_contact_fk
    FOREIGN KEY (organization_id, contact_id)
    REFERENCES public.contacts(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT contact_name_parts_name_fk
    FOREIGN KEY (organization_id, name_id)
    REFERENCES public.names(organization_id, id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS names_org_lookup_idx
  ON public.names (organization_id, name);
CREATE INDEX IF NOT EXISTS contact_name_parts_contact_idx
  ON public.contact_name_parts (organization_id, contact_id, part_type);
CREATE INDEX IF NOT EXISTS contact_name_parts_name_idx
  ON public.contact_name_parts (organization_id, name_id);

-- Retain all existing legacy dictionary suggestions as individual exact tokens.
DO $$
BEGIN
  IF to_regclass('public.contact_name_dictionary') IS NOT NULL THEN
    EXECUTE $migrate$
      INSERT INTO public.names (organization_id, name)
      SELECT DISTINCT d.organization_id, token
      FROM public.contact_name_dictionary d
      CROSS JOIN LATERAL regexp_split_to_table(
        btrim(COALESCE(d.first_middle_name, '')), E'\\s+'
      ) AS tokens(token)
      WHERE btrim(COALESCE(d.first_middle_name, '')) <> ''
        AND token <> ''
      ON CONFLICT (organization_id, name) DO NOTHING
    $migrate$;
    EXECUTE $migrate$
      INSERT INTO public.names (organization_id, name)
      SELECT DISTINCT d.organization_id, token
      FROM public.contact_name_dictionary d
      CROSS JOIN LATERAL regexp_split_to_table(
        btrim(COALESCE(d.last_name, '')), E'\\s+'
      ) AS tokens(token)
      WHERE btrim(COALESCE(d.last_name, '')) <> ''
        AND token <> ''
      ON CONFLICT (organization_id, name) DO NOTHING
    $migrate$;
  END IF;
END
$$;

-- Backfill from structured contact fields without changing their source values.
WITH raw_parts AS (
  SELECT organization_id, id AS contact_id, 'first'::varchar AS part_type, COALESCE(first_name, '') AS full_name
  FROM public.contacts
  UNION ALL
  SELECT organization_id, id AS contact_id, 'middle'::varchar AS part_type, COALESCE(middle_name, '') AS full_name
  FROM public.contacts
  UNION ALL
  SELECT organization_id, id AS contact_id, 'last'::varchar AS part_type, COALESCE(last_name, '') AS full_name
  FROM public.contacts
),
token_parts AS (
  SELECT r.organization_id, r.contact_id, r.part_type, tokens.token, tokens.ordinality::integer AS position
  FROM raw_parts r
  CROSS JOIN LATERAL regexp_split_to_table(btrim(r.full_name), E'\\s+')
    WITH ORDINALITY AS tokens(token, ordinality)
  WHERE btrim(r.full_name) <> '' AND tokens.token <> ''
)
INSERT INTO public.names (organization_id, name)
SELECT DISTINCT organization_id, token
FROM token_parts
ON CONFLICT (organization_id, name) DO NOTHING;

WITH raw_parts AS (
  SELECT organization_id, id AS contact_id, 'first'::varchar AS part_type, COALESCE(first_name, '') AS full_name
  FROM public.contacts
  UNION ALL
  SELECT organization_id, id AS contact_id, 'middle'::varchar AS part_type, COALESCE(middle_name, '') AS full_name
  FROM public.contacts
  UNION ALL
  SELECT organization_id, id AS contact_id, 'last'::varchar AS part_type, COALESCE(last_name, '') AS full_name
  FROM public.contacts
),
token_parts AS (
  SELECT r.organization_id, r.contact_id, r.part_type, tokens.token, tokens.ordinality::integer AS position
  FROM raw_parts r
  CROSS JOIN LATERAL regexp_split_to_table(btrim(r.full_name), E'\\s+')
    WITH ORDINALITY AS tokens(token, ordinality)
  WHERE btrim(r.full_name) <> '' AND tokens.token <> ''
)
INSERT INTO public.contact_name_parts (organization_id, contact_id, name_id, part_type, position)
SELECT p.organization_id, p.contact_id, n.id, p.part_type, p.position
FROM token_parts p
JOIN public.names n
  ON n.organization_id = p.organization_id AND n.name = p.token
ON CONFLICT (organization_id, contact_id, part_type, position) DO NOTHING;

COMMIT;
