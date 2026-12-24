-- =============================================================
-- 024_booking_answers.sql
-- =============================================================
-- What happens after a booking request is sent:
--   1. A professional can decline. "declined" and "no_show" were not
--      allowed statuses, so the Decline button did nothing.
--   2. The customer gets a notification inside the site for every
--      answer. It is written by the database: the professional may not
--      read the customer's account or write to their notifications.
--      If the customer cancels, the professional is told instead.
--   3. After a refusal, similar_professionals() finds others of the
--      same category nearby, those free at the same time first.
--   4. While the site is a demo, nobody answers for the made-up
--      profiles. try_booking_answer() lets a customer play the answer
--      on their OWN booking, only for profiles without a real person.
--
-- Written for the live schema, where bookings.status is text; 001
-- makes it an enum. No data is changed. Safe to run again.
-- =============================================================

-- ── 1. Statuses ───────────────────────────────────────────────
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_status_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_status_check
  CHECK (status IN ('pending', 'confirmed', 'completed', 'declined', 'cancelled', 'no_show'));

-- ── 2. Notifications for answers and cancellations ────────────
CREATE OR REPLACE FUNCTION public.notify_on_booking_answer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  customer customers%ROWTYPE;
  pro      professionals%ROWTYPE;
  pro_name text;
  en       boolean;
  moment   text;
  receiver uuid;
  n_title  text;
  n_body   text;
  n_link   text := '/my-bookings';
BEGIN
  SELECT * INTO customer FROM customers     WHERE id = NEW.customer_id;
  SELECT * INTO pro      FROM professionals WHERE id = NEW.professional_id;
  pro_name := trim(concat_ws(' ', pro.first_name, pro.last_name));
  en       := coalesce(customer.language, 'el') = 'en';
  receiver := customer.user_id;
  moment   := to_char(NEW.booking_date, 'DD/MM/YYYY')
              || CASE WHEN NEW.start_time IS NULL THEN ''
                      WHEN en THEN ' at ' ELSE ' στις ' END
              || coalesce(to_char(NEW.start_time, 'HH24:MI'), '');

  IF NEW.status = 'confirmed' THEN
    n_title := CASE WHEN en THEN 'Your booking is confirmed' ELSE 'Το ραντεβού σου επιβεβαιώθηκε' END;
    n_body  := pro_name || ', ' || moment;
  ELSIF NEW.status = 'declined'
     OR (NEW.status = 'cancelled' AND NEW.cancelled_by IS DISTINCT FROM 'customer') THEN
    n_title := pro_name || CASE WHEN en THEN ' is not available' ELSE ': δεν υπάρχει διαθεσιμότητα' END;
    n_body  := moment || CASE WHEN en THEN '. See who else can help you nearby.'
                                      ELSE '. Δες ποιος άλλος μπορεί στην περιοχή σου.' END;
  ELSIF NEW.status = 'completed' THEN
    n_title := CASE WHEN en THEN 'How did it go?' ELSE 'Πώς πήγε η συνεργασία;' END;
    n_body  := CASE WHEN en THEN 'Write a review for ' ELSE 'Γράψε μια κριτική: ' END || pro_name;
  ELSIF NEW.status = 'cancelled' THEN
    -- Cancelled by the customer: tell the professional
    receiver := pro.user_id;
    n_link   := '/dashboard?tab=bookings';
    n_title  := 'Ο πελάτης ακύρωσε το ραντεβού';
    n_body   := concat_ws(', ', nullif(trim(coalesce(NEW.customer_name, customer.display_name)), ''),
                  to_char(NEW.booking_date, 'DD/MM/YYYY')
                  || coalesce(' στις ' || to_char(NEW.start_time, 'HH24:MI'), ''));
  ELSE
    RETURN NULL;
  END IF;

  IF receiver IS NOT NULL THEN
    INSERT INTO notifications (user_id, title, body, link, channel)
    VALUES (receiver, n_title, n_body, n_link, 'inbox');
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.notify_on_booking_answer() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_on_booking_answer ON public.bookings;
CREATE TRIGGER trg_notify_on_booking_answer AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.notify_on_booking_answer();

-- ── 3. Who else could do it ───────────────────────────────────
-- Up to 3 professionals of the same category: first those within 30 km
-- (or in the same city when there are no coordinates), then up to 100 km.
-- In each group those who are free come first. is_free is true only when
-- their calendar says so; without a calendar we do not guess.
-- Answers only for the caller's own booking.
CREATE OR REPLACE FUNCTION public.similar_professionals(p_booking_id uuid)
RETURNS TABLE (id uuid, slug text, first_name text, last_name text, avatar_url text,
               city text, rating numeric, review_count integer, distance_km integer, is_free boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  WITH asked AS (
    SELECT b.booking_date, b.start_time, b.end_time, p.id AS pro_id, p.category_id, p.city, p.lat, p.lng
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
  )
  SELECT n.id, n.slug, n.first_name, n.last_name, n.avatar_url, n.city,
         n.rating::numeric, n.review_count::integer, round(n.km)::integer,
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
  ORDER BY (n.km IS NULL OR n.km <= 30) DESC, is_free DESC, n.km NULLS LAST, n.rating DESC NULLS LAST, n.id
  LIMIT 3;
$$;
REVOKE EXECUTE ON FUNCTION public.similar_professionals(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.similar_professionals(uuid) TO authenticated;

-- ── 4. Demo: play the professional's answer ───────────────────
-- Returns true when the booking was answered. Never touches a booking
-- of someone else, an answered one, or one sent to a real person.
CREATE OR REPLACE FUNCTION public.try_booking_answer(p_booking_id uuid, p_accept boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE bookings b
  SET status       = CASE WHEN p_accept THEN 'confirmed' ELSE 'declined' END,
      confirmed_at = CASE WHEN p_accept THEN now() END
  FROM customers c, professionals p
  WHERE b.id = p_booking_id AND b.status = 'pending' AND b.deleted_at IS NULL
    AND c.id = b.customer_id     AND c.user_id = auth.uid()
    AND p.id = b.professional_id AND (p.user_id IS NULL OR p.id::text LIKE 'd0000000-%');
  RETURN FOUND;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.try_booking_answer(uuid, boolean) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.try_booking_answer(uuid, boolean) TO authenticated;
