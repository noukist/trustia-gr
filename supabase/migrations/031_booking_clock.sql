-- =============================================================
-- 031_booking_clock.sql
-- =============================================================
-- No booking is left hanging. At every moment both sides can see what
-- happened, whose turn it is and until when.
--
--   pending ──accept──▶ confirmed ──happened──▶ completed ──▶ review
--      │                    │                       ▲
--      ├─decline─▶ declined ├─cancel─▶ cancelled    │ the customer may
--      ├─cancel──▶ cancelled└─not happened─▶ no_show┘ still say "it did"
--      └─(deadline)─▶ expired
--
--   1. New columns, the status "expired", and booking_steps
--   2. A deadline that fits the appointment, not always 48 hours
--   3. booking_action(): the ONLY way the site changes a booking
--      and check_new_booking(): what a new request must look like
--   4. send_to_another(): the same request to someone else, one press
--   5. All texts of booking notifications in one function
--   6. The clock: every 5 minutes it reminds, asks and closes
--
-- "no_show" now means "it did not happen", whoever was missing.
-- Made-up customers of the demo data (user id d0000000-…) are left out
-- of the clock: nobody reads their notifications.
--
-- Written for the live schema, where bookings.status is text. The site
-- of before keeps working after this file. Safe to run again.
-- =============================================================

-- ── 1. What we remember ───────────────────────────────────────
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_status_check
  CHECK (status IN ('pending', 'confirmed', 'completed', 'declined', 'cancelled', 'no_show', 'expired'));

