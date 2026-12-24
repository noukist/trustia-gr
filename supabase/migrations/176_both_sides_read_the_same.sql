-- =============================================================
-- 176: both sides of a booking read the same thing
-- =============================================================
-- Found by going through whole stories as customer and professional.
--
--   1. set_arrival()       for trades that say "arrival 17:00 to 19:00", a
--                          proposal for a request without an hour said
--                          "17:00", and only after the yes "17:00 to 19:00".
--                          The two hours are now known from the request on
--   2. my_hidden_professionals()  a customer whose professional was stopped
--                          still has the appointment, but read
--                          "Professional" instead of the name
--   3. private.open_stop() the note of the staff and the next sentence ran
--                          together when the note had no full stop
--
-- Needs 132 and 155. Run it again if one of them is run again. The site
-- of before works with it. Deletes nothing. Safe to run again.
-- To go back: run 132 again, 155 again, and DROP FUNCTION
-- public.my_hidden_professionals().
-- =============================================================

-- ── 1. The hours of the arrival, from the request on ──────────
CREATE OR REPLACE FUNCTION public.set_arrival()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- The rule on the day of the request stays, also if the professional changes it later
  IF TG_OP = 'INSERT' OR (OLD.start_time IS NULL AND OLD.arrival_minutes IS NULL) THEN
    NEW.arrival_minutes := arrival_minutes(NEW.professional_id, to_jsonb(NEW) ->> 'category_id');
  ELSE
    NEW.arrival_minutes := OLD.arrival_minutes;
  END IF;

  -- "It did not happen" has to wait until the two hours are over
  IF TG_OP = 'UPDATE' AND NEW.arrival_minutes IS NOT NULL AND NEW.start_time IS NOT NULL
     AND ((NEW.customer_happened IS FALSE     AND OLD.customer_happened IS NULL)
       OR (NEW.professional_happened IS FALSE AND OLD.professional_happened IS NULL))
     AND now() < booking_starts(NEW.booking_date, NEW.start_time) + make_interval(mins => NEW.arrival_minutes) THEN
    RAISE EXCEPTION 'too_early';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_arrival() FROM PUBLIC, anon, authenticated;

-- ── 2. The name in one's own appointment ──────────────────────
-- Only for the signed-in customer, only professionals they have booked,
-- and only the name: the profile itself stays hidden.
CREATE OR REPLACE FUNCTION public.my_hidden_professionals()
RETURNS TABLE (professional_id uuid, first_name text, last_name text, category_id text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT DISTINCT p.id, p.first_name::text, p.last_name::text, p.category_id::text
  FROM public.bookings b
  JOIN public.customers c     ON c.id = b.customer_id AND c.user_id = auth.uid()
  JOIN public.professionals p ON p.id = b.professional_id
  WHERE b.deleted_at IS NULL AND p.deleted_at IS NULL AND p.status::text <> 'active';
$$;
REVOKE EXECUTE ON FUNCTION public.my_hidden_professionals() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_hidden_professionals() TO authenticated;

-- ── 3. A full stop after the note ─────────────────────────────
CREATE OR REPLACE FUNCTION private.open_stop(pro public.professionals, p_reason text, p_note text, p_details jsonb, p_quick boolean)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  said text := coalesce(' ' || p_note || CASE WHEN p_note ~ '[.!;?…]\s*$' THEN '' ELSE '.' END, '');
BEGIN
  PERFORM private.close_cases(pro.id, ARRAY['stop', 'returning', 'many_disagreements'], 'no');
  INSERT INTO private.profile_cases (professional_id, kind, reason, note, details, quick, created_by)
  VALUES (pro.id, 'stop', p_reason, p_note, p_details, p_quick, auth.uid());
  PERFORM private.write_audit('professional.stop', 'professional', pro.id, concat_ws(' ', pro.first_name, pro.last_name),
    NULL, jsonb_build_object('stop_reason', p_reason, 'note', p_note));
  PERFORM public.tell(pro.user_id, 'profile_stopped', '/dashboard', NULL,
    'Το προφίλ σου δεν φαίνεται στο Trustia',
    'Το κρύψαμε. Η αιτία: ' || private.stop_reason(p_reason, false) || '.' || said
      || ' Αν πιστεύεις ότι έγινε λάθος, πες μας τη δική σου πλευρά από τον πίνακά σου.',
    'Your profile is not visible on Trustia',
    'We have hidden it. The reason: ' || private.stop_reason(p_reason, true) || '.' || said
      || ' If you think this is a mistake, tell us your side from your dashboard.');
END;
$$;
REVOKE EXECUTE ON FUNCTION private.open_stop(public.professionals, text, text, jsonb, boolean) FROM PUBLIC, anon, authenticated;
