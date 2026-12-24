-- =============================================================
-- 115_missing_services.sql: "Which service is missing?"
-- =============================================================
-- A visitor who does not find a service writes it in one field. No account
-- and no email: we ask for nothing that we do not need, and we promise no
-- answer.
--
-- KEPT    one row per service, with how many times it was asked for and
--         when last. Not who, not from where.
-- SEEN    by staff who may add categories, in the tab "Κατηγορίες". A row
--         disappears by itself once a category with that name exists.
-- LIMITS  what looks like an email, a phone or a link is refused, and at
--         most 50 new names an hour. Of 2,000 the least wanted makes room for
--         a new one, so that nobody can fill the list up and close it.
--         Anyone can press more than once: the numbers are a hint, no vote.
-- =============================================================

CREATE TABLE IF NOT EXISTS public.missing_services (
  key      text PRIMARY KEY,               -- the name without accents and capitals
  name     text NOT NULL,                  -- as the first person wrote it
  times    integer NOT NULL DEFAULT 1,
  first_at timestamptz NOT NULL DEFAULT now(),
  last_at  timestamptz NOT NULL DEFAULT now(),
  hidden   boolean NOT NULL DEFAULT false  -- staff put it aside
);
-- No rules and no rights: only the functions below reach it
ALTER TABLE public.missing_services ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.missing_services FROM anon, authenticated;

-- "Τεχνικός  Η/Υ" and "τεχνικος η υ" are the same service
CREATE OR REPLACE FUNCTION private.service_key(p_name text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT btrim(regexp_replace(translate(regexp_replace(normalize(lower(normalize(coalesce(p_name, ''), NFKC)), NFD),
    '[\u0300-\u036F]', '', 'g'), 'ς', 'σ'), '[^[:alnum:]]+', ' ', 'g'));
$$;
REVOKE EXECUTE ON FUNCTION private.service_key(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.suggest_service(p_name text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  clean text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  k     text;
BEGIN
  IF length(clean) > 60 OR clean ~ '[@<>]|\w\.\w\w|://|\d{4}' THEN RAISE EXCEPTION 'bad_name'; END IF;
  k := private.service_key(clean);
  IF length(k) < 3 OR k !~ '[[:alpha:]]{3}' THEN RAISE EXCEPTION 'bad_name'; END IF;

  UPDATE public.missing_services SET times = times + 1, last_at = now() WHERE key = k;
  IF FOUND THEN RETURN; END IF;

  -- New names are counted one after the other, so that many at once cannot pass together
  PERFORM pg_advisory_xact_lock(hashtext('missing_services'));
  IF (SELECT count(*) FROM public.missing_services WHERE first_at > now() - interval '1 hour') >= 50 THEN
    RAISE EXCEPTION 'too_many';
  END IF;
  -- Full: asked for the fewest times, and longest ago, goes first
  DELETE FROM public.missing_services WHERE key IN (
    SELECT m.key FROM public.missing_services m ORDER BY m.times, m.last_at
    LIMIT greatest(0, (SELECT count(*) FROM public.missing_services) - 1999));
  INSERT INTO public.missing_services (key, name) VALUES (k, clean)
  ON CONFLICT (key) DO UPDATE SET times = public.missing_services.times + 1, last_at = now();
END;
$$;

-- ── For the staff ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.staff_missing_services()
RETURNS TABLE (key text, name text, times integer, last_at timestamptz, hidden boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.key, m.name, m.times, m.last_at, m.hidden FROM public.missing_services m
  WHERE private.staff_can('categories.edit')
    AND NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.active AND c.deleted_at IS NULL
                    AND m.key IN (private.service_key(c.name_el), private.service_key(c.name_en)))
  ORDER BY m.hidden, m.times DESC, m.last_at DESC
  LIMIT 100;
$$;

CREATE OR REPLACE FUNCTION public.staff_hide_missing_service(p_key text, p_hidden boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.staff_can('categories.edit') THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
  UPDATE public.missing_services SET hidden = coalesce(p_hidden, false) WHERE key = p_key;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.suggest_service(text), public.staff_missing_services(),
  public.staff_hide_missing_service(text, boolean) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.suggest_service(text) TO anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.staff_missing_services(), public.staff_hide_missing_service(text, boolean) TO authenticated;
