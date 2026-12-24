-- =============================================================
-- 155_stopped_with_a_reason.sql
-- =============================================================
-- Trustia advertises people, vets nobody and is not the middleman. So a
-- profile is stopped only for a reason from a fixed list, never because
-- one person disagrees with another. Many complaints are a reason (Stathi,
-- 24 December 2026), and a person decides when they are many. The professional reads the reason,
-- and may object once; a person reads the objection.
--
--   1. private.profile_cases   what waits for a person, or was decided
--   2. staff_set_professional_status()  needs a reason to stop a profile
--   3. object_to_stop(), staff_answer_objection()
--   4. a separate right, pros.hide: hide a DANGEROUS profile until
--      somebody with more rights looks. Given to nobody here.
--
-- Needs 028, 043 and 131. Run it right before the new site: until the
-- merge the old "Ban" button answers "not saved", because it sends no
-- reason. Everything else on the live site keeps working.
-- Safe to run again. Deletes nothing, except cases closed for a year.
-- =============================================================

-- ── 1. The cases ──────────────────────────────────────────────
-- kind: stop         staff stopped the profile; open while it is stopped
--       returning    registered again after a stopped or badly reviewed profile (156).
--                    With details.waits it is hidden until a yes, else a warning
--       new_details  a new name that waits for a yes (156)
--       many_disagreements  a person looks; with details.paused no new requests
--                    meanwhile, and the profile stays visible (158)
-- Nobody reads the table directly. details is for staff only.
CREATE TABLE IF NOT EXISTS private.profile_cases (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('stop', 'returning', 'new_details', 'many_disagreements')),
  reason          text,
  note            text,          -- to the professional, beside the reason
  details         jsonb NOT NULL DEFAULT '{}',
  quick           boolean NOT NULL DEFAULT false,  -- hidden with pros.hide, nobody has decided yet
  objection       text,
  objected_at     timestamptz,
  answer          text,          -- our answer to the objection
  answered_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  closed_at       timestamptz,
  closed_by       uuid,
  decision        text CHECK (decision IN ('yes', 'no'))  -- yes: the professional got what they waited for
);
ALTER TABLE private.profile_cases ENABLE ROW LEVEL SECURITY;  -- no rule: only the functions here
REVOKE ALL ON private.profile_cases FROM PUBLIC, anon, authenticated;
CREATE UNIQUE INDEX IF NOT EXISTS profile_cases_one_open ON private.profile_cases (professional_id, kind) WHERE closed_at IS NULL;

-- Whoever is stopped already gets the way to object too. No reason was
-- noted then, so it says "something else", and no message is sent now
INSERT INTO private.profile_cases (professional_id, kind, reason)
SELECT p.id, 'stop', 'terms' FROM public.professionals p
WHERE p.status::text IN ('banned', 'inactive') AND p.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM private.profile_cases c WHERE c.professional_id = p.id AND c.closed_at IS NULL AND c.kind <> 'new_details');

-- The same list as in lib/stop-reasons.ts
CREATE OR REPLACE FUNCTION private.stop_reason(p_reason text, p_en boolean)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN p_en THEN r.en ELSE r.el END FROM (VALUES
    ('danger',       'υπάρχει αναφορά για κίνδυνο',                    'there is a report of danger'),
    ('identity',     'δείχνει στοιχεία άλλου ανθρώπου',                'it shows the details of another person'),
    ('false_info',   'γράφει κάτι που δεν ισχύει',                     'it says something that is not true'),
    ('fraud',        'αναφορές για εξαπάτηση',                         'reports of fraud'),
    ('abuse',        'απειλές ή προσβολές',                            'threats or insults'),
    ('complaints',   'πολλά παράπονα από χρήστες',                     'many complaints from users'),
    ('fake_reviews', 'ψεύτικες κριτικές',                              'fake reviews'),
    ('terms',        'κάτι άλλο που δεν επιτρέπουν οι όροι χρήσης',    'something else the terms of use do not allow')
  ) r(id, el, en) WHERE r.id = p_reason;
$$;
REVOKE EXECUTE ON FUNCTION private.stop_reason(text, boolean) FROM PUBLIC, anon, authenticated;

-- Ends what waits about a profile
CREATE OR REPLACE FUNCTION private.close_cases(p_professional_id uuid, p_kinds text[], p_decision text)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  UPDATE private.profile_cases SET closed_at = now(), closed_by = auth.uid(), decision = p_decision, quick = false
  WHERE professional_id = p_professional_id AND kind = ANY (p_kinds) AND closed_at IS NULL;
