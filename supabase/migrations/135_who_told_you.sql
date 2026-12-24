-- =============================================================
-- 135_who_told_you.sql
-- =============================================================
-- "Who told you about us?" at the registration of a professional:
-- optional, in their own words. Asked from the first day, because later
-- nobody remembers.
--
--   professional_sources   one answer per professional. Read by the
--                          professional and by staff who may see
--                          professionals of that category (pros.view)
--   say_who_told_you()     the professional writes it once. A second
--                          answer changes nothing: it says how they came
--
-- The answer may hold the name of somebody else, so it is no public column
-- of `professionals`, and it goes as soon as the account is deleted.
-- No reward hangs on it.
--
-- Only adds. Needs 028. Safe to run again.
-- Way back: DROP TRIGGER forget_source ON professionals; DROP FUNCTION
-- private.forget_source(), public.say_who_told_you(text); DROP TABLE professional_sources.
-- =============================================================

CREATE TABLE IF NOT EXISTS public.professional_sources (
  professional_id uuid PRIMARY KEY REFERENCES public.professionals(id) ON DELETE CASCADE,
  heard_from      text NOT NULL CHECK (length(heard_from) BETWEEN 1 AND 120),
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.professional_sources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.professional_sources FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.professional_sources TO authenticated;

DROP POLICY IF EXISTS professional_sources_read ON public.professional_sources;
CREATE POLICY professional_sources_read ON public.professional_sources
  FOR SELECT TO authenticated USING (
    professional_id IN (
      SELECT p.id FROM public.professionals p
      WHERE p.user_id = (SELECT auth.uid())
         OR (SELECT public.is_admin())
         OR p.category_id IN (SELECT private.staff_categories('pros.view'))
    )
  );

-- ── The professional answers ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.say_who_told_you(p_text text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro_id uuid;
  -- One line: it is shown in a list
  answer text := left(btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')), 120);
BEGIN
  SELECT id INTO pro_id FROM public.professionals WHERE user_id = auth.uid() AND deleted_at IS NULL;
  IF pro_id IS NULL THEN
    RAISE EXCEPTION 'not_a_professional' USING ERRCODE = '42501';
  END IF;
  IF answer = '' THEN
    RETURN;
  END IF;
  INSERT INTO public.professional_sources (professional_id, heard_from)
  VALUES (pro_id, answer)
  ON CONFLICT (professional_id) DO NOTHING;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.say_who_told_you(text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.say_who_told_you(text) TO authenticated;

-- ── A deleted account takes it along ──────────────────────────
-- delete_my_account() (046) keeps the row of the professional and marks it
CREATE OR REPLACE FUNCTION private.forget_source()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.professional_sources WHERE professional_id = NEW.id;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.forget_source() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS forget_source ON public.professionals;
CREATE TRIGGER forget_source AFTER UPDATE OF deleted_at ON public.professionals
  FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION private.forget_source();
