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
--   3. After the day of the job we invite the review instead of asking what
--      happened, once. Trustia is not the middleman (Stathi, 24 December
--      2026). A review goes through even if the professional says that
--      there was no job, and then says so beside it.
--      If the two say different things, the other side reads it, and reads
--      that we take no side. One such case is no work for staff. Only
--      somebody who disagrees with three different people within 90 days
--      appears in the reports.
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
  -- NULL NOT IN (...) is not true, so an empty status needs its own check
  IF p_status IS NULL OR p_status NOT IN ('active', 'inactive', 'banned') THEN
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

-- ── 3. The review, and no middleman ───────────────────────────
-- The kind stays "did_it_happen", as the emails and the steps know it
CREATE OR REPLACE FUNCTION public.invite_review(b bookings, p_to text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pro   professionals%ROWTYPE;
  named text;
  day_  text := to_char(b.booking_date, 'DD/MM/YYYY');
BEGIN
  SELECT * INTO pro FROM professionals WHERE id = b.professional_id;
  IF p_to = 'customer' THEN
    named := trim(concat_ws(' ', pro.first_name, pro.last_name));
    PERFORM tell((SELECT user_id FROM customers WHERE id = b.customer_id), 'did_it_happen', '/bookings/' || b.id, b.id,
      'Πώς πήγε; ' || named, day_ || '. Αν έγινε η δουλειά, μπορείς να γράψεις κριτική.',
      'How did it go? ' || named, day_ || '. If the job was done, you can write a review.');
  ELSE
    named := coalesce(': ' || nullif(trim(b.customer_name), ''), '');
    PERFORM tell(pro.user_id, 'did_it_happen', '/bookings/' || b.id, b.id,
      'Ζήτα την κριτική σου' || named, day_ || '. Αν έγινε η δουλειά, δείξε στον πελάτη το QR ή στείλε τον σύνδεσμο.',
      'Ask for your review' || named, day_ || '. If the job was done, show the customer the QR or send the link.');
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.invite_review(bookings, text) FROM PUBLIC, anon, authenticated;

-- As in 041, except that invite_review() writes the messages after the day,
-- and that nobody is reminded of a review: one message each is enough
CREATE OR REPLACE FUNCTION public.run_booking_clock()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b         bookings%ROWTYPE;
  here      timestamp := now() AT TIME ZONE 'Europe/Athens';
  awake     boolean   := extract(hour FROM here) BETWEEN 8 AND 21;  -- reminders never at night
  time_left interval;
  asked_    timestamptz;  -- since when the open question waits
BEGIN
  FOR b IN
    SELECT o.* FROM bookings o JOIN customers c ON c.id = o.customer_id
    WHERE o.deleted_at IS NULL AND c.user_id::text NOT LIKE 'd0000000-%'
      AND o.status IN ('pending', 'confirmed')
    ORDER BY o.created_at
    FOR UPDATE OF o SKIP LOCKED
  LOOP
    -- One bad row must not stop the rest. What it had done is undone too.
    BEGIN
      asked_    := coalesce(b.asked_at, b.created_at);
      time_left := b.response_deadline - asked_;

      -- Another time was proposed and waits for a yes or a no. A booked
      -- appointment stands meanwhile, so its own reminders go on below
      IF b.proposed_by IS NOT NULL AND b.response_deadline > now() THEN
        IF awake AND now() >= asked_ + time_left / 2 AND booking_step(b.id, 'time_' || extract(epoch FROM asked_)::bigint) THEN
          PERFORM notify_booking(b, CASE b.proposed_by WHEN 'customer' THEN 'professional' ELSE 'customer' END, 'time_reminder');
        END IF;
      ELSIF b.proposed_by IS NOT NULL AND b.status = 'confirmed' THEN
        UPDATE bookings SET proposed_by = NULL, proposed_date = NULL, proposed_start = NULL WHERE id = b.id;
        PERFORM notify_booking(b, 'customer', 'time_unanswered');
        PERFORM notify_booking(b, 'professional', 'time_unanswered');
      END IF;

      IF b.status = 'pending' THEN
        IF coalesce(b.response_deadline, b.created_at + interval '24 hours') <= now() THEN
          UPDATE bookings SET status = 'expired' WHERE id = b.id;
        ELSIF b.proposed_by IS NOT NULL THEN
          NULL;  -- the customer's turn, see above
        ELSIF awake AND now() >= asked_ + time_left / 2 THEN
          -- With 24 hours to answer: after 12
          IF booking_step(b.id, 'half_time') THEN
            PERFORM notify_booking(b, 'professional', 'answer_reminder');
            PERFORM notify_booking(b, 'customer', 'no_answer_yet');
          END IF;
        ELSIF awake AND time_left >= interval '6 hours' AND now() >= asked_ + time_left / 8 THEN
          -- With 24 hours to answer: after 3
          IF booking_step(b.id, 'first_reminder') THEN
            PERFORM notify_booking(b, 'professional', 'answer_reminder');
          END IF;
        END IF;

      ELSIF b.status = 'confirmed' AND awake THEN
        IF b.booking_date = here::date + 1 THEN
          -- Not right after the confirmation itself
          IF extract(hour FROM here) >= 10 AND coalesce(b.confirmed_at, b.created_at) < now() - interval '3 hours'
             AND booking_step(b.id, 'day_before') THEN
            PERFORM notify_booking(b, 'customer', 'day_before');
            PERFORM notify_booking(b, 'professional', 'day_before');
          END IF;
        ELSIF now() BETWEEN booking_ask_at(b.booking_date, b.start_time, b.end_time)
                        AND booking_ask_at(b.booking_date, b.start_time, b.end_time) + interval '7 days' THEN
          IF booking_step(b.id, 'did_it_happen') THEN
            -- Not the one who has already written a review of this professional
            IF NOT EXISTS (SELECT 1 FROM reviews r WHERE r.customer_id = b.customer_id
                           AND r.professional_id = b.professional_id AND r.deleted_at IS NULL) THEN
              PERFORM invite_review(b, 'customer');
            END IF;
            PERFORM invite_review(b, 'professional');
          END IF;
        END IF;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'booking clock: % left as it was: %', b.id, SQLERRM;
    END;
  END LOOP;

  -- A mistake in the reminders must not stop the bookings
  BEGIN
    PERFORM run_service_reminders();
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'service reminders: %', SQLERRM;
  END;

  -- The emails are sent by the site, which holds the key of the mail
  -- service. Nobody may be on it at this hour, so we knock on its door.
  -- The address only sends what is already waiting here.
  IF EXISTS (SELECT 1 FROM notifications WHERE email_status = 'pending' AND created_at > now() - interval '24 hours')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    EXECUTE $net$SELECT net.http_post(url := 'https://www.trustia.gr/api/notifications/send', body := '{}'::jsonb)$net$;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.run_booking_clock() FROM PUBLIC, anon, authenticated;

-- One side says that the job did not happen: the other side hears it
CREATE OR REPLACE FUNCTION public.tell_not_happened(b bookings)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pro   professionals%ROWTYPE;
  named text := coalesce(': ' || nullif(trim(b.customer_name), ''), '');
  day_  text := to_char(b.booking_date, 'DD/MM/YYYY');
BEGIN
  SELECT * INTO pro FROM professionals WHERE id = b.professional_id;
  IF b.customer_happened IS FALSE THEN
    PERFORM tell(pro.user_id, 'said_not_happened', '/bookings/' || b.id, b.id,
      'Ο πελάτης λέει ότι δεν έγινε' || named, day_ || '. Αν έγινε, μπορείς να το σημειώσεις στο ραντεβού.',
      'The customer says it did not happen' || named, day_ || '. If it did, you can note it on the appointment.');
  ELSE
    named := ': ' || trim(concat_ws(' ', pro.first_name, pro.last_name));
    PERFORM tell((SELECT user_id FROM customers WHERE id = b.customer_id), 'said_not_happened', '/bookings/' || b.id, b.id,
      'Ο επαγγελματίας λέει ότι δεν έγινε' || named, day_ || '. Αν έγινε, μπορείς να γράψεις κριτική.',
      'The professional says it did not happen' || named, day_ || '. If it did, you can write a review.');
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.tell_not_happened(bookings) FROM PUBLIC, anon, authenticated;

-- As in 041, with two changes: no second message about the review, and
-- tell_not_happened() instead of "If it did happen, tell us"
CREATE OR REPLACE FUNCTION public.notify_on_booking_answer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'confirmed' THEN
    IF OLD.proposed_by = 'professional'
       AND (OLD.booking_date, OLD.start_time) IS DISTINCT FROM (NEW.booking_date, NEW.start_time) THEN
      -- The customer said yes to the other time, so the professional is told
      PERFORM notify_booking(NEW, 'professional', 'time_accepted');
    ELSE
      PERFORM notify_booking(NEW, 'customer', 'confirmed');
    END IF;
    -- The same request to others is no longer needed
    UPDATE bookings SET status = 'cancelled', cancelled_by = 'customer', cancelled_at = now(), cancel_reason = 'found_other'
    WHERE status = 'pending' AND id <> NEW.id
      AND (repeat_of = coalesce(NEW.repeat_of, NEW.id) OR id = NEW.repeat_of);
  ELSIF NEW.status = 'declined' THEN
    PERFORM notify_booking(NEW, 'customer', 'declined');
  ELSIF NEW.status = 'cancelled' AND NEW.cancelled_by = 'customer' THEN
    PERFORM notify_booking(NEW, 'professional', 'cancelled_by_customer');
  ELSIF NEW.status = 'cancelled' THEN
    PERFORM notify_booking(NEW, 'customer', 'cancelled_by_professional');
  ELSIF NEW.status = 'expired' AND NEW.proposed_by IS NOT NULL THEN
    -- Here the customer was the one who did not answer
    PERFORM notify_booking(NEW, 'customer', 'time_closed');
    PERFORM notify_booking(NEW, 'professional', 'time_closed');
  ELSIF NEW.status = 'expired' AND NEW.response_deadline > now() - interval '2 days' THEN  -- older is no longer news
    PERFORM notify_booking(NEW, 'customer', 'expired');
    PERFORM notify_booking(NEW, 'professional', 'expired_unanswered');
  ELSIF NEW.status = 'completed' AND NEW.customer_happened IS NOT TRUE
        AND NOT EXISTS (SELECT 1 FROM booking_steps WHERE booking_id = NEW.id AND step = 'did_it_happen') THEN
    -- One message about the review is enough
    -- A customer who just said yes is on the page with the review button
    PERFORM notify_booking(NEW, 'customer', 'completed');
  ELSIF NEW.status = 'no_show' THEN
    PERFORM tell_not_happened(NEW);
  END IF;
  RETURN NULL;
END;
$$;

-- The review of a customer goes through even if the professional says that
-- there was no job. Readers see that beside the review: we do not judge.
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS professional_disagrees boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.reviews.professional_disagrees IS 'The professional said that this job never happened. Written by triggers only.';
GRANT SELECT (professional_disagrees) ON public.reviews TO anon, authenticated;

-- After trg_guard_columns, which decides whether booking_id stays.
-- Whatever a browser sends here is replaced; an edit keeps the old value
CREATE OR REPLACE FUNCTION public.mark_review_disagreement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.professional_disagrees := EXISTS (SELECT 1 FROM bookings WHERE id = NEW.booking_id AND professional_happened IS FALSE);
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.mark_review_disagreement() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_mark_disagreement ON public.reviews;
CREATE TRIGGER trg_mark_disagreement BEFORE INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.mark_review_disagreement();

-- As in 031, without the report for every disagreement
CREATE OR REPLACE FUNCTION public.booking_action(p_booking_id uuid, p_action text, p_reason text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b       bookings%ROWTYPE;
  is_cust boolean;
  is_pro  boolean;
  started boolean;
  yes     boolean;
BEGIN
  -- FOR UPDATE: a second press waits here and then sees the new status
  SELECT * INTO b FROM bookings WHERE id = p_booking_id AND deleted_at IS NULL FOR UPDATE;
  is_cust := EXISTS (SELECT 1 FROM customers     WHERE id = b.customer_id     AND user_id = auth.uid());
  is_pro  := EXISTS (SELECT 1 FROM professionals WHERE id = b.professional_id AND user_id = auth.uid());
  IF NOT is_cust AND NOT is_pro THEN
    RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501';
  END IF;
  -- Only reasons the site offers: this is no place for free text
  IF p_reason IS NOT NULL AND p_reason NOT IN
     ('busy', 'far', 'other_work', 'urgent', 'found_other', 'changed_mind', 'customer_absent', 'professional_absent', 'postponed') THEN
    RAISE EXCEPTION 'unknown_reason';
  END IF;
  started := now() >= booking_starts(b.booking_date, b.start_time);

  IF p_action IN ('accept', 'decline') THEN
    IF NOT is_pro THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;
    IF b.status <> 'pending' THEN RAISE EXCEPTION 'changed_meanwhile'; END IF;
    IF p_action = 'accept' THEN
      UPDATE bookings SET status = 'confirmed', confirmed_at = now() WHERE id = b.id;
    ELSE
      UPDATE bookings SET status = 'declined', decline_reason = p_reason WHERE id = b.id;
    END IF;

  ELSIF p_action = 'cancel' THEN
    -- Unanswered requests are the customer's to take back; the professional declines them
    IF NOT (b.status = 'confirmed' OR (b.status = 'pending' AND is_cust)) THEN
      RAISE EXCEPTION 'changed_meanwhile';
    END IF;
    IF b.status = 'confirmed' AND started THEN RAISE EXCEPTION 'too_late'; END IF;
    UPDATE bookings SET status = 'cancelled', cancelled_at = now(), cancel_reason = p_reason,
      cancelled_by = CASE WHEN is_cust THEN 'customer' ELSE 'professional' END
    WHERE id = b.id;

  ELSIF p_action IN ('happened', 'not_happened') THEN
    yes := p_action = 'happened';
    IF b.status NOT IN ('confirmed', 'completed', 'no_show') THEN RAISE EXCEPTION 'changed_meanwhile'; END IF;
    -- Without an hour, "it happened" is fine from the morning of the day
    IF NOT started AND NOT (b.start_time IS NULL AND yes
         AND b.booking_date <= (now() AT TIME ZONE 'Europe/Athens')::date) THEN
      RAISE EXCEPTION 'too_early';
    END IF;

    IF is_cust THEN
      -- Can turn a no into a yes, not the other way round
      IF b.customer_happened AND NOT yes THEN RAISE EXCEPTION 'changed_meanwhile'; END IF;
      UPDATE bookings SET customer_happened = yes, customer_happened_at = now(),
        cancel_reason = CASE WHEN yes THEN NULL ELSE coalesce(p_reason, cancel_reason) END,
        completed_at  = CASE WHEN yes THEN coalesce(completed_at, now()) ELSE completed_at END,
        -- The customer's yes is enough: a professional cannot stop a
        -- review by saying nothing, or by saying that it never happened
        status = CASE WHEN yes THEN 'completed' WHEN status = 'confirmed' THEN 'no_show' ELSE status END
      WHERE id = b.id;
    ELSE
      IF b.professional_happened IS NOT NULL THEN RAISE EXCEPTION 'changed_meanwhile'; END IF;
      UPDATE bookings SET professional_happened = yes, professional_happened_at = now(),
        cancel_reason = CASE WHEN yes OR status <> 'confirmed' THEN cancel_reason ELSE p_reason END,
        completed_at  = CASE WHEN yes AND status = 'confirmed' THEN now() ELSE completed_at END,
        status = CASE WHEN status <> 'confirmed' THEN status WHEN yes THEN 'completed' ELSE 'no_show' END
      WHERE id = b.id;
    END IF;

    -- If the two disagree, trg_tell_disagreement below tells them
  ELSE
    RAISE EXCEPTION 'unknown_action';
  END IF;

  RETURN (SELECT status FROM bookings WHERE id = b.id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.booking_action(uuid, text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.booking_action(uuid, text, text) TO authenticated;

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
    'Εσύ είπες το αντίθετο. Μιλήστε μεταξύ σας: το Trustia δεν κρίνει ποιος έχει δίκιο. '
      || CASE WHEN by_customer AND yes THEN 'Σε μια κριτική θα φαίνεται ότι διαφωνείς. ' ELSE '' END || 'Ραντεβού: ' || to_char(NEW.booking_date, 'DD/MM/YYYY') || '.',
    CASE WHEN by_customer THEN 'The customer says the job ' ELSE 'The professional says the job ' END || CASE WHEN yes THEN 'was done' ELSE 'was not done' END,
    'You said the opposite. Please talk to each other: Trustia does not judge who is right. '
      || CASE WHEN by_customer AND yes THEN 'A review will show that you disagree. ' ELSE '' END || 'Appointment: ' || to_char(NEW.booking_date, 'DD/MM/YYYY') || '.');

  -- The review may have been written before the professional spoke
  IF NEW.professional_happened IS FALSE THEN
    UPDATE reviews SET professional_disagrees = true WHERE booking_id = NEW.id;
  END IF;

  -- A habit is another matter than one misunderstanding
  INSERT INTO reports (reporter_id, target_type, target_id, reason, details)
  SELECT auth.uid(), 'booking', NEW.id, 'did_it_happen',
         CASE WHEN h.pros >= 3 AND h.customers < 3 THEN 'Ο πελάτης διαφώνησε με ' || h.pros || ' επαγγελματίες σε 90 μέρες'
              ELSE 'Ο επαγγελματίας διαφώνησε με ' || h.customers || ' πελάτες σε 90 μέρες' END
  FROM (SELECT count(DISTINCT o.customer_id)     FILTER (WHERE o.professional_id = NEW.professional_id) AS customers,
               count(DISTINCT o.professional_id) FILTER (WHERE o.customer_id = NEW.customer_id)         AS pros
        FROM bookings o
        WHERE (o.professional_id = NEW.professional_id OR o.customer_id = NEW.customer_id)
          AND o.customer_happened <> o.professional_happened
          AND greatest(o.customer_happened_at, o.professional_happened_at) > now() - interval '90 days') h
  WHERE (h.customers >= 3 OR h.pros >= 3)
    -- One open case at a time, not one for each booking
    AND NOT EXISTS (SELECT 1 FROM reports r JOIN bookings o ON o.id = r.target_id
                    WHERE r.target_type = 'booking' AND r.reason = 'did_it_happen' AND r.status = 'pending'
                      AND ((h.customers >= 3 AND o.professional_id = NEW.professional_id)
                        OR (h.pros >= 3 AND o.customer_id = NEW.customer_id)));
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.tell_disagreement() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tell_disagreement ON public.bookings;
CREATE TRIGGER trg_tell_disagreement AFTER UPDATE ON public.bookings
  FOR EACH ROW WHEN (NEW.customer_happened <> NEW.professional_happened
                     AND (OLD.customer_happened <> OLD.professional_happened) IS NOT TRUE)
  EXECUTE FUNCTION public.tell_disagreement();
