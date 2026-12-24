-- =============================================================
-- 161_licence_per_trade.sql
-- =============================================================
-- A licence is given for one trade, so a professional with several (160)
-- has one row for each trade that needs one.
--
-- The new last argument of declare_licence() and check_licence() may be
-- left out: then they mean the main trade, as the older site does.
--
-- Staff: whoever checks licences sees those of THEIR categories, also when
-- it is the second trade of the person. For a profile with one trade nothing
-- changes. All other rights still follow the main trade.
--
-- Needs 035, 037 and 160. Safe to run twice.
-- =============================================================

DO $$
BEGIN
  IF (SELECT cardinality(conkey) FROM pg_constraint
      WHERE conrelid = 'public.professional_licences'::regclass AND contype = 'p') = 1 THEN
    ALTER TABLE public.professional_licences DROP CONSTRAINT professional_licences_pkey;
    ALTER TABLE public.professional_licences ADD CONSTRAINT professional_licences_pkey PRIMARY KEY (professional_id, category_id);
  END IF;
END $$;

-- ── The professional writes a licence ─────────────────────────
DROP FUNCTION IF EXISTS public.declare_licence(text, text);
CREATE OR REPLACE FUNCTION public.declare_licence(p_number text, p_issuer text, p_category_id text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro   public.professionals%ROWTYPE;
  trade text;
BEGIN
  SELECT * INTO pro FROM public.professionals WHERE user_id = auth.uid() AND deleted_at IS NULL;
  IF pro.id IS NULL THEN
    RAISE EXCEPTION 'not_a_professional' USING ERRCODE = '42501';
  END IF;
  trade := coalesce(p_category_id, pro.category_id);
  IF NOT trade = ANY (pro.category_ids) THEN
    RAISE EXCEPTION 'unknown_category';
  END IF;

  INSERT INTO public.professional_licences AS l (professional_id, category_id, licence_number, issuer)
  VALUES (pro.id, trade, coalesce(trim(p_number), ''), coalesce(trim(p_issuer), ''))
  ON CONFLICT (professional_id, category_id) DO UPDATE
  SET licence_number = EXCLUDED.licence_number, issuer = EXCLUDED.issuer,
      status = 'declared', note = NULL, declared_at = now(),
      checked_at = NULL, checked_by = NULL, checked_name = NULL
  -- Saving the same thing again keeps the check, unless the name has changed since
  WHERE (l.licence_number, l.issuer) IS DISTINCT FROM (EXCLUDED.licence_number, EXCLUDED.issuer)
     OR l.status = 'refused'
     OR l.checked_name IS DISTINCT FROM CASE WHEN l.status = 'verified' THEN pro.first_name || ' ' || pro.last_name END;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.declare_licence(text, text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.declare_licence(text, text, text) TO authenticated;

-- ── The staff answers ─────────────────────────────────────────
DROP FUNCTION IF EXISTS public.check_licence(uuid, text, text, boolean, text);
CREATE OR REPLACE FUNCTION public.check_licence(p_professional_id uuid, p_number text, p_name text, p_ok boolean,
                                                p_note text DEFAULT NULL, p_category_id text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro public.professionals%ROWTYPE;
  trade text;
  was text;
  new_status text := CASE WHEN p_ok THEN 'verified' ELSE 'refused' END;
  why text := CASE WHEN p_ok THEN NULL ELSE nullif(trim(p_note), '') END;
BEGIN
  SELECT * INTO pro FROM public.professionals WHERE id = p_professional_id FOR UPDATE;
  trade := coalesce(p_category_id, pro.category_id);
  IF NOT public.is_admin() THEN
    IF pro.id IS NULL OR trade NOT IN (SELECT private.staff_categories('licences.check')) THEN
      RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
    END IF;
    IF pro.user_id = auth.uid() THEN
      RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF p_ok IS NULL THEN
    RAISE EXCEPTION 'missing_answer';
  END IF;

  -- What was on the screen must still be true
  SELECT l.status INTO was FROM public.professional_licences l
  WHERE l.professional_id = pro.id AND l.category_id = trade AND l.licence_number = p_number
    AND trade = ANY (pro.category_ids) AND pro.first_name || ' ' || pro.last_name = p_name
  FOR UPDATE;
  IF was IS NULL THEN
    RAISE EXCEPTION 'changed_meanwhile' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.professional_licences
  SET status = new_status, note = why, checked_at = now(), checked_by = auth.uid(), checked_name = p_name
  WHERE professional_id = pro.id AND category_id = trade;

  PERFORM private.write_audit('licence.update', 'licence', pro.id, p_name,
    jsonb_build_object('licence', was), jsonb_strip_nulls(jsonb_build_object('licence', new_status, 'note', why, 'category_id', trade)));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.check_licence(uuid, text, text, boolean, text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.check_licence(uuid, text, text, boolean, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.licences_to_check()
RETURNS TABLE (professional_id uuid, category_id text, licence_number text, issuer text, name text, phone text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, l.category_id, l.licence_number, l.issuer, p.first_name || ' ' || p.last_name, p.phone::text
  FROM public.professional_licences l JOIN public.professionals p ON p.id = l.professional_id
  WHERE ((SELECT public.is_admin()) OR l.category_id IN (SELECT private.staff_categories('licences.check')))
    AND l.status = 'declared' AND l.category_id = ANY (p.category_ids) AND p.deleted_at IS NULL
  ORDER BY l.declared_at, p.id, l.category_id;
$$;

-- ── What the profile shows ────────────────────────────────────
-- One row for each trade with a licence. public_licence() (035) keeps
-- answering for the main trade.
CREATE OR REPLACE FUNCTION public.public_licences(p_professional_id uuid)
RETURNS TABLE (category_id text, status text, checked_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT x.trade, CASE WHEN ok THEN 'verified' ELSE 'declared' END, CASE WHEN ok THEN c END
  FROM (
    SELECT l.category_id AS trade, l.status = 'verified' AND l.checked_name = p.first_name || ' ' || p.last_name AS ok, l.checked_at AS c
    FROM public.professional_licences l JOIN public.professionals p ON p.id = l.professional_id
    WHERE p.id = p_professional_id AND p.status::text = 'active' AND p.deleted_at IS NULL
      AND l.category_id = ANY (p.category_ids) AND l.status <> 'refused'
  ) x;
$$;
GRANT EXECUTE ON FUNCTION public.public_licences(uuid) TO anon, authenticated;
