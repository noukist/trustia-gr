-- =============================================================
-- 158_many_disagreements.sql
-- =============================================================
-- One professional, many customers, few days, and each time the two say
-- the opposite about whether the job was done. Three steps:
--   1. three customers in 90 days: staff gets a report (131)
--   2. five customers in 7 days: staff hears at once, first in the list (here)
--   3. a person decides: leave it, stop NEW requests for now, or a ban (155)
--
-- Nothing stops by itself, because a few made-up customers could then stop
-- an honest professional. An automatic stop exists as a setting, off.
-- A stop never hides the profile and never touches what is booked. It says
-- nothing about who is right. Only bookings through the site count.
-- The numbers are settings of the admin. 0 customers: never.
--
-- Needs 131, 155, 157. Safe to run again. Deletes nothing.
-- =============================================================

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('disagreements_to_pause',  '5',     'Διαφωνίες με διαφορετικούς πελάτες που ειδοποιούν αμέσως την ομάδα (0: ποτέ)'),
  ('disagreements_days',      '7',     'Σε πόσες μέρες μετράνε οι διαφωνίες'),
  ('disagreements_auto_stop', 'false', 'Να σταματούν τα νέα αιτήματα χωρίς να το αποφασίσει άνθρωπος')
ON CONFLICT (key) DO NOTHING;

