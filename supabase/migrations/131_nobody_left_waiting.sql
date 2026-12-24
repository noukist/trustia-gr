-- =============================================================
-- 131_nobody_left_waiting.sql
-- =============================================================
-- Cases in which one side heard nothing, or something wrong. Found by the
-- test of every booking from start to finish (24 December 2026).
--   1. Staff bans a professional: they first see how many jobs are coming
--      and choose whether to cancel them. Open requests always close, since
--      nobody can accept them (130). Every customer is told.
--      A subscription that ends cancels nothing: the jobs stand.
--   2. An hour that was proposed is held until the answer. Until now
--      somebody else could take it, and the "yes" was refused.
--   3. The two disagree whether the job was done: the other side is told,
--      and both are told when staff has looked at it.
--
-- Needs 031, 041, 105 and 130. Run it BEFORE the new site: the live code
-- keeps working, because the new argument has a default. Safe to run again.
-- =============================================================

-- ── A notification with its own words ─────────────────────────
-- Beside notify_booking(), which knows the words per kind
CREATE OR REPLACE FUNCTION public.tell(p_user uuid, p_kind text, p_link text, p_booking uuid,
  p_title_el text, p_body_el text, p_title_en text, p_body_en text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO notifications (user_id, title, body, link, channel, kind, booking_id)
  SELECT p_user, CASE WHEN l.en THEN p_title_en ELSE p_title_el END, CASE WHEN l.en THEN p_body_en ELSE p_body_el END,
         p_link, 'inbox', p_kind, p_booking
  FROM (SELECT coalesce((SELECT language FROM customers WHERE user_id = p_user), 'el') = 'en' AS en) l
  WHERE p_user IS NOT NULL;  -- a made-up professional has nobody behind it
$$;
REVOKE EXECUTE ON FUNCTION public.tell(uuid, text, text, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;

-- ── 1. A ban ──────────────────────────────────────────────────
-- What the admin sees before deciding
CREATE OR REPLACE FUNCTION public.staff_coming_jobs(p_professional_id uuid)
RETURNS TABLE (jobs integer, requests integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.professionals p WHERE p.id = p_professional_id AND p.deleted_at IS NULL
                 AND p.category_id IN (SELECT private.staff_categories('pros.status'))) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT (count(*) FILTER (WHERE b.status = 'confirmed' AND now() < public.booking_starts(b.booking_date, b.start_time)))::integer,
         (count(*) FILTER (WHERE b.status = 'pending'))::integer
  FROM public.bookings b
  WHERE b.professional_id = p_professional_id AND b.deleted_at IS NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_coming_jobs(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_coming_jobs(uuid) TO authenticated;

-- As in 028, plus p_cancel_jobs. The old one goes, or a call with two
-- arguments would fit both
DROP FUNCTION IF EXISTS public.staff_set_professional_status(uuid, text);
CREATE OR REPLACE FUNCTION public.staff_set_professional_status(p_professional_id uuid, p_status text, p_cancel_jobs boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro public.professionals%ROWTYPE;
  n   integer;
BEGIN
  SELECT * INTO pro FROM public.professionals WHERE id = p_professional_id AND deleted_at IS NULL FOR UPDATE;
  IF pro.id IS NULL OR pro.category_id NOT IN (SELECT private.staff_categories('pros.status')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  -- Nobody judges themselves. A Global admin may, or a one-person business could not manage its own profile.
  IF pro.user_id = auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('active', 'inactive', 'banned') THEN
    RAISE EXCEPTION 'unknown_status' USING ERRCODE = '22023';
  END IF;
  UPDATE public.professionals SET status = p_status WHERE id = pro.id;
  IF p_status <> 'banned' THEN RETURN; END IF;

  -- The customer reads "not available" and sees others nearby, never the
  -- word "banned": why somebody left is not for them to hear from us
  UPDATE public.bookings SET status = 'declined' WHERE professional_id = pro.id AND status = 'pending' AND deleted_at IS NULL;
  IF p_cancel_jobs THEN
    UPDATE public.bookings SET status = 'cancelled', cancelled_by = 'admin', cancelled_at = now()
    WHERE professional_id = pro.id AND status = 'confirmed' AND deleted_at IS NULL
      AND now() < public.booking_starts(booking_date, start_time);
    GET DIAGNOSTICS n = ROW_COUNT;
    -- One message, however many the jobs were. They must not turn up
    IF n > 0 THEN
      PERFORM public.tell(pro.user_id, 'jobs_cancelled', '/dashboard?tab=bookings', NULL,
        'Τα ραντεβού σου ακυρώθηκαν', 'Το προφίλ σου σταμάτησε και ειδοποιήσαμε τους πελάτες. Ακυρώθηκαν: ' || n || '. Αν πιστεύεις ότι έγινε λάθος, γράψε μας.',
        'Your appointments were cancelled', 'Your profile was stopped and we told the customers. Cancelled: ' || n || '. If you think this is a mistake, write to us.');
    END IF;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_set_professional_status(uuid, text, boolean) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_set_professional_status(uuid, text, boolean) TO authenticated;

-- ── 2. A proposed hour is held ────────────────────────────────
-- The one place that says which hours of a day are not free
CREATE OR REPLACE FUNCTION public.held_times(p_professional_id uuid, p_date date, p_except uuid DEFAULT NULL)
RETURNS TABLE (start_time time, end_time time)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.start_time, b.end_time FROM bookings b
  WHERE b.professional_id = p_professional_id AND b.booking_date = p_date AND b.id IS DISTINCT FROM p_except
    AND b.status IN ('pending', 'confirmed') AND b.deleted_at IS NULL
    AND b.start_time IS NOT NULL AND b.end_time IS NOT NULL
  UNION ALL
  -- Proposed, and there is still time to answer. As long as the booking itself
  SELECT b.proposed_start, b.proposed_start + (b.end_time - b.start_time) FROM bookings b
  WHERE b.professional_id = p_professional_id AND b.proposed_date = p_date AND b.id IS DISTINCT FROM p_except
    AND b.status IN ('pending', 'confirmed') AND b.deleted_at IS NULL
    AND b.proposed_start IS NOT NULL AND b.end_time IS NOT NULL AND b.response_deadline > now();
$$;
REVOKE EXECUTE ON FUNCTION public.held_times(uuid, date, uuid) FROM PUBLIC, anon, authenticated;

-- What the calendar of the site shows as taken (022)
CREATE OR REPLACE FUNCTION public.busy_times(p_professional_id uuid, p_date date)
RETURNS TABLE (start_time time, end_time time)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$ SELECT h.start_time, h.end_time FROM held_times(p_professional_id, p_date) h $$;

-- A new request (022)
CREATE OR REPLACE FUNCTION public.refuse_taken_slot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.start_time IS NULL OR NEW.end_time IS NULL THEN
    RETURN NEW;
  END IF;
  -- One request at a time per professional and day
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.professional_id::text || NEW.booking_date::text, 0));
  IF EXISTS (SELECT 1 FROM held_times(NEW.professional_id, NEW.booking_date) h
             WHERE h.start_time < NEW.end_time AND h.end_time > NEW.start_time) THEN
    RAISE EXCEPTION 'slot_taken' USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;

-- Another time (041): only the last check is new
CREATE OR REPLACE FUNCTION public.check_other_time(b bookings, p_side text, p_date date, p_start time)
RETURNS time
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pro   professionals%ROWTYPE;
  today date := (now() AT TIME ZONE 'Europe/Athens')::date;
  ends  time := p_start + (b.end_time - b.start_time);  -- as long as before
BEGIN
  SELECT * INTO pro FROM professionals WHERE id = b.professional_id;
  IF p_date IS NULL OR now() >= booking_starts(p_date, p_start) THEN RAISE EXCEPTION 'past_time'; END IF;
  IF p_date > today + 365 THEN RAISE EXCEPTION 'too_far'; END IF;
  -- A calendar needs an hour, and nothing may run past midnight
  IF (b.booking_mode = 'full' AND p_start IS NULL) OR ends <= p_start THEN RAISE EXCEPTION 'outside_hours'; END IF;

  IF p_side = 'customer' THEN
    IF p_date BETWEEN pro.vacation_start AND pro.vacation_end THEN RAISE EXCEPTION 'outside_hours'; END IF;
    IF b.booking_mode = 'full' AND (
         NOT EXISTS (SELECT 1 FROM availability_slots a
                     WHERE a.professional_id = pro.id AND NOT coalesce(a.is_blocked, false)
                       AND a.day_of_week = extract(dow FROM p_date)
                       AND a.start_time <= p_start AND a.end_time >= coalesce(ends, p_start))
         OR EXISTS (SELECT 1 FROM availability_slots a
                    WHERE a.professional_id = pro.id AND a.is_blocked AND a.blocked_date = p_date)) THEN
      RAISE EXCEPTION 'outside_hours';
    END IF;
  END IF;

  IF ends IS NOT NULL THEN
    -- The same lock as for new requests: one at a time per day
    PERFORM pg_advisory_xact_lock(hashtextextended(pro.id::text || p_date::text, 0));
    IF EXISTS (SELECT 1 FROM held_times(pro.id, p_date, b.id) h WHERE h.start_time < ends AND h.end_time > p_start) THEN
      RAISE EXCEPTION 'slot_taken';
    END IF;
  END IF;
  RETURN ends;
END;
$$;

-- ── 3. The two disagree ───────────────────────────────────────
-- Tells the one who did NOT just press
CREATE OR REPLACE FUNCTION public.tell_disagreement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  by_customer boolean := NEW.customer_happened IS DISTINCT FROM OLD.customer_happened;
  pro   professionals%ROWTYPE;
  yes   boolean;
  other uuid;
BEGIN
  SELECT * INTO pro FROM professionals WHERE id = NEW.professional_id;
  yes   := CASE WHEN by_customer THEN NEW.customer_happened ELSE NEW.professional_happened END;
  other := CASE WHEN by_customer THEN pro.user_id ELSE (SELECT user_id FROM customers WHERE id = NEW.customer_id) END;
  PERFORM tell(other, 'disagreement', '/bookings/' || NEW.id, NEW.id,
    CASE WHEN by_customer THEN 'Ο πελάτης λέει ότι η δουλειά ' ELSE 'Ο επαγγελματίας λέει ότι η δουλειά ' END || CASE WHEN yes THEN 'έγινε' ELSE 'δεν έγινε' END,
    'Εσύ είπες το αντίθετο. Θα το κοιτάξουμε εμείς και θα σου πούμε. Ραντεβού: ' || to_char(NEW.booking_date, 'DD/MM/YYYY') || '.',
    CASE WHEN by_customer THEN 'The customer says the job ' ELSE 'The professional says the job ' END || CASE WHEN yes THEN 'was done' ELSE 'was not done' END,
    'You said the opposite. We will look into it and let you know. Appointment: ' || to_char(NEW.booking_date, 'DD/MM/YYYY') || '.');
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.tell_disagreement() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tell_disagreement ON public.bookings;
CREATE TRIGGER trg_tell_disagreement AFTER UPDATE ON public.bookings
  FOR EACH ROW WHEN (NEW.customer_happened <> NEW.professional_happened
                     AND (OLD.customer_happened <> OLD.professional_happened) IS NOT TRUE)
  EXECUTE FUNCTION public.tell_disagreement();

-- Staff closes the report: both hear how the booking stands
CREATE OR REPLACE FUNCTION public.tell_report_closed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b    bookings%ROWTYPE;
  who  uuid;
  done boolean;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = NEW.target_id;
  -- Once per booking, however often staff changes the report
  IF b.id IS NULL OR NOT booking_step(b.id, 'disagreement_closed') THEN RETURN NULL; END IF;
  done := b.status = 'completed';
  FOR who IN SELECT user_id FROM customers WHERE id = b.customer_id UNION SELECT user_id FROM professionals WHERE id = b.professional_id LOOP
    PERFORM tell(who, 'disagreement_closed', '/bookings/' || b.id, b.id,
      'Κοιτάξαμε το ραντεβού της ' || to_char(b.booking_date, 'DD/MM/YYYY'),
      CASE WHEN done THEN 'Μένει ως δουλειά που έγινε.' ELSE 'Μένει ως δουλειά που δεν έγινε.' END || ' Αν έχεις κάτι να προσθέσεις, γράψε μας.',
      'We looked at the appointment of ' || to_char(b.booking_date, 'DD/MM/YYYY'),
      CASE WHEN done THEN 'It stays as a job that was done.' ELSE 'It stays as a job that was not done.' END || ' If you want to add something, write to us.');
  END LOOP;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.tell_report_closed() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tell_report_closed ON public.reports;
CREATE TRIGGER trg_tell_report_closed AFTER UPDATE OF status ON public.reports
  FOR EACH ROW WHEN (NEW.target_type = 'booking' AND NEW.reason = 'did_it_happen'
                     AND NEW.status IN ('resolved', 'dismissed') AND OLD.status NOT IN ('resolved', 'dismissed'))
  EXECUTE FUNCTION public.tell_report_closed();
