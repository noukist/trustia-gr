-- =============================================================
-- 041_other_time_and_reminders.sql
-- =============================================================
-- 1. Another time. A "no" is often only "not then", so both sides can
--    propose another day or hour:
--
--    waiting    professional proposes ──▶ the customer's turn: yes = booked
--               customer asks for another time ──▶ it is a new question to
--               the professional, so the request itself moves
--    booked     either side proposes ──▶ the other side's turn
--               yes = moved; no, or no answer = everything stays as it was
--
-- 2. Yearly service reminders (air conditioning in April, heating in
--    September), only for customers who asked for them.
--
-- "Book again" needs nothing here: it opens the booking form filled in.
--
-- response_deadline now means: until when the one whose turn it is must
-- answer, also for a booked appointment with an open proposal.
-- The site of before keeps working after this file. Safe to run again.
-- =============================================================

-- ── 1. What we remember ───────────────────────────────────────
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS proposed_by    text CHECK (proposed_by IN ('customer', 'professional')),
  ADD COLUMN IF NOT EXISTS proposed_date  date,
  ADD COLUMN IF NOT EXISTS proposed_start time,
  -- Since when the open question waits. Empty = since created_at
  ADD COLUMN IF NOT EXISTS asked_at       timestamptz,
  ADD COLUMN IF NOT EXISTS time_changes   smallint NOT NULL DEFAULT 0;

-- Nobody can write a proposal by hand into a new request, and an answer
-- of any kind closes the open one. "expired" keeps it: the page then
-- knows which side did not answer.
CREATE OR REPLACE FUNCTION public.clear_proposed_time()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT public.is_direct_user_write() THEN RETURN NEW; END IF;
    NEW.asked_at     := NULL;
    NEW.time_changes := 0;
  ELSIF NEW.status IS NOT DISTINCT FROM OLD.status OR NEW.status = 'expired' THEN
    RETURN NEW;
  END IF;
  NEW.proposed_by := NULL; NEW.proposed_date := NULL; NEW.proposed_start := NULL;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.clear_proposed_time() FROM PUBLIC, anon, authenticated;
-- By name it runs after trg_guard_columns
DROP TRIGGER IF EXISTS trg_proposed_time ON public.bookings;
CREATE TRIGGER trg_proposed_time BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.clear_proposed_time();

-- ── 2. Can the appointment move there? ────────────────────────
-- Returns the new end (empty without an hour), or refuses with an error
-- the site knows: past_time, too_far, outside_hours, slot_taken.
-- The professional may offer any hour; a customer only the open ones.
CREATE OR REPLACE FUNCTION public.check_other_time(b public.bookings, p_side text, p_date date, p_start time)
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
    -- The same lock as for new requests (022): one at a time per day
    PERFORM pg_advisory_xact_lock(hashtextextended(pro.id::text || p_date::text, 0));
    IF EXISTS (SELECT 1 FROM bookings o
               WHERE o.professional_id = pro.id AND o.booking_date = p_date AND o.id <> b.id
                 AND o.status IN ('pending', 'confirmed') AND o.deleted_at IS NULL
                 AND o.start_time < ends AND o.end_time > p_start) THEN
      RAISE EXCEPTION 'slot_taken';
    END IF;
  END IF;
  RETURN ends;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.check_other_time(public.bookings, text, date, time) FROM PUBLIC, anon, authenticated;

-- ── 3. Proposing ──────────────────────────────────────────────
-- The work itself. Only for the functions below, which know who asks.
CREATE OR REPLACE FUNCTION public.put_other_time(b public.bookings, p_side text, p_date date, p_start time)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ends  time;
  until_ timestamptz;
