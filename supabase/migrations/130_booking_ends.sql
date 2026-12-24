-- =============================================================
-- 130_booking_ends.sql
-- =============================================================
-- Three holes that the test of every booking from start to finish found.
--   1. A request for "in half an hour" could be answered until AFTER its
--      own hour. Now it closes at the latest when the hour comes, and the
--      customer hears it then.
--   2. A banned professional could still accept requests and propose
--      times. Now they cannot; the request closes at its deadline, with
--      other professionals for the customer, as when nobody answers.
--   3. "Others nearby" stayed empty when a professional has no point on the
--      map, for example after deleting the account, although others work in
--      the same town. The rule for the same town was there but never ran.
--
-- Needs 031 and 041. The site needs no change. Safe to run again.
-- =============================================================

-- ── 1. The deadline ───────────────────────────────────────────
-- As in 031, plus: never later than the appointment itself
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
  -- An hour before the appointment; at least an hour to answer, if there is one
  NEW.response_deadline := least(
    now() + make_interval(mins => (hours * 60)::int),
    greatest(starts - interval '1 hour', least(now() + interval '1 hour', greatest(starts, now()))));
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_booking_response_deadline() FROM PUBLIC, anon, authenticated;

-- ── 2. A banned professional books nothing ────────────────────
CREATE OR REPLACE FUNCTION public.refuse_banned_professional()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM professionals WHERE id = NEW.professional_id AND status::text = 'banned') THEN
    RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; -- the site says: you cannot change this
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.refuse_banned_professional() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_refuse_banned ON public.bookings;
CREATE TRIGGER trg_refuse_banned BEFORE UPDATE ON public.bookings
  FOR EACH ROW WHEN ((OLD.status = 'pending' AND NEW.status = 'confirmed')
                  OR (NEW.proposed_by = 'professional' AND OLD.asked_at IS DISTINCT FROM NEW.asked_at))
  EXECUTE FUNCTION public.refuse_banned_professional();

-- ── 3. Others in the same town ────────────────────────────────
-- As in 031, except for the distance of somebody without a point on the map
CREATE OR REPLACE FUNCTION public.similar_professionals(p_booking_id uuid)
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
      -- least() ignores an empty value: without this test, a missing place
      -- would count as 20,000 km away and not as "unknown"
      CASE WHEN num_nulls(p.lat, p.lng, a.lat, a.lng) = 0 THEN
      6371 * 2 * asin(least(1, sqrt(
        power(sin(radians((p.lat - a.lat)::float8) / 2), 2)
        + cos(radians(a.lat::float8)) * cos(radians(p.lat::float8))
          * power(sin(radians((p.lng - a.lng)::float8) / 2), 2)))) END AS km,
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