-- Stops new requests and tells the professional why (the reason is due at once)
CREATE OR REPLACE FUNCTION private.pause_requests_of(p_case_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  c   private.profile_cases%ROWTYPE;
  pro public.professionals%ROWTYPE;
  n   text;
  d   text;
BEGIN
  SELECT * INTO c   FROM private.profile_cases WHERE id = p_case_id;
  SELECT * INTO pro FROM public.professionals  WHERE id = c.professional_id;
  n := c.details ->> 'customers'; d := c.details ->> 'days';
  UPDATE private.profile_cases SET details = details || jsonb_build_object('paused', true, 'could_book', pro.booking_enabled) WHERE id = c.id;
  -- The profile and the search show it as "no bookings here right now"
  UPDATE public.professionals SET booking_enabled = false WHERE id = pro.id;
  PERFORM public.tell(pro.user_id, 'requests_paused', '/dashboard', NULL,
    'Τα νέα αιτήματα σταμάτησαν για λίγο',
    'Ο λόγος: ' || n || ' πελάτες σε ' || d || ' μέρες είπαν το αντίθετο από εσένα για το αν έγινε η δουλειά. Δεν κρίνουμε ποιος έχει δίκιο. Το προφίλ σου φαίνεται και τα κλεισμένα ραντεβού ισχύουν. Πες μας τη δική σου πλευρά από τον πίνακά σου.',
    'New requests are paused for now',
    'The reason: ' || n || ' customers in ' || d || ' days said the opposite of you about whether the job was done. We do not judge who is right. Your profile is visible and your booked appointments stand. Tell us your side from your dashboard.');
END;
$$;
REVOKE EXECUTE ON FUNCTION private.pause_requests_of(uuid) FROM PUBLIC, anon, authenticated;

-- The one press of staff
CREATE OR REPLACE FUNCTION public.staff_pause_requests(p_case_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro public.professionals%ROWTYPE;
BEGIN
  SELECT p.* INTO pro FROM private.profile_cases c JOIN public.professionals p ON p.id = c.professional_id WHERE c.id = p_case_id FOR UPDATE OF p;
  IF pro.id IS NULL OR pro.category_id NOT IN (SELECT private.staff_categories('pros.status')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF pro.user_id = auth.uid() AND NOT public.is_admin() THEN RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM private.profile_cases WHERE id = p_case_id AND kind = 'many_disagreements' AND closed_at IS NULL AND NOT details ? 'paused') THEN
    RAISE EXCEPTION 'case_changed';
  END IF;
  PERFORM private.pause_requests_of(p_case_id);
  PERFORM private.write_audit('professional.pause', 'professional', pro.id, concat_ws(' ', pro.first_name, pro.last_name), NULL, '{}'::jsonb);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_pause_requests(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_pause_requests(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION private.notice_disagreements()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  enough integer := coalesce((SELECT (value #>> '{}')::int FROM public.platform_settings WHERE key = 'disagreements_to_pause'), 5);
  days   integer := coalesce((SELECT (value #>> '{}')::int FROM public.platform_settings WHERE key = 'disagreements_days'), 7);
  pro    public.professionals%ROWTYPE;
  n      integer;
  fresh  integer;
  case_id uuid;
BEGIN
  -- Two answers at the same moment must not both count four
  SELECT * INTO pro FROM public.professionals WHERE id = NEW.professional_id FOR UPDATE;
  IF enough < 1 OR pro.status::text <> 'active' OR pro.deleted_at IS NOT NULL THEN RETURN NULL; END IF;

  IF NOT EXISTS (SELECT 1 FROM private.profile_cases WHERE professional_id = pro.id AND kind = 'many_disagreements' AND closed_at IS NULL) THEN
    SELECT count(DISTINCT b.customer_id), count(DISTINCT b.customer_id) FILTER (WHERE c.created_at > now() - interval '30 days') INTO n, fresh
    FROM public.bookings b JOIN public.customers c ON c.id = b.customer_id
    WHERE b.professional_id = pro.id AND b.customer_happened <> b.professional_happened
      AND greatest(b.customer_happened_at, b.professional_happened_at) > greatest(
        now() - make_interval(days => days),
        -- What a person has already looked at does not count again
        (SELECT max(o.closed_at) FROM private.profile_cases o WHERE o.professional_id = pro.id AND o.kind = 'many_disagreements'));
    IF n < enough THEN RETURN NULL; END IF;

    -- Many accounts opened just now may be one person with a grudge: staff sees how many
    INSERT INTO private.profile_cases (professional_id, kind, details)
    VALUES (pro.id, 'many_disagreements', jsonb_build_object('customers', n, 'days', days, 'new_accounts', fresh)) RETURNING id INTO case_id;
    IF (SELECT value #>> '{}' FROM public.platform_settings WHERE key = 'disagreements_auto_stop') = 'true' THEN
      PERFORM private.pause_requests_of(case_id);
    END IF;

    PERFORM public.tell(ur.user_id, 'look_needed', '/admin?tab=professionals', NULL,
      'Πολλές διαφωνίες με έναν επαγγελματία', concat_ws(' ', pro.first_name, pro.last_name) || ': διαφωνίες με ' || n || ' πελάτες σε ' || days || ' μέρες. Δες το και αποφάσισε.',
      'Many disagreements with one professional', concat_ws(' ', pro.first_name, pro.last_name) || ': disagreements with ' || n || ' customers in ' || days || ' days. Look at it and decide.')
    FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE r.is_system;
  END IF;

  -- One matter, one place: the report of step 1 is now this case. A report
  -- about a CUSTOMER who disagrees with many professionals stays
  UPDATE public.reports r SET status = 'resolved'
  FROM public.bookings b
  WHERE r.target_type = 'booking' AND r.target_id = b.id AND b.professional_id = pro.id
    AND r.reason = 'did_it_happen' AND r.status = 'pending' AND r.details LIKE 'Ο επαγγελματίας%';
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.notice_disagreements() FROM PUBLIC, anon, authenticated;
-- "u": after trg_tell_disagreement of 131, which writes the report
DROP TRIGGER IF EXISTS trg_u_notice_disagreements ON public.bookings;
CREATE TRIGGER trg_u_notice_disagreements AFTER UPDATE ON public.bookings
  FOR EACH ROW WHEN (NEW.customer_happened <> NEW.professional_happened
                     AND (OLD.customer_happened <> OLD.professional_happened) IS NOT TRUE)
  EXECUTE FUNCTION private.notice_disagreements();

-- However a paused case ends, the setting of the professional comes back as it
-- was. After a ban nobody sees it, and lifting the ban needs no second step
CREATE OR REPLACE FUNCTION private.open_requests()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.professionals SET booking_enabled = true WHERE id = NEW.professional_id AND NEW.details @> '{"could_book": true}';
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.open_requests() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_open_requests ON private.profile_cases;
CREATE TRIGGER trg_open_requests AFTER UPDATE OF closed_at ON private.profile_cases
  FOR EACH ROW WHEN (NEW.kind = 'many_disagreements' AND OLD.closed_at IS NULL AND NEW.closed_at IS NOT NULL)
  EXECUTE FUNCTION private.open_requests();