$$;
REVOKE EXECUTE ON FUNCTION private.close_cases(uuid, text[], text) FROM PUBLIC, anon, authenticated;

-- Opens a stop, writes the history and tells the professional
CREATE OR REPLACE FUNCTION private.open_stop(pro public.professionals, p_reason text, p_note text, p_details jsonb, p_quick boolean)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  PERFORM private.close_cases(pro.id, ARRAY['stop', 'returning', 'many_disagreements'], 'no');
  INSERT INTO private.profile_cases (professional_id, kind, reason, note, details, quick, created_by)
  VALUES (pro.id, 'stop', p_reason, p_note, p_details, p_quick, auth.uid());
  PERFORM private.write_audit('professional.stop', 'professional', pro.id, concat_ws(' ', pro.first_name, pro.last_name),
    NULL, jsonb_build_object('stop_reason', p_reason, 'note', p_note));
  PERFORM public.tell(pro.user_id, 'profile_stopped', '/dashboard', NULL,
    'Το προφίλ σου δεν φαίνεται στο Trustia',
    'Το κρύψαμε. Η αιτία: ' || private.stop_reason(p_reason, false) || '.' || coalesce(' ' || p_note, '')
      || ' Αν πιστεύεις ότι έγινε λάθος, πες μας τη δική σου πλευρά από τον πίνακά σου.',
    'Your profile is not visible on Trustia',
    'We have hidden it. The reason: ' || private.stop_reason(p_reason, true) || '.' || coalesce(' ' || p_note, '')
      || ' If you think this is a mistake, tell us your side from your dashboard.');
END;
$$;
REVOKE EXECUTE ON FUNCTION private.open_stop(public.professionals, text, text, jsonb, boolean) FROM PUBLIC, anon, authenticated;

-- ── 2. Stop a profile, or let it be seen ──────────────────────
-- As in 131, plus the reason and the message. Letting a profile be seen
-- also ends whatever waited about it. p_was_member: the profile says that
-- this person was a member before (column of 156).
ALTER TABLE public.professionals ADD COLUMN IF NOT EXISTS returned_member boolean NOT NULL DEFAULT false;
GRANT SELECT (returned_member) ON public.professionals TO anon, authenticated;

