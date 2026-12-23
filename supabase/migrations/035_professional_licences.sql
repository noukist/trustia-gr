-- =============================================================
-- 035_professional_licences.sql
-- =============================================================
-- Some trades need a licence (lib/licences.ts lists them). The
-- professional writes its number, an admin checks it, and the profile
-- says which of the two has happened.
--
--   professional_licences   one row per professional. The number and the
--                           issuer are read only by the owner and admins.
--   declare_licence()       the professional writes or changes their own
--   check_licence()         an admin confirms or refuses it
--   licences_to_check()     the list for the admin page
--   public_licence()        what anybody may know: status and date
--
-- Nobody writes to the table directly, so nobody can confirm their own.
-- Safe to run twice.
-- =============================================================

CREATE TABLE IF NOT EXISTS public.professional_licences (
  professional_id uuid PRIMARY KEY REFERENCES public.professionals(id) ON DELETE CASCADE,
  -- The trade it was given for: a licence says nothing about another trade
  category_id     text NOT NULL,
  licence_number  text NOT NULL CHECK (length(licence_number) BETWEEN 1 AND 60),
  issuer          text NOT NULL CHECK (length(issuer) BETWEEN 1 AND 120),
  status          text NOT NULL DEFAULT 'declared' CHECK (status IN ('declared', 'verified', 'refused')),
  -- Why it was refused, shown to the professional
  note            text CHECK (length(note) <= 300),
  declared_at     timestamptz NOT NULL DEFAULT now(),
  checked_at      timestamptz,
  checked_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  -- The name on the profile when it was checked. After a change of name
  -- the check no longer counts, or one person's licence could serve another.
  checked_name    text
);

ALTER TABLE public.professional_licences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_licences FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.professional_licences TO authenticated;

DROP POLICY IF EXISTS professional_licences_read ON public.professional_licences;
CREATE POLICY professional_licences_read ON public.professional_licences
  FOR SELECT TO authenticated USING (
    (SELECT public.is_admin())
    OR professional_id IN (SELECT id FROM public.professionals WHERE user_id = (SELECT auth.uid()))
  );

-- ── The professional writes their licence ─────────────────────
CREATE OR REPLACE FUNCTION public.declare_licence(p_number text, p_issuer text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pro professionals%ROWTYPE;
BEGIN
  SELECT * INTO pro FROM professionals WHERE user_id = auth.uid() AND deleted_at IS NULL;
  IF pro.id IS NULL THEN
    RAISE EXCEPTION 'not_a_professional' USING ERRCODE = '42501';
  END IF;

  INSERT INTO professional_licences AS l (professional_id, category_id, licence_number, issuer)
  VALUES (pro.id, pro.category_id, coalesce(trim(p_number), ''), coalesce(trim(p_issuer), ''))
  ON CONFLICT (professional_id) DO UPDATE
  SET category_id = EXCLUDED.category_id, licence_number = EXCLUDED.licence_number, issuer = EXCLUDED.issuer,
      status = 'declared', note = NULL, declared_at = now(),
      checked_at = NULL, checked_by = NULL, checked_name = NULL
  -- Saving the same thing again keeps the check, unless the name has changed since
  WHERE (l.category_id, l.licence_number, l.issuer) IS DISTINCT FROM (EXCLUDED.category_id, EXCLUDED.licence_number, EXCLUDED.issuer)
     OR l.status = 'refused'
     OR l.checked_name IS DISTINCT FROM CASE WHEN l.status = 'verified' THEN pro.first_name || ' ' || pro.last_name END;
END;
$$;

-- ── An admin answers ──────────────────────────────────────────
-- p_number and p_name are what the admin had on the screen: if the
-- professional changed them meanwhile, nothing is confirmed.
CREATE OR REPLACE FUNCTION public.check_licence(p_professional_id uuid, p_number text, p_name text, p_ok boolean, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF p_ok IS NULL THEN
    RAISE EXCEPTION 'missing_answer';
  END IF;

  UPDATE professional_licences l
  SET status       = CASE WHEN p_ok THEN 'verified' ELSE 'refused' END,
      note         = CASE WHEN p_ok THEN NULL ELSE nullif(trim(p_note), '') END,
      checked_at   = now(),
      checked_by   = auth.uid(),
      checked_name = p.first_name || ' ' || p.last_name
  FROM professionals p
  WHERE l.professional_id = p_professional_id AND p.id = l.professional_id
    AND l.licence_number = p_number AND l.category_id = p.category_id
    AND p.first_name || ' ' || p.last_name = p_name;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'changed_meanwhile' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

-- ── What waits for an admin ───────────────────────────────────
-- A function, because the phone of a professional is closed to direct
-- reading, also for admins (migration 033). Empty for everybody else.
CREATE OR REPLACE FUNCTION public.licences_to_check()
RETURNS TABLE (professional_id uuid, category_id text, licence_number text, issuer text, name text, phone text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, l.category_id, l.licence_number, l.issuer, p.first_name || ' ' || p.last_name, p.phone::text
  FROM professional_licences l JOIN professionals p ON p.id = l.professional_id
  WHERE (SELECT public.is_admin()) AND l.status = 'declared'
    AND l.category_id = p.category_id AND p.deleted_at IS NULL
  ORDER BY l.declared_at, p.id;
$$;

-- ── What the profile shows ────────────────────────────────────
-- No row: nothing was declared, or an admin refused it.
CREATE OR REPLACE FUNCTION public.public_licence(p_professional_id uuid)
RETURNS TABLE (status text, checked_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN ok THEN 'verified' ELSE 'declared' END, CASE WHEN ok THEN c END
  FROM (
    SELECT l.status = 'verified' AND l.checked_name = p.first_name || ' ' || p.last_name AS ok, l.checked_at AS c
    FROM professional_licences l JOIN professionals p ON p.id = l.professional_id
    WHERE p.id = p_professional_id AND p.status::text = 'active' AND p.deleted_at IS NULL
      AND l.category_id = p.category_id AND l.status <> 'refused'
  ) x;
$$;

REVOKE EXECUTE ON FUNCTION public.declare_licence(text, text)                              FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.check_licence(uuid, text, text, boolean, text)           FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.licences_to_check()                                      FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.licences_to_check()                                      TO authenticated;
GRANT  EXECUTE ON FUNCTION public.declare_licence(text, text)                              TO authenticated;
GRANT  EXECUTE ON FUNCTION public.check_licence(uuid, text, text, boolean, text)           TO authenticated;
GRANT  EXECUTE ON FUNCTION public.public_licence(uuid)                                     TO anon, authenticated;
