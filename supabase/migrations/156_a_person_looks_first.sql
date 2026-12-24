-- =============================================================
-- 156_a_person_looks_first.sql
-- =============================================================
-- Rules for ordinary cases, a person's judgment for exceptions. An
-- ordinary registration goes through as before. A person looks first when:
--   1. somebody registers again after deleting a badly reviewed profile,
--      or beside one that we have stopped (Stathi's decision, 24 December 2026)
--   2. somebody registers with the phone of another profile
--   3. a professional WITH reviews changes the name, or anyone changes to
--      the phone of another profile. The old one stays until the yes.
--
-- What it can not catch: a new email AND a new phone. We vet nobody.
--
-- KEPT about a deleted profile: codes made from the email and the phone,
-- the average and the number of reviews, the day. Only if the average was
-- under 3.5, for 12 months. A code is not the number itself, but whoever
-- has the database could find it by trying all numbers: it is personal
-- data, nobody can read it from the site, and the privacy page says it.
--
-- Uses triggers and replaces no function of others. Needs 046 and 155.
-- Safe to run again. Works with the old site too.
-- =============================================================

CREATE TABLE IF NOT EXISTS private.left_profiles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_codes text[] NOT NULL,
  phone_code  text,
  rating      numeric NOT NULL,
  reviews     integer NOT NULL,
  left_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.left_profiles ENABLE ROW LEVEL SECURITY;  -- no rule: only the functions here
REVOKE ALL ON private.left_profiles FROM PUBLIC, anon, authenticated;

-- +30 210 1234567 and 2101234567 are one phone. Nothing for what is no phone
CREATE OR REPLACE FUNCTION private.phone_digits(p_phone text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN length(d) >= 10 THEN right(d, 10) END FROM (SELECT regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') AS d) x;
$$;
CREATE OR REPLACE FUNCTION private.name_words(p_name text)
RETURNS text[]
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT array_agg(w ORDER BY w) FROM regexp_split_to_table(
    translate(lower(btrim(p_name)), 'άέήίόύώϊϋΐΰς', 'αεηιουωιυιυσ'), '[\s.-]+') w WHERE w <> '';
$$;
-- "Νίκος Παππάς", "ΝΙΚΟΣ ΠΑΠΠΑΣ" and "Παππάς Νίκος" are one name
CREATE OR REPLACE FUNCTION private.same_name(p_a text, p_b text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT private.name_words(p_a) = private.name_words(p_b);
$$;
REVOKE EXECUTE ON FUNCTION private.phone_digits(text), private.same_name(text, text), private.name_words(text) FROM PUBLIC, anon, authenticated;

-- Another profile, not deleted, with this phone
CREATE OR REPLACE FUNCTION private.phone_owner(p_phone text, p_except uuid)
RETURNS uuid
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT p.id FROM public.professionals p
  WHERE p.deleted_at IS NULL AND p.id <> p_except AND private.phone_digits(p.phone) = private.phone_digits(p_phone)
  ORDER BY p.created_at LIMIT 1;
$$;
REVOKE EXECUTE ON FUNCTION private.phone_owner(text, uuid) FROM PUBLIC, anon, authenticated;
-- No index on phone_digits(): whoever saves a profile would then need the right
-- to run it. It is asked only at a registration and when a phone changes

-- ── 1. Somebody leaves ────────────────────────────────────────
-- delete_my_account() (046) empties the row in the same step, so OLD is
-- the last moment in which the phone and the average are known
CREATE OR REPLACE FUNCTION private.remember_left_profile()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.review_count > 0 AND OLD.rating < 3.5 THEN
    INSERT INTO private.left_profiles (email_codes, phone_code, rating, reviews)
    -- Only the confirmed address of the account. The one on the profile was
    -- only typed, so it could be somebody else's
    SELECT coalesce((SELECT ARRAY[private.email_code(u.email::text)] FROM auth.users u WHERE u.id = OLD.user_id AND u.email_confirmed_at IS NOT NULL AND u.email IS NOT NULL), '{}'),
           private.email_code(private.phone_digits(OLD.phone)), OLD.rating, OLD.review_count;
  END IF;
  -- Their objections and new names are about the person: they go too
  DELETE FROM private.profile_cases WHERE professional_id = OLD.id;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.remember_left_profile() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_remember_left ON public.professionals;
CREATE TRIGGER trg_remember_left AFTER UPDATE OF deleted_at ON public.professionals
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION private.remember_left_profile();

-- ── 2. Somebody registers ─────────────────────────────────────
CREATE OR REPLACE FUNCTION private.look_at_new_profile()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  codes text[];
  seen  record;
  found_kind text;
  found_what jsonb;
BEGIN
  IF NEW.user_id IS NULL THEN RETURN NULL; END IF;  -- a made-up profile
  -- Two registrations with one phone, at the same moment
  PERFORM pg_advisory_xact_lock(hashtextextended('new_profile:' || coalesce(private.phone_digits(NEW.phone), ''), 0));
  SELECT array_agg(DISTINCT private.email_code(m)) INTO codes
  FROM (SELECT NEW.email::text AS m UNION SELECT u.email::text FROM auth.users u WHERE u.id = NEW.user_id) x WHERE coalesce(btrim(m), '') <> '';

  -- Beside a profile that we have stopped
  -- (by_email: the confirmed address of its account. A phone was only typed,
  -- so staff reads that it may be somebody else's)
  SELECT p.id, coalesce(private.email_code(u.email::text) = ANY (codes), false) AS by_email INTO seen
  FROM public.professionals p LEFT JOIN auth.users u ON u.id = p.user_id AND u.email_confirmed_at IS NOT NULL
  WHERE p.deleted_at IS NULL AND p.id <> NEW.id
    AND (private.phone_digits(p.phone) = private.phone_digits(NEW.phone) OR private.email_code(u.email::text) = ANY (codes))
    AND (p.status::text = 'banned' OR EXISTS (SELECT 1 FROM private.profile_cases c WHERE c.professional_id = p.id AND c.kind = 'stop' AND c.closed_at IS NULL AND p.status::text <> 'active'))
  ORDER BY by_email DESC LIMIT 1;
  IF FOUND THEN
    found_kind := 'returning'; found_what := jsonb_build_object('was', 'stopped', 'other', seen.id, 'phone_only', NOT seen.by_email);
  ELSE
    SELECT l.rating, l.reviews, l.left_at, coalesce(l.email_codes && codes, false) AS by_email INTO seen FROM private.left_profiles l
    WHERE l.left_at > now() - interval '12 months'
      AND (l.email_codes && codes OR l.phone_code = private.email_code(private.phone_digits(NEW.phone)))
    ORDER BY by_email DESC, l.left_at DESC LIMIT 1;
    IF FOUND THEN
      found_kind := 'returning';
      found_what := jsonb_build_object('was', 'left', 'rating', seen.rating, 'reviews', seen.reviews, 'left_at', seen.left_at, 'phone_only', NOT seen.by_email);
    ELSIF private.phone_owner(NEW.phone, NEW.id) IS NOT NULL THEN
      found_kind := 'same_phone'; found_what := jsonb_build_object('other', private.phone_owner(NEW.phone, NEW.id));
    ELSE
      RETURN NULL;
    END IF;
  END IF;

  INSERT INTO private.profile_cases (professional_id, kind, details) VALUES (NEW.id, found_kind, found_what);
  -- A row that arrives visible waits too, or the case would say something untrue
  UPDATE public.professionals SET status = 'inactive' WHERE id = NEW.id AND status::text = 'active';
  -- "Your profile is ready" (043) would not be true
  DELETE FROM public.notifications WHERE user_id = NEW.user_id AND kind = 'welcome_professional' AND created_at >= now() AND email_status IS DISTINCT FROM 'sent';
  PERFORM public.tell(NEW.user_id, 'profile_waits', '/dashboard', NULL,
    'Το προφίλ σου περιμένει μια ματιά', 'Θα το δει άνθρωπος πριν εμφανιστεί στο site. Μόλις φανεί, θα σου γράψουμε. Στο μεταξύ μπορείς να το συμπληρώσεις.',
    'Your profile waits for a quick look', 'A person looks at it before it appears on the site. We will write to you when it does. Meanwhile you can complete it.');
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.look_at_new_profile() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_z_look_first ON public.professionals;  -- "z": after the welcome of 043
CREATE TRIGGER trg_z_look_first AFTER INSERT ON public.professionals
  FOR EACH ROW EXECUTE FUNCTION private.look_at_new_profile();

-- register_professional() (023) switches the profile on in its next line,
-- and a payment would too. While a person has to look, it stays hidden.
-- staff_set_professional_status() closes the case first, so it passes.
CREATE OR REPLACE FUNCTION private.wait_for_a_look()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM private.profile_cases WHERE professional_id = NEW.id AND kind IN ('returning', 'same_phone') AND closed_at IS NULL) THEN
    NEW.status := 'inactive';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.wait_for_a_look() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_wait_for_a_look ON public.professionals;
CREATE TRIGGER trg_wait_for_a_look BEFORE UPDATE OF status ON public.professionals
  FOR EACH ROW WHEN (NEW.status::text = 'active') EXECUTE FUNCTION private.wait_for_a_look();

-- ── 3. Another name, or somebody else's phone ─────────────────
-- Reviews belong to a person. A profile that changes hands would carry
-- them to a stranger. Accents, capitals and the order of the words are
-- not a change. The rest of what was saved is saved.
CREATE OR REPLACE FUNCTION private.hold_new_details()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  new_name boolean;
  taken    uuid;
BEGIN
  NEW.returned_member := OLD.returned_member;  -- for staff only
  IF public.is_admin() THEN RETURN NEW; END IF;
  new_name := NOT private.same_name(concat_ws(' ', OLD.first_name, OLD.last_name), concat_ws(' ', NEW.first_name, NEW.last_name))
    AND EXISTS (SELECT 1 FROM public.reviews r WHERE r.professional_id = OLD.id AND r.deleted_at IS NULL);
  IF private.phone_digits(NEW.phone) IS DISTINCT FROM private.phone_digits(OLD.phone) THEN
    taken := private.phone_owner(NEW.phone, OLD.id);
  END IF;
  IF NOT coalesce(new_name, false) AND taken IS NULL THEN RETURN NEW; END IF;

  -- phone_too: the name and the phone changed together, a sign of a new owner
  INSERT INTO private.profile_cases AS c (professional_id, kind, details, created_by)
  VALUES (OLD.id, 'new_details', jsonb_strip_nulls(jsonb_build_object(
    'name',  CASE WHEN new_name THEN concat_ws(' ', NEW.first_name, NEW.last_name) END,
    'first', CASE WHEN new_name THEN NEW.first_name END, 'last', CASE WHEN new_name THEN NEW.last_name END,
    'phone', CASE WHEN taken IS NOT NULL THEN NEW.phone END, 'other', taken,
    'phone_too', CASE WHEN new_name AND NEW.phone IS DISTINCT FROM OLD.phone THEN true END)), auth.uid())
  ON CONFLICT (professional_id, kind) WHERE closed_at IS NULL
  DO UPDATE SET details = c.details || EXCLUDED.details;
  IF new_name          THEN NEW.first_name := OLD.first_name; NEW.last_name := OLD.last_name; END IF;
  IF taken IS NOT NULL THEN NEW.phone := OLD.phone; END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.hold_new_details() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_b_hold_details ON public.professionals;  -- "b": after the name is tidied (050), before the address of the profile
CREATE TRIGGER trg_b_hold_details BEFORE UPDATE ON public.professionals
  FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated')) EXECUTE FUNCTION private.hold_new_details();

CREATE OR REPLACE FUNCTION public.staff_decide_details(p_case_id uuid, p_yes boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  c   private.profile_cases%ROWTYPE;
  pro public.professionals%ROWTYPE;
BEGIN
  SELECT * INTO c FROM private.profile_cases WHERE id = p_case_id AND kind = 'new_details' FOR UPDATE;
  SELECT * INTO pro FROM public.professionals WHERE id = c.professional_id AND deleted_at IS NULL FOR UPDATE;
  IF pro.id IS NULL OR pro.category_id NOT IN (SELECT private.staff_categories('pros.status')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF pro.user_id = auth.uid() AND NOT public.is_admin() THEN RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501'; END IF;
  IF c.closed_at IS NOT NULL THEN RAISE EXCEPTION 'case_changed'; END IF;

  UPDATE private.profile_cases SET closed_at = now(), closed_by = auth.uid(), decision = CASE WHEN p_yes THEN 'yes' ELSE 'no' END WHERE id = c.id;
  IF p_yes THEN
    UPDATE public.professionals SET first_name = coalesce(c.details ->> 'first', first_name), last_name = coalesce(c.details ->> 'last', last_name),
      phone = coalesce(c.details ->> 'phone', phone) WHERE id = pro.id;
  END IF;
  -- The history keeps the names, never the phone
  PERFORM private.write_audit('professional.details', 'professional', pro.id, concat_ws(' ', pro.first_name, pro.last_name),
    NULL, jsonb_strip_nulls(jsonb_build_object('new_name', c.details ->> 'name', 'accepted', p_yes)));
  PERFORM public.tell(pro.user_id, 'details_decided', '/dashboard?tab=profile', NULL,
    CASE WHEN p_yes THEN 'Τα νέα στοιχεία σου φαίνονται στο προφίλ' ELSE 'Τα στοιχεία σου μένουν όπως ήταν' END,
    CASE WHEN p_yes THEN 'Τα κοιτάξαμε και τα αλλάξαμε.' ELSE 'Κοιτάξαμε την αλλαγή που ζήτησες και δεν την κάναμε. Αν άλλαξε το όνομά σου, γράψε μας από την Επικοινωνία.' END,
    CASE WHEN p_yes THEN 'Your new details are on your profile' ELSE 'Your details stay as they were' END,
    CASE WHEN p_yes THEN 'We looked at them and made the change.' ELSE 'We looked at the change you asked for and did not make it. If your name has changed, write to us from the Contact page.' END);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_decide_details(uuid, boolean) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_decide_details(uuid, boolean) TO authenticated;

-- ── 4. Nothing is kept for longer than a year ─────────────────
CREATE OR REPLACE FUNCTION private.forget_old_cases()
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM private.left_profiles WHERE left_at < now() - interval '12 months';
  DELETE FROM private.profile_cases WHERE closed_at < now() - interval '12 months';
$$;
REVOKE EXECUTE ON FUNCTION private.forget_old_cases() FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('forget-old-cases', '40 3 * * *', 'SELECT private.forget_old_cases()');
  END IF;
END $$;