DROP FUNCTION IF EXISTS public.staff_set_professional_status(uuid, text, boolean);
CREATE OR REPLACE FUNCTION public.staff_set_professional_status(p_professional_id uuid, p_status text, p_cancel_jobs boolean DEFAULT false,
  p_reason text DEFAULT NULL, p_note text DEFAULT NULL, p_was_member boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro  public.professionals%ROWTYPE;
  said text := nullif(btrim(p_note), '');
  n    integer;
  paused boolean;
BEGIN
  SELECT * INTO pro FROM public.professionals WHERE id = p_professional_id AND deleted_at IS NULL FOR UPDATE;
  IF pro.id IS NULL OR pro.category_id NOT IN (SELECT private.staff_categories('pros.status')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  -- Nobody judges themselves. A Global admin may, or a one-person business could not manage its own profile.
  IF pro.user_id = auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('active', 'inactive', 'banned') THEN
    RAISE EXCEPTION 'unknown_status' USING ERRCODE = '22023';
  END IF;

  IF p_status = 'active' THEN
    -- A visible profile with many disagreements (158): it stays as it is. Only
    -- if its requests were paused does the professional hear that they are open
    IF pro.status::text = 'active' THEN
      paused := EXISTS (SELECT 1 FROM private.profile_cases WHERE professional_id = pro.id AND kind = 'many_disagreements' AND closed_at IS NULL AND details ? 'paused');
      -- "Seen": a warning about an earlier profile (156) closes too
      PERFORM private.close_cases(pro.id, ARRAY['many_disagreements', 'returning'], 'yes');
      IF p_was_member THEN UPDATE public.professionals SET returned_member = true WHERE id = pro.id; END IF;
      IF paused THEN
        PERFORM public.tell(pro.user_id, 'requests_open', '/dashboard', NULL,
          'Δέχεσαι ξανά αιτήματα', 'Το κοιτάξαμε. Οι πελάτες μπορούν πάλι να σου στέλνουν αιτήματα από το Trustia.',
          'You can get requests again', 'We looked at it. Customers can send you requests through Trustia again.');
      END IF;
      RETURN;
    END IF;
    PERFORM private.close_cases(pro.id, ARRAY['stop', 'returning', 'many_disagreements'], 'yes');
    UPDATE public.professionals SET status = 'active', returned_member = returned_member OR coalesce(p_was_member, false) WHERE id = pro.id;
    PERFORM public.tell(pro.user_id, 'profile_visible', '/dashboard', NULL,
      'Το προφίλ σου φαίνεται στο Trustia', 'Όλα εντάξει. Οι πελάτες σε βρίσκουν στην αναζήτηση.',
      'Your profile is visible on Trustia', 'All good. Customers find you in the search.');
    RETURN;
  END IF;

  IF private.stop_reason(p_reason, false) IS NULL THEN RAISE EXCEPTION 'reason_needed'; END IF;
  -- "Something else" says nothing without words
  IF p_reason = 'terms' AND said IS NULL THEN RAISE EXCEPTION 'note_needed'; END IF;
  IF length(said) > 500 THEN RAISE EXCEPTION 'too_long'; END IF;

  UPDATE public.professionals SET status = p_status WHERE id = pro.id;
  PERFORM private.open_stop(pro, p_reason, said, '{}', false);
  IF p_status <> 'banned' THEN RETURN; END IF;

  -- The customer reads "not available" and sees others nearby, never the
  -- word "banned": why somebody left is not for them to hear from us
  UPDATE public.bookings SET status = 'declined' WHERE professional_id = pro.id AND status = 'pending' AND deleted_at IS NULL;
  IF p_cancel_jobs THEN
    UPDATE public.bookings SET status = 'cancelled', cancelled_by = 'admin', cancelled_at = now()
    WHERE professional_id = pro.id AND status = 'confirmed' AND deleted_at IS NULL
      AND now() < public.booking_starts(booking_date, start_time);
    GET DIAGNOSTICS n = ROW_COUNT;
    -- The customers' message (131) says who and when. Here it says also what
    -- happened: that there were complaints only if that was the reason, no
    -- details and no judgment. A kind of its own, so that the email uses these words
    UPDATE public.notifications m SET kind = 'cancelled_by_trustia', body = CASE WHEN c.language = 'en'
      THEN CASE WHEN p_reason = 'complaints' THEN 'We closed the account of this professional after complaints from users.' ELSE 'The professional is no longer on Trustia.' END
        || ' Your appointment on ' || to_char(b.booking_date, 'DD/MM/YYYY') || ' was cancelled. See others near you.'
      ELSE CASE WHEN p_reason = 'complaints' THEN 'Κλείσαμε τον λογαριασμό αυτού του επαγγελματία ύστερα από παράπονα χρηστών.' ELSE 'Ο επαγγελματίας δεν είναι πια στο Trustia.' END
        || ' Το ραντεβού σου στις ' || to_char(b.booking_date, 'DD/MM/YYYY') || ' ακυρώθηκε. Δες άλλους κοντά σου.' END
    FROM public.bookings b JOIN public.customers c ON c.id = b.customer_id
    WHERE m.booking_id = b.id AND m.kind = 'cancelled_by_professional' AND m.created_at >= now()
      AND b.professional_id = pro.id AND b.cancelled_by = 'admin';
    -- One message, however many the jobs were. They must not turn up
    IF n > 0 THEN
      PERFORM public.tell(pro.user_id, 'jobs_cancelled', '/dashboard?tab=bookings', NULL,
        'Τα ραντεβού σου ακυρώθηκαν', 'Το προφίλ σου σταμάτησε και ειδοποιήσαμε τους πελάτες. Ακυρώθηκαν: ' || n || '. Αν πιστεύεις ότι έγινε λάθος, γράψε μας.',
        'Your appointments were cancelled', 'Your profile was stopped and we told the customers. Cancelled: ' || n || '. If you think this is a mistake, write to us.');
    END IF;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_set_professional_status(uuid, text, boolean, text, text, boolean) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_set_professional_status(uuid, text, boolean, text, text, boolean) TO authenticated;

-- ── 3. The other side ─────────────────────────────────────────
-- What the professional sees about their own profile. Never who decided,
-- never what staff wrote for each other. (new_name comes with 156)
CREATE OR REPLACE FUNCTION public.my_profile_cases()
RETURNS TABLE (kind text, reason text, note text, objection text, answer text, new_name text, since timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.kind, c.reason, c.note, c.objection, c.answer, c.details ->> 'name', c.created_at
  FROM private.profile_cases c JOIN public.professionals p ON p.id = c.professional_id
  WHERE p.user_id = auth.uid() AND p.deleted_at IS NULL AND c.closed_at IS NULL
    AND (c.kind = 'new_details' OR (c.kind = 'many_disagreements' AND c.details ? 'paused') OR (p.status::text <> 'active' AND (c.kind = 'stop' OR (c.kind = 'returning' AND c.details ? 'waits'))))
  ORDER BY c.created_at;
$$;
REVOKE EXECUTE ON FUNCTION public.my_profile_cases() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_profile_cases() TO authenticated;

-- Once per stop. Then it closes: we do not write back and forth.
CREATE OR REPLACE FUNCTION public.object_to_stop(p_text text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  said text := btrim(p_text);
BEGIN
  IF coalesce(said, '') = '' THEN RAISE EXCEPTION 'empty'; END IF;
  IF length(said) > 2000 THEN RAISE EXCEPTION 'too_long'; END IF;
  UPDATE private.profile_cases c SET objection = said, objected_at = now()
  FROM public.professionals p
  WHERE p.id = c.professional_id AND p.user_id = auth.uid() AND p.deleted_at IS NULL
    AND (c.kind = 'stop' OR (c.kind = 'many_disagreements' AND c.details ? 'paused')) AND c.closed_at IS NULL AND c.objection IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'already_said'; END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.object_to_stop(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.object_to_stop(text) TO authenticated;

-- "It stays hidden, and here is why." The other answer is to let the
-- profile be seen again, with staff_set_professional_status().
CREATE OR REPLACE FUNCTION public.staff_answer_objection(p_case_id uuid, p_answer text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  said text := btrim(p_answer);
  pro  public.professionals%ROWTYPE;
BEGIN
  SELECT p.* INTO pro FROM private.profile_cases c JOIN public.professionals p ON p.id = c.professional_id WHERE c.id = p_case_id;
  IF pro.id IS NULL OR pro.category_id NOT IN (SELECT private.staff_categories('pros.status')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF pro.user_id = auth.uid() AND NOT public.is_admin() THEN RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501'; END IF;
  IF coalesce(said, '') = '' THEN RAISE EXCEPTION 'note_needed'; END IF;
  IF length(said) > 500 THEN RAISE EXCEPTION 'too_long'; END IF;
  UPDATE private.profile_cases SET answer = said, answered_at = now(), quick = false
  WHERE id = p_case_id AND kind = 'stop' AND closed_at IS NULL AND objection IS NOT NULL AND answered_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'case_changed'; END IF;
  PERFORM private.write_audit('professional.objection', 'professional', pro.id, concat_ws(' ', pro.first_name, pro.last_name),
    NULL, jsonb_build_object('note', said));
  PERFORM public.tell(pro.user_id, 'objection_answered', '/dashboard', NULL,
    'Διαβάσαμε όσα μας έγραψες', 'Το προφίλ σου μένει κρυμμένο. ' || said,
    'We read what you wrote', 'Your profile stays hidden. ' || said);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_answer_objection(uuid, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_answer_objection(uuid, text) TO authenticated;

-- What waits for a person, the most urgent first. A stop waits only
-- if it was a quick one, or if there is an objection without an answer.
CREATE OR REPLACE FUNCTION public.staff_profile_cases()
RETURNS TABLE (id uuid, professional_id uuid, name text, slug text, category_id text, city text, kind text, reason text, note text,
               details jsonb, quick boolean, objection text, created_at timestamptz, own boolean, other_name text, other_slug text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.id, p.id, concat_ws(' ', p.first_name, p.last_name), p.slug::text, p.category_id::text, p.city::text, c.kind, c.reason, c.note,
         c.details - 'other', c.quick, c.objection, coalesce(c.objected_at, c.created_at), p.user_id = auth.uid(),
         nullif(concat_ws(' ', o.first_name, o.last_name), ''), o.slug::text
  FROM private.profile_cases c
  JOIN public.professionals p ON p.id = c.professional_id AND p.deleted_at IS NULL
  LEFT JOIN public.professionals o ON o.id = (c.details ->> 'other')::uuid AND o.deleted_at IS NULL
  WHERE c.closed_at IS NULL AND p.category_id IN (SELECT private.staff_categories('pros.status'))
    AND (c.kind <> 'stop' OR ((c.quick OR (c.objection IS NOT NULL AND c.answered_at IS NULL)) AND p.status::text <> 'active'))
  ORDER BY c.quick DESC, c.kind = 'many_disagreements' DESC, (c.kind = 'returning' AND NOT c.details ? 'waits'), coalesce(c.objected_at, c.created_at)
  LIMIT 100;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_profile_cases() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_profile_cases() TO authenticated;

-- ── 4. Hide a dangerous profile ───────────────────────────────
-- One right for one trusted person, for the day the owner cannot look.
-- It hides, for danger only, and nothing else: no list of professionals,
-- no emails or phones, no ban. Every Global admin hears of it at once.
INSERT INTO private.permissions (id, scoped) VALUES ('pros.hide', false) ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION private.require_hide()
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.staff_can('pros.hide') THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.require_hide() FROM PUBLIC, anon, authenticated;

-- By name, phone, or the address of the profile. mine: I hid it, and nobody has decided since
CREATE OR REPLACE FUNCTION public.staff_find_profile(p_text text)
RETURNS TABLE (id uuid, name text, slug text, category_id text, city text, status text, mine boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  asked  text := regexp_replace(btrim(coalesce(p_text, '')), '^.*/professional/([^/?#]+).*$', '\1');
  digits text := right(regexp_replace(asked, '\D', '', 'g'), 10);
BEGIN
  PERFORM private.require_hide();
  IF length(asked) < 3 THEN RETURN; END IF;
  RETURN QUERY
  SELECT p.id, concat_ws(' ', p.first_name, p.last_name), p.slug::text, p.category_id::text, p.city::text, p.status::text,
         EXISTS (SELECT 1 FROM private.profile_cases c WHERE c.professional_id = p.id AND c.quick AND c.closed_at IS NULL AND c.created_by = auth.uid())
  FROM public.professionals p
  WHERE p.deleted_at IS NULL AND (p.slug = asked
    OR strpos(lower(concat_ws(' ', p.first_name, p.last_name)), lower(asked)) > 0
    OR (length(digits) = 10 AND right(regexp_replace(p.phone, '\D', '', 'g'), 10) = digits))
  ORDER BY p.slug = asked DESC NULLS LAST, p.last_name, p.first_name
  LIMIT 10;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_find_profile(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_find_profile(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_hide_profile(p_professional_id uuid, p_why text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro public.professionals%ROWTYPE;
  why text := btrim(p_why);
BEGIN
  PERFORM private.require_hide();
  IF coalesce(why, '') = '' THEN RAISE EXCEPTION 'note_needed'; END IF;
  IF length(why) > 500 THEN RAISE EXCEPTION 'too_long'; END IF;
  SELECT * INTO pro FROM public.professionals WHERE id = p_professional_id AND deleted_at IS NULL FOR UPDATE;
  IF pro.id IS NULL OR pro.status::text <> 'active' THEN RAISE EXCEPTION 'case_changed'; END IF;
  IF pro.user_id = auth.uid() AND NOT public.is_admin() THEN RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501'; END IF;
  -- A stolen account must not empty the site
  IF NOT public.is_admin() THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('hide_profile:' || auth.uid(), 0));
    IF (SELECT count(*) FROM private.profile_cases WHERE created_by = auth.uid() AND details ? 'why' AND created_at > now() - interval '1 day') >= 5 THEN
      RAISE EXCEPTION 'too_many';
    END IF;
  END IF;
  UPDATE public.professionals SET status = 'inactive' WHERE id = pro.id;
  PERFORM private.open_stop(pro, 'danger', NULL, jsonb_build_object('why', why), true);
  PERFORM public.tell(ur.user_id, 'profile_hidden', '/admin?tab=professionals', NULL,
    'Ένα προφίλ κρύφτηκε για κίνδυνο', concat_ws(' ', pro.first_name, pro.last_name) || ': ' || why || ' Δες το και αποφάσισε.',
    'A profile was hidden for danger', concat_ws(' ', pro.first_name, pro.last_name) || ': ' || why || ' Look at it and decide.')
  FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
  WHERE r.is_system AND ur.user_id IS DISTINCT FROM auth.uid();
END;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_hide_profile(uuid, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_hide_profile(uuid, text) TO authenticated;

-- Pressed on the wrong person: only one's own, and only until somebody decides
CREATE OR REPLACE FUNCTION public.staff_undo_hide(p_professional_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro public.professionals%ROWTYPE;
BEGIN
  PERFORM private.require_hide();
  SELECT * INTO pro FROM public.professionals WHERE id = p_professional_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM private.profile_cases WHERE professional_id = pro.id AND kind = 'stop' AND quick AND closed_at IS NULL AND created_by = auth.uid()) THEN
    RAISE EXCEPTION 'case_changed';
  END IF;
  PERFORM private.close_cases(pro.id, ARRAY['stop'], 'yes');
  UPDATE public.professionals SET status = 'active' WHERE id = pro.id;
  PERFORM public.tell(pro.user_id, 'profile_visible', '/dashboard', NULL,
    'Το προφίλ σου φαίνεται ξανά στο Trustia', 'Κρύφτηκε από λάθος μας. Συγγνώμη για την αναστάτωση.',
    'Your profile is visible on Trustia again', 'It was hidden by mistake, our mistake. Sorry for the trouble.');
END;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_undo_hide(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_undo_hide(uuid) TO authenticated;