BEGIN
  IF b.status NOT IN ('pending', 'confirmed') THEN RAISE EXCEPTION 'changed_meanwhile'; END IF;
  IF now() >= booking_starts(b.booking_date, b.start_time) THEN RAISE EXCEPTION 'too_late'; END IF;
  IF p_date = b.booking_date AND p_start IS NOT DISTINCT FROM b.start_time THEN RAISE EXCEPTION 'same_time'; END IF;
  -- Every change sends a message, so it cannot go on for ever
  IF b.time_changes >= 8 THEN RAISE EXCEPTION 'too_many'; END IF;
  ends := check_other_time(b, p_side, p_date, p_start);

  -- 24 hours to answer, or until an hour before the earlier of the two
  until_ := least(booking_starts(p_date, p_start),
                  CASE WHEN b.status = 'confirmed' THEN booking_starts(b.booking_date, b.start_time) END);
  until_ := least(now() + interval '24 hours', greatest(until_ - interval '1 hour', now() + interval '1 hour'), until_);

  IF b.status = 'pending' AND p_side = 'customer' THEN
    -- Nobody has agreed to anything yet: the request itself moves
    DELETE FROM booking_steps WHERE booking_id = b.id;  -- its reminders start again
    UPDATE bookings SET booking_date = p_date, start_time = p_start, booking_time = p_start, end_time = ends,
      proposed_by = NULL, proposed_date = NULL, proposed_start = NULL,
      asked_at = now(), response_deadline = until_, time_changes = time_changes + 1
    WHERE id = b.id RETURNING * INTO b;
    PERFORM notify_booking(b, 'professional', 'time_asked');
  ELSE
    UPDATE bookings SET proposed_by = p_side, proposed_date = p_date, proposed_start = p_start,
      asked_at = now(), response_deadline = until_, time_changes = time_changes + 1
    WHERE id = b.id RETURNING * INTO b;
    PERFORM notify_booking(b, CASE p_side WHEN 'customer' THEN 'professional' ELSE 'customer' END, 'time_proposed');
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.put_other_time(public.bookings, text, date, time) FROM PUBLIC, anon, authenticated;

