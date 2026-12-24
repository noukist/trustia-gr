-- =============================================================
-- 158_many_disagreements.sql
-- =============================================================
-- One professional, many customers, few days, and each time the two say
-- the opposite about whether the job was done. Three steps:
--   1. three customers in 90 days: staff gets a report (131)
--   2. five customers in 7 days: no NEW requests until a person looks (here)
--   3. a person decides: requests open again, or a ban (155)
--
-- Step 2 never hides the profile and never touches what is booked. It
-- says nothing about who is right. Only bookings through the site count,
-- so a stranger with ten accounts and no accepted booking changes nothing.
-- The two numbers are settings of the admin. 0 customers: never by itself.
--
-- Needs 131, 155, 157. Safe to run again. Deletes nothing.
-- =============================================================

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('disagreements_to_pause', '5', 'Διαφωνίες με διαφορετικούς πελάτες που σταματούν τα νέα αιτήματα (0: ποτέ)'),
  ('disagreements_days',     '7', 'Σε πόσες μέρες μετράνε οι διαφωνίες')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION private.pause_requests()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  enough integer := coalesce((SELECT (value #>> '{}')::int FROM public.platform_settings WHERE key = 'disagreements_to_pause'), 5);
  days   integer := coalesce((SELECT (value #>> '{}')::int FROM public.platform_settings WHERE key = 'disagreements_days'), 7);
  pro    public.professionals%ROWTYPE;
  n      integer;
BEGIN
  -- Two answers at the same moment must not both count four
  SELECT * INTO pro FROM public.professionals WHERE id = NEW.professional_id FOR UPDATE;
  IF enough < 1 OR pro.status::text <> 'active' OR pro.deleted_at IS NOT NULL THEN RETURN NULL; END IF;

  IF NOT EXISTS (SELECT 1 FROM private.profile_cases WHERE professional_id = pro.id AND kind = 'many_disagreements' AND closed_at IS NULL) THEN
    SELECT count(DISTINCT b.customer_id) INTO n FROM public.bookings b
    WHERE b.professional_id = pro.id AND b.customer_happened <> b.professional_happened
      AND greatest(b.customer_happened_at, b.professional_happened_at) > greatest(
        now() - make_interval(days => days),
        -- What a person has already looked at does not count again
        (SELECT max(c.closed_at) FROM private.profile_cases c WHERE c.professional_id = pro.id AND c.kind = 'many_disagreements'));
    IF n < enough THEN RETURN NULL; END IF;

    INSERT INTO private.profile_cases (professional_id, kind, details)
    VALUES (pro.id, 'many_disagreements', jsonb_build_object('customers', n, 'days', days, 'could_book', pro.booking_enabled));
    -- The profile and the search show it as "no bookings here right now"
    UPDATE public.professionals SET booking_enabled = false WHERE id = pro.id;

    PERFORM public.tell(pro.user_id, 'requests_paused', '/dashboard', NULL,
      'Τα νέα αιτήματα σταμάτησαν για λίγο',
      'Ο λόγος: ' || n || ' πελάτες σε ' || days || ' μέρες είπαν το αντίθετο από εσένα για το αν έγινε η δουλειά. Δεν κρίνουμε ποιος έχει δίκιο, θα το δει όμως άνθρωπος πριν έρθουν νέα αιτήματα. Το προφίλ σου φαίνεται και τα κλεισμένα ραντεβού ισχύουν. Πες μας τη δική σου πλευρά από τον πίνακά σου.',
      'New requests are paused for now',
      'The reason: ' || n || ' customers in ' || days || ' days said the opposite of you about whether the job was done. We do not judge who is right, but a person will look before new requests come. Your profile is visible and your booked appointments stand. Tell us your side from your dashboard.');
    PERFORM public.tell(ur.user_id, 'look_needed', '/admin?tab=professionals', NULL,
      'Κάποιος δεν δέχεται νέα αιτήματα', concat_ws(' ', pro.first_name, pro.last_name) || ': διαφωνίες με ' || n || ' πελάτες σε ' || days || ' μέρες. Δες το και αποφάσισε.',
      'Somebody takes no new requests', concat_ws(' ', pro.first_name, pro.last_name) || ': disagreements with ' || n || ' customers in ' || days || ' days. Look at it and decide.')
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
REVOKE EXECUTE ON FUNCTION private.pause_requests() FROM PUBLIC, anon, authenticated;
-- "u": after trg_tell_disagreement of 131, which writes the report
DROP TRIGGER IF EXISTS trg_u_pause_requests ON public.bookings;
CREATE TRIGGER trg_u_pause_requests AFTER UPDATE ON public.bookings
  FOR EACH ROW WHEN (NEW.customer_happened <> NEW.professional_happened
                     AND (OLD.customer_happened <> OLD.professional_happened) IS NOT TRUE)
  EXECUTE FUNCTION private.pause_requests();

-- However the case ends, the setting of the professional comes back as it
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
