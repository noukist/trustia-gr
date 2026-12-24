-- =============================================================
-- 132_others_in_the_areas.sql: "others nearby" follow the chosen areas
-- =============================================================
-- Needs 120 (service_areas, areas_near) and 121 (bookings.area_id is a
-- place). Runs after 130, which writes the same function, and before 160,
-- which changes two lines of it for people with several trades. If 160 has
-- already run, run it once more after this one.
--
-- Until now similar_professionals() looked only at the distance of the
-- base. A professional from Πειραιάς who does not go to Κηφισιά was still
-- offered there. Now the rule is the one of the search (lib/areas.ts):
-- chosen areas decide, and without any the base does.
--
-- The function of 130 with that rule: same name, input and answer, so the
-- site works before and after. Changes no row. Safe to run twice.
-- Back: run section 3 of 130.
-- =============================================================

CREATE OR REPLACE FUNCTION public.similar_professionals(p_booking_id uuid)
RETURNS TABLE (id uuid, slug text, first_name text, last_name text, avatar_url text,
               city text, rating numeric, review_count integer, distance_km integer, is_free boolean, can_send boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  WITH asked AS (
    SELECT b.booking_date, b.start_time, b.end_time, coalesce(b.repeat_of, b.id) AS root,
           p.id AS pro_id, p.category_id, p.city, p.lat, p.lng,
           (SELECT s.id FROM service_areas s WHERE s.id = b.area_id) AS job_area
    FROM bookings b
    JOIN customers c     ON c.id = b.customer_id AND c.user_id = auth.uid()
    JOIN professionals p ON p.id = b.professional_id
    WHERE b.id = p_booking_id
  ),
  -- Where the job is, if the customer said so. Otherwise we know only who
  -- was asked first: the areas they chose, or the ones around their base
  place AS (
    SELECT a.job_area AS area_id FROM asked a WHERE a.job_area IS NOT NULL
    UNION
    SELECT pa.area_id FROM asked a JOIN professional_areas pa ON pa.professional_id = a.pro_id WHERE a.job_area IS NULL
    UNION
    SELECT n.area_id FROM asked a CROSS JOIN LATERAL areas_near(a.lat, a.lng) n(area_id)
    WHERE a.job_area IS NULL AND NOT EXISTS (SELECT 1 FROM professional_areas pa WHERE pa.professional_id = a.pro_id)
  ),
  near AS (
    SELECT p.*, a.booking_date, a.start_time AS from_time, a.end_time AS to_time,
      -- least() ignores an empty value: without this test, a missing place
      -- would count as 20,000 km away and not as "unknown" (130)
      CASE WHEN num_nulls(p.lat, p.lng, a.lat, a.lng) = 0 THEN
      6371 * 2 * asin(least(1, sqrt(
        power(sin(radians((p.lat - a.lat)::float8) / 2), 2)
        + cos(radians(a.lat::float8)) * cos(radians(p.lat::float8))
          * power(sin(radians((p.lng - a.lng)::float8) / 2), 2)))) END AS km,
      p.city = a.city AS same_city,
      -- true: chose an area there. false: chose others. NULL: chose none, or a place outside our list
      CASE WHEN EXISTS (SELECT 1 FROM place) AND EXISTS (SELECT 1 FROM professional_areas pa WHERE pa.professional_id = p.id)
           THEN EXISTS (SELECT 1 FROM professional_areas pa JOIN place USING (area_id) WHERE pa.professional_id = p.id) END AS serves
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
    WHERE coalesce(n.serves, n.km <= 100 OR (n.km IS NULL AND n.same_city))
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