-- "Can you do another time?", the button of both sides
CREATE OR REPLACE FUNCTION public.propose_time(p_booking_id uuid, p_date date, p_start time DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b    bookings%ROWTYPE;
  side text;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id AND deleted_at IS NULL FOR UPDATE;
  side := CASE
    WHEN EXISTS (SELECT 1 FROM customers     WHERE id = b.customer_id     AND user_id = auth.uid()) THEN 'customer'
    WHEN EXISTS (SELECT 1 FROM professionals WHERE id = b.professional_id AND user_id = auth.uid()) THEN 'professional' END;
  IF side IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;
  PERFORM put_other_time(b, side, p_date, p_start);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.propose_time(uuid, date, time) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.propose_time(uuid, date, time) TO authenticated;

-- ── 4. Answering ──────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.settle_other_time(b public.bookings, p_yes boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  proposer text := b.proposed_by;
  ends     time;
BEGIN
  -- The clock closes it within 5 minutes; until then it is already late
  IF b.proposed_by IS NULL OR now() >= b.response_deadline THEN RAISE EXCEPTION 'changed_meanwhile'; END IF;
  IF p_yes THEN
    -- Checked again: the hour may have been taken since
    ends := check_other_time(b, proposer, b.proposed_date, b.proposed_start);
    DELETE FROM booking_steps WHERE booking_id = b.id;  -- "tomorrow" comes again
    UPDATE bookings SET booking_date = b.proposed_date, start_time = b.proposed_start,
      booking_time = b.proposed_start, end_time = ends,
      status = 'confirmed', confirmed_at = now(), proposed_by = NULL, proposed_date = NULL, proposed_start = NULL
    WHERE id = b.id;
    -- From "waiting" to "booked", trg_notify_on_booking_answer tells them
    IF b.status = 'pending' THEN RETURN; END IF;
  ELSE
    -- A request without any agreed time is cancelled or declined instead
    IF b.status <> 'confirmed' THEN RAISE EXCEPTION 'changed_meanwhile'; END IF;
    UPDATE bookings SET proposed_by = NULL, proposed_date = NULL, proposed_start = NULL WHERE id = b.id;
  END IF;
  SELECT * INTO b FROM bookings WHERE id = b.id;
  PERFORM notify_booking(b, proposer, CASE WHEN p_yes THEN 'time_accepted' ELSE 'time_refused' END);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.settle_other_time(public.bookings, boolean) FROM PUBLIC, anon, authenticated;

-- "Yes, this time" and "no". The day and hour that the person SAW come
-- along: if the other side changed them a moment ago, nobody agrees to
-- a time they never read. Also the professional's "I accept" of a request.
CREATE OR REPLACE FUNCTION public.answer_time(p_booking_id uuid, p_yes boolean, p_date date, p_start time DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b    bookings%ROWTYPE;
  side text;
BEGIN
  SELECT * INTO b FROM bookings WHERE id = p_booking_id AND deleted_at IS NULL FOR UPDATE;
  side := CASE
    WHEN EXISTS (SELECT 1 FROM customers     WHERE id = b.customer_id     AND user_id = auth.uid()) THEN 'customer'
    WHEN EXISTS (SELECT 1 FROM professionals WHERE id = b.professional_id AND user_id = auth.uid()) THEN 'professional' END;
  IF side IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;

  IF b.proposed_by <> side AND p_date = b.proposed_date AND p_start IS NOT DISTINCT FROM b.proposed_start THEN
    PERFORM settle_other_time(b, p_yes);
  ELSIF p_yes AND side = 'professional' AND b.status = 'pending'
    AND p_date = b.booking_date AND p_start IS NOT DISTINCT FROM b.start_time THEN
    -- The time that was asked for, even after proposing another one
    IF now() >= booking_starts(b.booking_date, b.start_time) THEN RAISE EXCEPTION 'too_late'; END IF;
    UPDATE bookings SET proposed_by = NULL, proposed_date = NULL, proposed_start = NULL WHERE id = b.id;
    UPDATE bookings SET status = 'confirmed', confirmed_at = now() WHERE id = b.id;
  ELSE
    RAISE EXCEPTION 'changed_meanwhile';
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.answer_time(uuid, boolean, date, time) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.answer_time(uuid, boolean, date, time) TO authenticated;

-- Demo: nobody is behind a made-up professional, so the customer plays
-- them. 'yes' and 'no' answer the customer's proposal, 'propose' makes
-- one: the next day with room, at the same hour or at 10:00.
CREATE OR REPLACE FUNCTION public.try_other_time(p_booking_id uuid, p_play text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b bookings%ROWTYPE;
BEGIN
  SELECT o.* INTO b FROM bookings o
  JOIN customers c     ON c.id = o.customer_id AND c.user_id = auth.uid()
  JOIN professionals p ON p.id = o.professional_id AND (p.user_id IS NULL OR p.id::text LIKE 'd0000000-%')
  WHERE o.id = p_booking_id AND o.deleted_at IS NULL FOR UPDATE OF o;
  IF b.id IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;

  IF p_play IN ('yes', 'no') THEN
    IF b.proposed_by IS DISTINCT FROM 'customer' THEN RAISE EXCEPTION 'changed_meanwhile'; END IF;
    PERFORM settle_other_time(b, p_play = 'yes');
  ELSIF p_play = 'propose' THEN
    FOR plus IN 1..14 LOOP
      BEGIN
        PERFORM put_other_time(b, 'professional', b.booking_date + plus, coalesce(b.start_time, time '10:00'));
        RETURN;
      EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'slot_taken' THEN RAISE; END IF;
      END;
    END LOOP;
    RAISE EXCEPTION 'slot_taken';
  ELSE
    RAISE EXCEPTION 'unknown_action';
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.try_other_time(uuid, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.try_other_time(uuid, text) TO authenticated;

-- ── 5. What we say ────────────────────────────────────────────
-- As in 031, plus the seven texts that begin with "time_".
CREATE OR REPLACE FUNCTION public.notify_booking(b public.bookings, p_to text, p_kind text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  customer customers%ROWTYPE;
  pro      professionals%ROWTYPE;
  receiver uuid;
  en       boolean;
  person   text;   -- the other side
  moment   text;
  until_   text;
  offered  text;   -- the other time somebody proposed
  n_title  text;
  n_body   text;
BEGIN
  SELECT * INTO customer FROM customers     WHERE id = b.customer_id;
  SELECT * INTO pro      FROM professionals WHERE id = b.professional_id;
  receiver := CASE p_to WHEN 'customer' THEN customer.user_id ELSE pro.user_id END;
  IF receiver IS NULL THEN RETURN; END IF;  -- a made-up professional

  en := coalesce((SELECT language FROM customers WHERE user_id = receiver), 'el') = 'en';
  person := CASE p_to
    WHEN 'customer' THEN trim(concat_ws(' ', pro.first_name, pro.last_name))
    ELSE coalesce(nullif(trim(b.customer_name), ''), nullif(trim(customer.display_name), ''),
                  CASE WHEN en THEN 'a customer' ELSE 'πελάτης' END) END;
  moment := to_char(b.booking_date, 'DD/MM/YYYY')
            || CASE WHEN b.start_time IS NULL THEN '' WHEN en THEN ' at ' ELSE ' στις ' END
            || coalesce(to_char(b.start_time, 'HH24:MI'), '');
  until_ := to_char(b.response_deadline AT TIME ZONE 'Europe/Athens', 'DD/MM')
            || CASE WHEN en THEN ' at ' ELSE ' στις ' END
            || to_char(b.response_deadline AT TIME ZONE 'Europe/Athens', 'HH24:MI');

  offered := to_char(b.proposed_date, 'DD/MM/YYYY')
             || CASE WHEN b.proposed_start IS NULL THEN '' WHEN en THEN ' at ' ELSE ' στις ' END
             || coalesce(to_char(b.proposed_start, 'HH24:MI'), '');

  CASE p_kind
    -- To the professional
    WHEN 'requested' THEN
      n_title := CASE WHEN en THEN 'New request: ' ELSE 'Νέο αίτημα: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. Answer by ' ELSE '. Απάντησε έως ' END || until_ || '.';
    WHEN 'answer_reminder' THEN
      n_title := CASE WHEN en THEN 'Waiting for your answer: ' ELSE 'Περιμένει απάντηση: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. The request closes on ' ELSE '. Το αίτημα κλείνει ' END || until_ || '.';
    WHEN 'expired_unanswered' THEN
      n_title := CASE WHEN en THEN 'Request closed: ' ELSE 'Το αίτημα έκλεισε: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. It got no answer in time.' ELSE '. Δεν πήρε απάντηση εγκαίρως.' END;
    WHEN 'cancelled_by_customer' THEN
      n_title := CASE WHEN en THEN 'Cancelled by the customer: ' ELSE 'Ακύρωση από τον πελάτη: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. The time is free again.' ELSE '. Η ώρα είναι πάλι ελεύθερη.' END;
    -- To the customer
    WHEN 'confirmed' THEN
      n_title := CASE WHEN en THEN 'Booked: ' ELSE 'Κλείστηκε: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. Add it to your calendar.' ELSE '. Βάλ'' το στο ημερολόγιό σου.' END;
    WHEN 'declined' THEN
      n_title := person || CASE WHEN en THEN ' is not available' ELSE ': δεν υπάρχει διαθεσιμότητα' END;
      n_body  := moment || CASE WHEN en THEN '. See who else can help you nearby.' ELSE '. Δες ποιος άλλος μπορεί στην περιοχή σου.' END;
    WHEN 'cancelled_by_professional' THEN
      n_title := CASE WHEN en THEN 'Your appointment was cancelled: ' ELSE 'Ακυρώθηκε το ραντεβού σου: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. See who else can help you nearby.' ELSE '. Δες ποιος άλλος μπορεί στην περιοχή σου.' END;
    WHEN 'no_answer_yet' THEN
      n_title := CASE WHEN en THEN 'No answer yet: ' ELSE 'Καμία απάντηση ακόμα: ' END || person;
      n_body  := CASE WHEN en THEN 'You can also ask someone else for the same time.' ELSE 'Μπορείς να ρωτήσεις και κάποιον άλλον για την ίδια μέρα.' END;
    WHEN 'expired' THEN
      n_title := CASE WHEN en THEN 'No answer came: ' ELSE 'Δεν ήρθε απάντηση: ' END || person;
      n_body  := CASE WHEN en THEN 'The request closed. Send it to someone else nearby.' ELSE 'Το αίτημα έκλεισε. Στείλε το σε κάποιον άλλον κοντά σου.' END;
    WHEN 'completed' THEN
      n_title := CASE WHEN en THEN 'How did it go?' ELSE 'Πώς πήγε;' END;
      n_body  := person || CASE WHEN en THEN ': your opinion, good or bad, helps the next person.' ELSE ': η γνώμη σου, καλή ή κακή, βοηθάει τον επόμενο.' END;
    WHEN 'review_reminder' THEN
      n_title := CASE WHEN en THEN 'Two minutes for a review?' ELSE 'Δύο λεπτά για μια κριτική;' END;
      n_body  := person || CASE WHEN en THEN ': tell others how it went.' ELSE ': πες και στους άλλους πώς πήγε.' END;
    -- To both
    WHEN 'day_before' THEN
      n_title := CASE WHEN en THEN 'Tomorrow: ' ELSE 'Αύριο: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. If something changed, say so now.' ELSE '. Αν άλλαξε κάτι, πες το τώρα.' END;
    WHEN 'did_it_happen' THEN
      n_title := CASE WHEN en THEN 'Did the job happen?' ELSE 'Έγινε η δουλειά;' END;
      n_body  := person || ', ' || moment;
    WHEN 'said_not_happened' THEN
      n_title := CASE WHEN en THEN 'Marked as "did not happen": ' ELSE 'Δηλώθηκε ότι δεν έγινε: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. If it did happen, tell us.' ELSE '. Αν έγινε, πες το μας.' END;
    -- Another time (041), to either side
    WHEN 'time_asked' THEN
      n_title := CASE WHEN en THEN 'Asks for another time: ' ELSE 'Ζητάει άλλη ώρα: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. Answer by ' ELSE '. Απάντησε έως ' END || until_ || '.';
    WHEN 'time_proposed' THEN
      n_title := CASE WHEN en THEN 'Can you do another time? ' ELSE 'Μπορείς άλλη ώρα; ' END || person;
      n_body  := CASE WHEN en THEN 'New proposal: ' ELSE 'Νέα πρόταση: ' END || offered
                 || CASE WHEN en THEN '. Answer by ' ELSE '. Απάντησε έως ' END || until_ || '.';
    WHEN 'time_reminder' THEN
      n_title := CASE WHEN en THEN 'Waiting for your answer: ' ELSE 'Περιμένει απάντηση: ' END || person;
      n_body  := CASE WHEN en THEN 'Does this time suit you? ' ELSE 'Σε βολεύει αυτή η ώρα; ' END || offered
                 || CASE WHEN en THEN '. Answer by ' ELSE '. Απάντησε έως ' END || until_ || '.';
    WHEN 'time_accepted' THEN
      n_title := CASE WHEN en THEN 'The new time is agreed: ' ELSE 'Συμφωνήθηκε η νέα ώρα: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. Change it in your calendar too.' ELSE '. Άλλαξέ το και στο ημερολόγιό σου.' END;
    WHEN 'time_refused' THEN
      n_title := CASE WHEN en THEN 'The other time does not suit: ' ELSE 'Η άλλη ώρα δεν βολεύει: ' END || person;
      n_body  := CASE WHEN en THEN 'The appointment stays as it was: ' ELSE 'Το ραντεβού μένει όπως ήταν: ' END || moment || '.';
    WHEN 'time_unanswered' THEN
      n_title := CASE WHEN en THEN 'The other time got no answer: ' ELSE 'Η άλλη ώρα έμεινε χωρίς απάντηση: ' END || person;
      n_body  := CASE WHEN en THEN 'The appointment stays as it was: ' ELSE 'Το ραντεβού μένει όπως ήταν: ' END || moment || '.';
    WHEN 'time_closed' THEN
      n_title := CASE WHEN en THEN 'Request closed: ' ELSE 'Το αίτημα έκλεισε: ' END || person;
      n_body  := CASE WHEN en THEN 'The proposed time got no answer: ' ELSE 'Η πρόταση έμεινε χωρίς απάντηση: ' END || offered || '.';
  END CASE;

  INSERT INTO notifications (user_id, title, body, link, channel, kind, booking_id)
  VALUES (receiver, n_title, n_body, '/bookings/' || b.id, 'inbox', p_kind, b.id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.notify_booking(public.bookings, text, text) FROM PUBLIC, anon, authenticated;

-- As in 031, plus: who hears about it when another time was involved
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
  ELSIF NEW.status = 'completed' AND NEW.customer_happened IS NOT TRUE THEN
    -- A customer who just said yes is on the page with the review button
    PERFORM notify_booking(NEW, 'customer', 'completed');
  ELSIF NEW.status = 'no_show' THEN
    PERFORM notify_booking(NEW, CASE WHEN NEW.customer_happened IS FALSE THEN 'professional' ELSE 'customer' END, 'said_not_happened');
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.notify_on_booking_answer() FROM PUBLIC, anon, authenticated;

-- As in 031, plus: also while another time is proposed
CREATE OR REPLACE FUNCTION public.send_to_another(p_booking_id uuid, p_professional_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b      bookings%ROWTYPE;
  to_id  uuid;
  mode   text;
  new_id uuid;
BEGIN
  SELECT o.* INTO b FROM bookings o JOIN customers c ON c.id = o.customer_id AND c.user_id = auth.uid()
  WHERE o.id = p_booking_id AND o.deleted_at IS NULL FOR UPDATE OF o;
  IF b.id IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;
  -- Refused, unanswered, waiting for more than half of the time, or
  -- the professional can only do another time
  IF NOT (b.status IN ('declined', 'expired')
          OR (b.status = 'cancelled' AND b.cancelled_by IS DISTINCT FROM 'customer')
          OR (b.status = 'pending' AND b.proposed_by IS NOT NULL)
          OR (b.status = 'pending' AND now() >= b.created_at + (b.response_deadline - b.created_at) / 2)) THEN
    RAISE EXCEPTION 'changed_meanwhile';
  END IF;
  IF now() >= booking_starts(b.booking_date, b.start_time) THEN RAISE EXCEPTION 'too_late'; END IF;

  -- Only someone we offered: nearby, active, same category, not asked before
  SELECT s.id INTO to_id FROM similar_professionals(b.id) s WHERE s.id = p_professional_id AND s.can_send;
  IF to_id IS NULL THEN RAISE EXCEPTION 'changed_meanwhile'; END IF;
  SELECT booking_mode INTO mode FROM professionals WHERE id = to_id;

  INSERT INTO bookings (professional_id, customer_id, customer_name, customer_phone, customer_email,
                        booking_date, start_time, end_time, booking_time, booking_mode, status,
                        description, address, area_id, repeat_of)
  VALUES (to_id, b.customer_id, b.customer_name, b.customer_phone, b.customer_email,
          b.booking_date, b.start_time, b.end_time, b.start_time, mode, 'pending',
          b.description, b.address, b.area_id, coalesce(b.repeat_of, b.id))
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.send_to_another(uuid, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.send_to_another(uuid, uuid) TO authenticated;

-- ── 6. Yearly service reminders ───────────────────────────────
-- One row = this customer asked for this reminder, on asked_at. That
-- press is the only reason we may write to them, so there is no reminder
-- without a row, and switching it off deletes the row. It names a season,
-- never an offer, and is separate from the consent for news.
CREATE TABLE IF NOT EXISTS public.service_reminders (
  customer_id     uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  category_id     text NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  -- Whom they could book again, if they asked from a finished job
  booking_id      uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  next_on         date NOT NULL,
  asked_at        timestamptz NOT NULL DEFAULT now(),
  last_sent_at    timestamptz,
  PRIMARY KEY (customer_id, category_id)
);
CREATE INDEX IF NOT EXISTS idx_service_reminders_next ON public.service_reminders (next_on);
ALTER TABLE public.service_reminders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_reminders_own ON public.service_reminders;
CREATE POLICY service_reminders_own ON public.service_reminders FOR SELECT TO authenticated
  USING (customer_id IN (SELECT id FROM public.customers WHERE user_id = (SELECT auth.uid())));
REVOKE ALL ON public.service_reminders FROM anon, authenticated;
GRANT SELECT ON public.service_reminders TO authenticated;

-- The first of the month before the season starts. Another category with
-- a season is one more line here and one in lib/reminders.ts.
CREATE OR REPLACE FUNCTION public.service_month(p_category_id text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p_category_id WHEN 'hvac' THEN 4 WHEN 'heating' THEN 9 END;
$$;

-- The next season, leaving out the one that a recent job already covers
CREATE OR REPLACE FUNCTION public.next_service_date(p_customer_id uuid, p_category_id text)
RETURNS date
LANGUAGE plpgsql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  today date := (now() AT TIME ZONE 'Europe/Athens')::date;
  due   date := make_date(extract(year FROM today)::int, service_month(p_category_id), 1);
BEGIN
  WHILE due <= today OR EXISTS (
    SELECT 1 FROM bookings b JOIN professionals p ON p.id = b.professional_id
    WHERE b.customer_id = p_customer_id AND p.category_id = p_category_id AND b.deleted_at IS NULL
      AND b.status IN ('confirmed', 'completed') AND b.booking_date > due - interval '3 months') LOOP
    due := due + interval '1 year';
  END LOOP;
  RETURN due;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.next_service_date(uuid, text) FROM PUBLIC, anon, authenticated;

-- The switch. Returns the day of the next reminder, or nothing when off
CREATE OR REPLACE FUNCTION public.set_service_reminder(p_category_id text, p_on boolean, p_booking_id uuid DEFAULT NULL)
RETURNS date
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me  uuid := (SELECT id FROM customers WHERE user_id = auth.uid());
  due date;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;
  IF service_month(p_category_id) IS NULL THEN RAISE EXCEPTION 'unknown_category'; END IF;
  IF NOT p_on THEN
    DELETE FROM service_reminders WHERE customer_id = me AND category_id = p_category_id;
    RETURN NULL;
  END IF;
  -- Only a job of their own, in this category
  IF p_booking_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM bookings b JOIN professionals p ON p.id = b.professional_id
    WHERE b.id = p_booking_id AND b.customer_id = me AND p.category_id = p_category_id) THEN
    RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501';
  END IF;
  due := next_service_date(me, p_category_id);
  INSERT INTO service_reminders (customer_id, category_id, booking_id, next_on)
  VALUES (me, p_category_id, p_booking_id, due)
  ON CONFLICT (customer_id, category_id) DO UPDATE
    SET next_on = EXCLUDED.next_on, booking_id = coalesce(EXCLUDED.booking_id, service_reminders.booking_id);
  RETURN due;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_service_reminder(text, boolean, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.set_service_reminder(text, boolean, uuid) TO authenticated;

-- Called by the clock. At most 40 a day, because the free plan of the
-- mail service allows 100 emails a day and bookings come first; the rest
-- follow on the next days. Made-up customers are left out.
CREATE OR REPLACE FUNCTION public.run_service_reminders()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r    record;
  here timestamp := now() AT TIME ZONE 'Europe/Athens';
  due  date;
  slug_ text;
  en   boolean;
BEGIN
  IF extract(hour FROM here) NOT BETWEEN 10 AND 19 THEN RETURN; END IF;
  FOR r IN
    SELECT s.*, c.user_id, c.language FROM service_reminders s JOIN customers c ON c.id = s.customer_id
    WHERE s.next_on <= here::date AND c.user_id IS NOT NULL AND c.user_id::text NOT LIKE 'd0000000-%'
    ORDER BY s.next_on, s.asked_at
    LIMIT greatest(0, 40 - (SELECT count(*) FROM service_reminders
                            WHERE last_sent_at >= here::date::timestamp AT TIME ZONE 'Europe/Athens'))
    FOR UPDATE OF s SKIP LOCKED
  LOOP
    due := next_service_date(r.customer_id, r.category_id);
    -- Already serviced this season, or booked: nothing to remind of. The
    -- same if the clock was stopped and the season is long gone
    IF r.next_on < here::date - 60 OR EXISTS (SELECT 1 FROM bookings b JOIN professionals p ON p.id = b.professional_id
               WHERE b.customer_id = r.customer_id AND p.category_id = r.category_id AND b.deleted_at IS NULL
                 AND b.status IN ('pending', 'confirmed', 'completed') AND b.booking_date > r.next_on - interval '3 months') THEN
      UPDATE service_reminders SET next_on = due WHERE customer_id = r.customer_id AND category_id = r.category_id;
      CONTINUE;
    END IF;

    -- The same professional, if still here; otherwise everyone of the category
    SELECT p.slug INTO slug_ FROM bookings b JOIN professionals p ON p.id = b.professional_id
    WHERE b.id = r.booking_id AND p.status = 'active' AND p.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM expired_professional_ids() e(pid) WHERE e.pid = p.id);
    en := r.language = 'en';
    INSERT INTO notifications (user_id, title, body, link, channel, kind)
    VALUES (r.user_id,
      CASE WHEN r.category_id = 'hvac'
        THEN CASE WHEN en THEN 'Time to service your air conditioning' ELSE 'Ώρα για το service του κλιματιστικού' END
        ELSE CASE WHEN en THEN 'Time to service your heating' ELSE 'Ώρα για το service του λέβητα' END END,
      CASE WHEN en THEN 'You asked us to remind you before the season starts. ' ELSE 'Μας ζήτησες να σου το θυμίσουμε πριν ξεκινήσει η σεζόν. ' END
      || CASE WHEN slug_ IS NOT NULL
        THEN CASE WHEN en THEN 'Book again with the same professional. ' ELSE 'Κλείσε ξανά με τον ίδιο επαγγελματία. ' END ELSE '' END
      || CASE WHEN en THEN 'You can stop it in My bookings.' ELSE 'Το σταματάς όποτε θέλεις από τις κρατήσεις σου.' END,
      CASE WHEN slug_ IS NOT NULL THEN '/professional/' || slug_ || '?again=' || r.booking_id
           ELSE '/services?category=' || r.category_id END,
      'inbox', 'service_reminder');
    UPDATE service_reminders SET next_on = due, last_sent_at = now()
    WHERE customer_id = r.customer_id AND category_id = r.category_id;
  END LOOP;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.run_service_reminders() FROM PUBLIC, anon, authenticated;

-- ── 7. The clock ──────────────────────────────────────────────
-- As in 031, plus: proposals of another time, and the yearly reminders.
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
      AND (o.status IN ('pending', 'confirmed') OR (o.status = 'completed' AND o.completed_at > now() - interval '14 days'))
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
            PERFORM notify_booking(b, 'customer', 'did_it_happen');
            PERFORM notify_booking(b, 'professional', 'did_it_happen');
          ELSIF now() >= booking_ask_at(b.booking_date, b.start_time, b.end_time) + interval '3 days'
             AND EXISTS (SELECT 1 FROM booking_steps WHERE booking_id = b.id AND step = 'did_it_happen' AND done_at < now() - interval '2 days')
             AND booking_step(b.id, 'did_it_happen_again') THEN
            PERFORM notify_booking(b, 'customer', 'did_it_happen');
          END IF;
        END IF;

      ELSIF b.status = 'completed' AND awake AND b.customer_happened IS NOT FALSE
         AND b.completed_at < now() - interval '3 days'
         AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.customer_id = b.customer_id
                         AND r.professional_id = b.professional_id AND r.deleted_at IS NULL) THEN
        IF booking_step(b.id, 'review_reminder') THEN
          PERFORM notify_booking(b, 'customer', 'review_reminder');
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