ALTER TABLE public.bookings
  -- What each side answered to "did it happen?". Empty = no answer yet
  ADD COLUMN IF NOT EXISTS customer_happened        boolean,
  ADD COLUMN IF NOT EXISTS customer_happened_at     timestamptz,
  ADD COLUMN IF NOT EXISTS professional_happened    boolean,
  ADD COLUMN IF NOT EXISTS professional_happened_at timestamptz,
  -- The first booking of a request that was then sent to others too
  ADD COLUMN IF NOT EXISTS repeat_of uuid REFERENCES public.bookings(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_repeat_of ON public.bookings (repeat_of) WHERE repeat_of IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bookings_open ON public.bookings (status) WHERE status IN ('pending', 'confirmed', 'completed');

-- One row per reminder already sent. The primary key is what makes the
-- clock safe to run twice: the second time the row is there, so nothing
-- is sent again ("idempotent").
CREATE TABLE IF NOT EXISTS public.booking_steps (
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  step       text NOT NULL,
  done_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (booking_id, step)
);
ALTER TABLE public.booking_steps ENABLE ROW LEVEL SECURITY;  -- no policy: only the database itself
REVOKE ALL ON public.booking_steps FROM anon, authenticated;

-- ── 2. Times ──────────────────────────────────────────────────
-- Until when "cancel" makes sense. Without an hour: the whole day.
CREATE OR REPLACE FUNCTION public.booking_starts(p_date date, p_start time)
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT (p_date + coalesce(p_start, time '23:59')) AT TIME ZONE 'Europe/Athens';
$$;
-- When to ask "did it happen?": two hours after the end, or 20:00
CREATE OR REPLACE FUNCTION public.booking_ask_at(p_date date, p_start time, p_end time)
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT (p_date + coalesce(p_end, p_start, time '18:00')) AT TIME ZONE 'Europe/Athens' + interval '2 hours';
$$;

UPDATE public.platform_settings SET value = '24'::jsonb, updated_at = now()
  WHERE key = 'response_deadline_hours' AND value = '48'::jsonb;

-- 24 hours to answer (platform_settings), or less when the appointment
-- is close: until an hour before it, but always at least an hour.
CREATE OR REPLACE FUNCTION public.set_booking_response_deadline()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  hours  numeric := coalesce((SELECT (value #>> '{}')::numeric FROM platform_settings WHERE key = 'response_deadline_hours'), 24);
  starts timestamptz := booking_starts(NEW.booking_date, NEW.start_time);
BEGIN
  -- "Tomorrow", without an hour, may mean tomorrow morning
  IF NEW.start_time IS NULL AND NEW.booking_date > (now() AT TIME ZONE 'Europe/Athens')::date THEN
    starts := booking_starts(NEW.booking_date, time '10:00');
  END IF;
  NEW.response_deadline := least(
    now() + make_interval(mins => (hours * 60)::int),
    greatest(starts - interval '1 hour', now() + interval '1 hour'));
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_booking_response_deadline() FROM PUBLIC, anon, authenticated;

-- ── 3. Who may do what, and when ──────────────────────────────
-- Direct changes stay possible for the site of before, with the same
-- rules as booking_action(): nobody can cancel after the hour has passed
-- to avoid a review, or complete a job before its day.
CREATE OR REPLACE FUNCTION public.guard_booking_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  kept    bookings%ROWTYPE;
  started boolean;
  allowed boolean;
BEGIN
  IF NOT public.is_direct_user_write() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- A new request always starts unanswered; a "completed" one
    -- would allow a verified review without any job
    NEW.status       := 'pending';
    NEW.decline_reason := NULL;
    NEW.cancel_reason  := NULL;
    NEW.confirmed_at := NULL;
    NEW.completed_at := NULL;
    NEW.cancelled_at := NULL;
    NEW.cancelled_by := NULL;
    NEW.no_show      := false;
    NEW.deleted_at   := NULL;
    NEW.repeat_of    := NULL;
    NEW.customer_happened := NULL;     NEW.customer_happened_at := NULL;
    NEW.professional_happened := NULL; NEW.professional_happened_at := NULL;
    RETURN NEW;
  END IF;

  kept := OLD;
  kept.updated_at := NEW.updated_at;
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN kept;
  END IF;

  started := now() >= booking_starts(OLD.booking_date, OLD.start_time);
  kept.status := NEW.status;

  IF EXISTS (SELECT 1 FROM professionals p
             WHERE p.id = OLD.professional_id AND p.user_id = auth.uid()) THEN
    allowed := CASE OLD.status
      WHEN 'pending'   THEN NEW.status IN ('confirmed', 'declined')
      WHEN 'confirmed' THEN (NEW.status = 'cancelled' AND NOT started)
        OR (NEW.status = 'completed' AND OLD.booking_date <= (now() AT TIME ZONE 'Europe/Athens')::date)
      ELSE false END;
    kept.confirmed_at := CASE WHEN NEW.status = 'confirmed' THEN now() ELSE OLD.confirmed_at END;
    kept.completed_at := CASE WHEN NEW.status = 'completed' THEN now() ELSE OLD.completed_at END;
    IF NEW.status = 'completed' THEN
      kept.professional_happened := true; kept.professional_happened_at := now();
    ELSIF NEW.status = 'cancelled' THEN
      kept.cancelled_by := 'professional'; kept.cancelled_at := now();
    END IF;
  ELSE
    allowed := NEW.status = 'cancelled'
      AND (OLD.status = 'pending' OR (OLD.status = 'confirmed' AND NOT started));
    kept.cancelled_by := 'customer';
    kept.cancelled_at := now();
  END IF;

  IF NOT coalesce(allowed, false) THEN
    RAISE EXCEPTION 'this change of a booking is not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN kept;
END;
$$;

-- The booking forms write from the browser, and whoever writes from a
-- browser can write anything. So the day, the hours and the price are
-- checked here against what the professional has set. Services, length
-- and price are filled in from professional_services, not believed.
-- Errors the site knows: own_profile, not_bookable, past_time, too_far,
-- outside_hours, price_changed, too_long (and slot_taken from 022)
CREATE OR REPLACE FUNCTION public.check_new_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pro     professionals%ROWTYPE;
  today   date := (now() AT TIME ZONE 'Europe/Athens')::date;
  asked   integer;
  found_  integer;
  minutes integer;
  price   numeric;
BEGIN
  SELECT * INTO pro FROM professionals WHERE id = NEW.professional_id;
  IF pro.user_id = auth.uid() THEN RAISE EXCEPTION 'own_profile'; END IF;
  IF pro.id IS NULL OR pro.status IS DISTINCT FROM 'active' OR pro.deleted_at IS NOT NULL
     OR pro.booking_enabled IS NOT TRUE OR coalesce(pro.booking_mode, 'contact') NOT IN ('date', 'full')
     OR NEW.booking_mode IS DISTINCT FROM pro.booking_mode
     OR EXISTS (SELECT 1 FROM expired_professional_ids() e(pid) WHERE e.pid = pro.id) THEN
    RAISE EXCEPTION 'not_bookable';
  END IF;

  NEW.created_at := now();  -- the reminders count from here
  IF length(NEW.description) > 2000 OR length(NEW.address) > 300 OR length(NEW.customer_notes) > 2000
     OR length(NEW.customer_name) > 200 OR length(NEW.customer_phone) > 30 OR length(NEW.customer_email) > 320 THEN
    RAISE EXCEPTION 'too_long';
  END IF;

  IF NEW.booking_date < today OR now() >= booking_starts(NEW.booking_date, NEW.start_time) THEN RAISE EXCEPTION 'past_time'; END IF;
  IF NEW.booking_date > today + 365 THEN RAISE EXCEPTION 'too_far'; END IF;
  IF NEW.booking_date BETWEEN pro.vacation_start AND pro.vacation_end THEN RAISE EXCEPTION 'outside_hours'; END IF;

  IF pro.booking_mode = 'date' THEN
    -- Only a day: no hour, service or price was offered
    NEW.start_time := NULL; NEW.end_time := NULL; NEW.booking_time := NULL;
    NEW.services := NULL; NEW.total_price := NULL; NEW.total_duration := NULL; NEW.duration_minutes := NULL;
    RETURN NEW;
  END IF;

  -- ── Full calendar ──
  IF jsonb_typeof(NEW.services) IS DISTINCT FROM 'array' OR NEW.start_time IS NULL THEN RAISE EXCEPTION 'outside_hours'; END IF;
  asked := jsonb_array_length(NEW.services);
  IF asked NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'price_changed'; END IF;

  -- Each service once, by its id. The name stays in the language of the customer
  SELECT count(*), sum(s.duration_minutes), sum(s.price),
         jsonb_agg(jsonb_build_object('service_id', s.id, 'duration', s.duration_minutes, 'price', s.price,
           'name', CASE WHEN x.item ->> 'name' = s.name_en THEN s.name_en ELSE s.name_el END) ORDER BY x.n)
    INTO found_, minutes, price, NEW.services
  FROM jsonb_array_elements(NEW.services) WITH ORDINALITY x(item, n)
  JOIN professional_services s ON s.id::text = x.item ->> 'service_id'
   AND s.professional_id = pro.id AND s.active AND s.deleted_at IS NULL;
  IF found_ <> asked OR (SELECT count(DISTINCT v ->> 'service_id') FROM jsonb_array_elements(NEW.services) v) <> asked
     OR price IS DISTINCT FROM round(NEW.total_price, 2) THEN
    RAISE EXCEPTION 'price_changed';
  END IF;

  NEW.total_duration   := minutes;
  NEW.duration_minutes := minutes;
  NEW.booking_time     := NEW.start_time;
  NEW.end_time         := NEW.start_time + make_interval(mins => minutes);
  -- Past midnight the clock starts again, so the end would come first
  IF minutes >= 1440 OR NEW.end_time <= NEW.start_time
     OR NOT EXISTS (SELECT 1 FROM availability_slots a
                    WHERE a.professional_id = pro.id AND NOT coalesce(a.is_blocked, false)
                      AND a.day_of_week = extract(dow FROM NEW.booking_date)
                      AND a.start_time <= NEW.start_time AND a.end_time >= NEW.end_time)
     OR EXISTS (SELECT 1 FROM availability_slots a
                WHERE a.professional_id = pro.id AND a.is_blocked AND a.blocked_date = NEW.booking_date) THEN
    RAISE EXCEPTION 'outside_hours';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.check_new_booking() FROM PUBLIC, anon, authenticated;
-- WHEN: whoever writes through the site, admins too, but not our own
-- functions such as send_to_another(), which have their own checks.
-- By name it runs before trg_guard_columns and trg_refuse_taken_slot
DROP TRIGGER IF EXISTS trg_check_new_booking ON public.bookings;
CREATE TRIGGER trg_check_new_booking BEFORE INSERT ON public.bookings
  FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated'))
  EXECUTE FUNCTION public.check_new_booking();

-- The buttons of both sides. Returns the new status.
-- Errors the site knows: not_yours, changed_meanwhile, too_early, too_late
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

    -- The two disagree: a person should look at it. Shown with the reports.
    INSERT INTO reports (reporter_id, target_type, target_id, reason, details)
    SELECT auth.uid(), 'booking', n.id, 'did_it_happen',
           'Πελάτης: ' || CASE WHEN n.customer_happened THEN 'έγινε' ELSE 'δεν έγινε' END
           || ', επαγγελματίας: ' || CASE WHEN n.professional_happened THEN 'έγινε' ELSE 'δεν έγινε' END
    FROM bookings n
    WHERE n.id = b.id AND n.customer_happened <> n.professional_happened
      AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.target_type = 'booking' AND r.target_id = n.id);
  ELSE
    RAISE EXCEPTION 'unknown_action';
  END IF;

  RETURN (SELECT status FROM bookings WHERE id = b.id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.booking_action(uuid, text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.booking_action(uuid, text, text) TO authenticated;

-- The professional's phone, for the customer of an accepted appointment
CREATE OR REPLACE FUNCTION public.booking_phone(p_booking_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.phone FROM bookings b
  JOIN customers c     ON c.id = b.customer_id AND c.user_id = auth.uid()
  JOIN professionals p ON p.id = b.professional_id
  WHERE b.id = p_booking_id AND b.status = 'confirmed' AND b.deleted_at IS NULL;
$$;
REVOKE EXECUTE ON FUNCTION public.booking_phone(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.booking_phone(uuid) TO authenticated;

-- ── 4. The same request to someone else ───────────────────────
-- As in 024, and: leaves out those already asked, and says who can get
-- the request with one press (can_send). For the others, e.g. those who
-- take only phone calls, the site links to the profile.
DROP FUNCTION IF EXISTS public.similar_professionals(uuid);
CREATE FUNCTION public.similar_professionals(p_booking_id uuid)
RETURNS TABLE (id uuid, slug text, first_name text, last_name text, avatar_url text,
               city text, rating numeric, review_count integer, distance_km integer, is_free boolean, can_send boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  WITH asked AS (
    SELECT b.booking_date, b.start_time, b.end_time, coalesce(b.repeat_of, b.id) AS root,
           p.id AS pro_id, p.category_id, p.city, p.lat, p.lng
    FROM bookings b
    JOIN customers c     ON c.id = b.customer_id AND c.user_id = auth.uid()
    JOIN professionals p ON p.id = b.professional_id
    WHERE b.id = p_booking_id
  ),
  near AS (
    SELECT p.*, a.booking_date, a.start_time AS from_time, a.end_time AS to_time,
      6371 * 2 * asin(least(1, sqrt(
        power(sin(radians((p.lat - a.lat)::float8) / 2), 2)
        + cos(radians(a.lat::float8)) * cos(radians(p.lat::float8))
          * power(sin(radians((p.lng - a.lng)::float8) / 2), 2)))) AS km,
      p.city = a.city AS same_city
    FROM asked a
    JOIN professionals p ON p.category_id = a.category_id AND p.id <> a.pro_id
    WHERE p.status = 'active' AND p.profile_complete AND p.deleted_at IS NULL AND p.slug IS NOT NULL
      AND p.user_id IS DISTINCT FROM auth.uid()
      AND (p.vacation_start IS NULL OR p.vacation_end IS NULL
           OR a.booking_date NOT BETWEEN p.vacation_start AND p.vacation_end)
      AND NOT EXISTS (SELECT 1 FROM expired_professional_ids() e(pid) WHERE e.pid = p.id)
      AND NOT EXISTS (SELECT 1 FROM bookings o
                      WHERE o.professional_id = p.id AND (o.id = a.root OR o.repeat_of = a.root))
  ),
  marked AS (
    SELECT n.*,
         ( n.booking_mode = 'full' AND n.booking_enabled
           AND EXISTS (SELECT 1 FROM availability_slots s
                       WHERE s.professional_id = n.id AND NOT coalesce(s.is_blocked, false)
                         AND s.day_of_week = extract(dow FROM n.booking_date)
                         AND (n.from_time IS NULL OR (s.start_time <= n.from_time AND s.end_time >= n.to_time)))
           AND NOT EXISTS (SELECT 1 FROM availability_slots s
                           WHERE s.professional_id = n.id AND s.is_blocked AND s.blocked_date = n.booking_date)
           AND NOT EXISTS (SELECT 1 FROM busy_times(n.id, n.booking_date) t
                           WHERE t.start_time < n.to_time AND t.end_time > n.from_time)
         ) AS is_free
    FROM near n
    WHERE n.km <= 100 OR (n.km IS NULL AND n.same_city)
  )
  SELECT m.id, m.slug, m.first_name, m.last_name, m.avatar_url, m.city,
         m.rating::numeric, m.review_count::integer, round(m.km)::integer, m.is_free,
         (m.booking_enabled IS TRUE AND (m.booking_mode = 'date' OR (m.is_free AND m.from_time IS NOT NULL))) AS can_send
  FROM marked m
  ORDER BY (m.km IS NULL OR m.km <= 30) DESC, m.is_free DESC, m.km NULLS LAST, m.rating DESC NULLS LAST, m.id
  LIMIT 3;
$$;
REVOKE EXECUTE ON FUNCTION public.similar_professionals(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.similar_professionals(uuid) TO authenticated;

-- Copies day, hour, description and contact. Not services and price:
-- those belong to the first professional's list.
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
  -- Refused, unanswered, or waiting for more than half of the time
  IF NOT (b.status IN ('declined', 'expired')
          OR (b.status = 'cancelled' AND b.cancelled_by IS DISTINCT FROM 'customer')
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

-- ── 5. What we say ────────────────────────────────────────────
-- Every notification about a booking is written here, in the language of
-- the reader. It can appear on a locked phone: never a phone number, an
-- address or the description. Names stand without an article, because we
-- do not know whether it is "ο" or "η".
-- The emails write their own text per kind (template.ts of the function).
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
  END CASE;

  INSERT INTO notifications (user_id, title, body, link, channel, kind, booking_id)
  VALUES (receiver, n_title, n_body, '/bookings/' || b.id, 'inbox', p_kind, b.id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.notify_booking(public.bookings, text, text) FROM PUBLIC, anon, authenticated;

-- A new request (was in 027)
CREATE OR REPLACE FUNCTION public.notify_professional_on_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM notify_booking(NEW, 'professional', 'requested');
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.notify_professional_on_booking() FROM PUBLIC, anon, authenticated;

-- Every change of status (was in 027)
CREATE OR REPLACE FUNCTION public.notify_on_booking_answer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'confirmed' THEN
    PERFORM notify_booking(NEW, 'customer', 'confirmed');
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

-- ── 6. The clock ──────────────────────────────────────────────
-- Marks a step as done. False when it already was.
CREATE OR REPLACE FUNCTION public.booking_step(p_booking_id uuid, p_step text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH new AS (
    INSERT INTO booking_steps (booking_id, step) VALUES (p_booking_id, p_step)
    ON CONFLICT DO NOTHING RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM new);
$$;
REVOKE EXECUTE ON FUNCTION public.booking_step(uuid, text) FROM PUBLIC, anon, authenticated;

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
      IF b.status = 'pending' THEN
        time_left := b.response_deadline - b.created_at;
        IF coalesce(b.response_deadline, b.created_at + interval '24 hours') <= now() THEN
          UPDATE bookings SET status = 'expired' WHERE id = b.id;
        ELSIF awake AND now() >= b.created_at + time_left / 2 THEN
          -- With 24 hours to answer: after 12
          IF booking_step(b.id, 'half_time') THEN
            PERFORM notify_booking(b, 'professional', 'answer_reminder');
            PERFORM notify_booking(b, 'customer', 'no_answer_yet');
          END IF;
        ELSIF awake AND time_left >= interval '6 hours' AND now() >= b.created_at + time_left / 8 THEN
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

-- pg_net lets the database call a web address; free, part of Supabase
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_net') THEN
    CREATE EXTENSION IF NOT EXISTS pg_net;
  END IF;
END $$;

SELECT cron.schedule('booking-clock', '*/5 * * * *', 'SELECT public.run_booking_clock()');
