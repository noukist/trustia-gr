-- =============================================================
-- 037_staff_licences.sql
-- =============================================================
-- Checking licences (035) becomes a right of staff groups (028), in the
-- categories of the group. Nobody checks their own licence, except a
-- Global admin. Every answer goes to the history. Needs 028 and 035.
-- Safe to run again.
-- =============================================================

INSERT INTO private.permissions (id, scoped) VALUES ('licences.check', true) ON CONFLICT (id) DO NOTHING;

-- Same as in 035, except who may call it and the line in the history
CREATE OR REPLACE FUNCTION public.check_licence(p_professional_id uuid, p_number text, p_name text, p_ok boolean, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro public.professionals%ROWTYPE;
  was text;
  new_status text := CASE WHEN p_ok THEN 'verified' ELSE 'refused' END;
  why text := CASE WHEN p_ok THEN NULL ELSE nullif(trim(p_note), '') END;
BEGIN
  SELECT * INTO pro FROM public.professionals WHERE id = p_professional_id FOR UPDATE;
  IF NOT public.is_admin() THEN
    IF pro.id IS NULL OR pro.category_id NOT IN (SELECT private.staff_categories('licences.check')) THEN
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
  WHERE l.professional_id = pro.id AND l.licence_number = p_number AND l.category_id = pro.category_id
    AND pro.first_name || ' ' || pro.last_name = p_name
  FOR UPDATE;
  IF was IS NULL THEN
    RAISE EXCEPTION 'changed_meanwhile' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.professional_licences
  SET status = new_status, note = why, checked_at = now(), checked_by = auth.uid(), checked_name = p_name
  WHERE professional_id = pro.id;

  PERFORM private.write_audit('licence.update', 'licence', pro.id, p_name,
    jsonb_build_object('licence', was), jsonb_strip_nulls(jsonb_build_object('licence', new_status, 'note', why)));
END;
$$;

CREATE OR REPLACE FUNCTION public.licences_to_check()
RETURNS TABLE (professional_id uuid, category_id text, licence_number text, issuer text, name text, phone text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, l.category_id, l.licence_number, l.issuer, p.first_name || ' ' || p.last_name, p.phone::text
  FROM public.professional_licences l JOIN public.professionals p ON p.id = l.professional_id
  WHERE ((SELECT public.is_admin()) OR p.category_id IN (SELECT private.staff_categories('licences.check')))
    AND l.status = 'declared' AND l.category_id = p.category_id AND p.deleted_at IS NULL
  ORDER BY l.declared_at, p.id;
$$;
