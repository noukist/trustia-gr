-- =============================================================
-- 180_booking_per_trade.sql
-- =============================================================
-- The phone for everybody, bookings only where we choose.
--
--   categories.online_booking   the switch of a trade, in the admin
--                               ("Δέχεται online ραντεβού"). Off for all.
--
-- A professional takes new bookings on the site when ONE of their trades is
-- on and they chose a way of booking themselves. What they chose stays in
-- professionals.booking_mode, so a switch brings it back as it was.
-- A booking that exists goes on to its end: answers, another time, reminders
-- and reviews do not look at the switch.
--
-- 1. The switch        2. No new request where it is off (also not through
-- "send to another")   3. Similar professionals (as in 133 and 160) 4. The search (as in 170)
--
-- RELEASE: right before the merge. Between the two the older site still shows
-- the booking button, and a request is refused with a message.
-- BACK: UPDATE categories SET online_booking = true;
-- Needs 160 and 170. Safe to run again.
-- =============================================================

-- ── 1. The switch ─────────────────────────────────────────────
-- Who may change it: whoever may change the category (028). Everybody reads it, like the name
ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS online_booking boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.takes_online_booking(p_trades text[])
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.categories c WHERE c.id = ANY (p_trades) AND c.online_booking AND c.deleted_at IS NULL);
$$;
REVOKE EXECUTE ON FUNCTION public.takes_online_booking(text[]) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.takes_online_booking(text[]) TO anon, authenticated, service_role;

-- ── 2. No new request ─────────────────────────────────────────
-- A signed-in person, by any road: the form, a request made by hand, "send to another"
CREATE OR REPLACE FUNCTION private.refuse_without_booking()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.professionals p WHERE p.id = NEW.professional_id AND public.takes_online_booking(p.category_ids)) THEN
    RAISE EXCEPTION 'not_bookable';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.refuse_without_booking() FROM PUBLIC, anon, authenticated;
-- By name after trg_check_new_booking, so "your own profile" is still the first answer
DROP TRIGGER IF EXISTS trg_check_trade_books ON public.bookings;
CREATE TRIGGER trg_check_trade_books BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION private.refuse_without_booking();

-- ── 3. Similar professionals ──────────────────────────────────
-- Word for word as in 133 with the changes of 160 (several trades), plus takes_online_booking: they are shown, with the phone only
CREATE OR REPLACE FUNCTION public.similar_professionals(p_booking_id uuid)
RETURNS TABLE (id uuid, slug text, first_name text, last_name text, avatar_url text,
               city text, rating numeric, review_count integer, distance_km integer, is_free boolean, can_send boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  WITH asked AS (
    SELECT b.booking_date, b.start_time, b.end_time, coalesce(b.repeat_of, b.id) AS root,
           p.id AS pro_id, coalesce(b.category_id, p.category_id) AS category_id, p.city, p.lat, p.lng,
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
    JOIN professionals p ON a.category_id = ANY (p.category_ids) AND p.id <> a.pro_id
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
         (m.booking_enabled IS TRUE AND public.takes_online_booking(m.category_ids) AND (m.booking_mode = 'date' OR (m.is_free AND m.from_time IS NOT NULL))) AS can_send
  FROM marked m
  ORDER BY (m.km IS NULL OR m.km <= 30) DESC, m.is_free DESC, m.km NULLS LAST, m.rating DESC NULLS LAST, m.id
  LIMIT 3;
$$;
REVOKE EXECUTE ON FUNCTION public.similar_professionals(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.similar_professionals(uuid) TO authenticated;

-- ── 4. The search ─────────────────────────────────────────────
-- Word for word as in 170, plus "online"
CREATE OR REPLACE FUNCTION public.search_professionals(
  p_category     text    DEFAULT NULL,  -- the trade that was chosen
  p_name         text    DEFAULT NULL,  -- typed text: matches the names of services
  p_trade        text    DEFAULT NULL,  -- the trade that the same text certainly means: lists all of it too
  p_km           float8  DEFAULT NULL,  -- radius around the place. NULL: any distance, or no place
  p_picked_km    boolean DEFAULT false, -- the customer chose the radius: whoever is outside is left out
  p_lat          float8  DEFAULT NULL,
  p_lng          float8  DEFAULT NULL,
  p_areas        text[]  DEFAULT '{}',  -- ids of the place, for those who said where they go
  p_village      text    DEFAULT NULL,  -- the place is this village, outside our list of areas
  p_cities       text[]  DEFAULT '{}',  -- ways to write the place, for when either side has no coordinates
  p_min_rating   numeric DEFAULT NULL,
  p_mode         text    DEFAULT NULL,
  p_with_reviews boolean DEFAULT false,
  p_open_today   boolean DEFAULT false,
  p_sort         text    DEFAULT 'reviews', -- reviews (our own order), rating, price, nearest
  p_page         integer DEFAULT 1,     -- a page that does not exist gives the nearest one that does
  p_per_page     integer DEFAULT 12     -- from 1 to 50, whatever is asked
) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = '' AS $$
WITH
clock AS (SELECT now() AT TIME ZONE 'Europe/Athens' AS here),
rules AS (
  SELECT
    -- How far outside their areas somebody still comes up. As nearLimit(): 10 when it cannot be read, at most 60
    least(60, coalesce((SELECT substring(s.value #>> '{}' FROM '^\s*([0-9]+(?:\.[0-9]+)?)')::float8
      FROM public.platform_settings s WHERE s.key = 'near_areas_km'), 10)) AS near_km,
    -- Every how many places one belongs to a new member. Under 2: none
    coalesce((SELECT CASE WHEN jsonb_typeof(s.value) = 'number' THEN (s.value #>> '{}')::numeric END
      FROM public.platform_settings s WHERE s.key = 'new_member_every'), 5) AS every,
    -- Our own order, not one that the visitor asked for
    p_sort NOT IN ('price', 'rating') AND NOT (p_sort = 'nearest' AND p_lat IS NOT NULL) AS own_order,
    -- Anybody can call this directly: 0 would divide by zero, a huge number would send everybody at once
    least(greatest(p_per_page, 1), 50) AS per_page
),
-- The trades that take bookings on the site (180). Nobody else counts as having a calendar
online AS (SELECT coalesce(array_agg(c.id::text), '{}') AS ids FROM public.categories c WHERE c.online_booking AND c.deleted_at IS NULL),
-- Whose free or paid period is over
expired AS (SELECT e.id FROM public.expired_professional_ids() AS e(id)),
-- Who offers a service with this name. "%" and "_" are letters here, not wildcards
named AS (
  SELECT s.professional_id FROM public.professional_services s
  WHERE p_name IS NOT NULL AND s.active
    AND (s.name_el ILIKE '%' || replace(replace(replace(p_name, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      OR s.name_en ILIKE '%' || replace(replace(replace(p_name, '\', '\\'), '%', '\%'), '_', '\_') || '%')
),
-- What one can choose near the place, and how far it is. MATERIALIZED: measured once per area,
-- not once for every area that somebody chose
close_areas AS MATERIALIZED (
  SELECT a.id, d.km FROM public.service_areas a CROSS JOIN rules
  CROSS JOIN LATERAL (SELECT public.km_between(p_lat, p_lng, a.lat::float8, a.lng::float8) AS km) d
  WHERE p_km IS NOT NULL AND p_lat IS NOT NULL AND rules.near_km > 0 AND d.km <= rules.near_km
),
-- Working hours left today, for those with an online calendar (lib/open-today.ts)
open_now AS (
  SELECT w.professional_id FROM public.availability_slots w, clock
  WHERE NOT w.is_blocked AND w.day_of_week = extract(dow FROM clock.here) AND w.end_time > clock.here::time
    AND NOT EXISTS (SELECT 1 FROM public.availability_slots b
      WHERE b.professional_id = w.professional_id AND b.is_blocked AND b.blocked_date = clock.here::date)
),
-- MATERIALIZED and OFFSET 0: the distance is worked out once for each person, not at every mention
fits AS MATERIALIZED (
  SELECT p.id, p.rating, p.review_count, p.list_score, p.created_at, CASE WHEN p_sort = 'price' THEN public.first_number(p.price_text) END AS price, d.km,
         coalesce(CASE WHEN d.km IS NOT NULL THEN d.km <= p_km ELSE p.city = ANY (p_cities) END, false) AS inside,
         c.has_chosen, c.serves, c.village, c.near_km, c.near_id,
         p.booking_mode = 'full' AND p.category_ids && online.ids AND p.id IN (SELECT o.professional_id FROM open_now o) AS open_today
  FROM public.professionals p
  CROSS JOIN clock
  CROSS JOIN online
  CROSS JOIN LATERAL (SELECT CASE WHEN p_lat IS NOT NULL AND p_lng IS NOT NULL AND p.lat IS NOT NULL AND p.lng IS NOT NULL
    THEN public.km_between(p_lat, p_lng, p.lat::float8, p.lng::float8) END AS km OFFSET 0) d
  -- What they chose themselves: is it the place, and which is the closest to it. Looked up person by person:
  -- as a list of everybody it was added up again for each one (5 seconds with 10,000 people)
  CROSS JOIN LATERAL (
    SELECT count(*) > 0 AS has_chosen,
           CASE WHEN cardinality(p_areas) > 0 THEN bool_or(a.area_id = ANY (p_areas)) END AS serves, -- NULL: no answer
           coalesce(bool_or(a.area_id = p_village), false) AS village,
           min(n.km) AS near_km, (array_agg(n.id ORDER BY n.km, n.id) FILTER (WHERE n.id IS NOT NULL))[1] AS near_id
    FROM public.professional_areas a LEFT JOIN close_areas n ON n.id = a.area_id
    WHERE a.professional_id = p.id AND (p_km IS NOT NULL OR p_village IS NOT NULL)
  ) c
  WHERE p.status = 'active' AND p.profile_complete AND p.deleted_at IS NULL
    AND p.id NOT IN (SELECT e.id FROM expired e WHERE e.id IS NOT NULL)
    AND (p_category IS NULL OR p.category_ids @> ARRAY[p_category])
    AND (p_name IS NULL OR p.category_ids @> ARRAY[p_trade] OR p.id IN (SELECT n.professional_id FROM named n))
    AND (p_min_rating IS NULL OR p.rating >= p_min_rating)
    AND (p_mode IS NULL OR CASE WHEN p.category_ids && online.ids THEN p.booking_mode ELSE 'contact' END = p_mode)
    AND (NOT p_with_reviews OR p.review_count > 0)
    AND NOT coalesce(clock.here::date BETWEEN p.vacation_start AND p.vacation_end, false)
),
-- Who comes up for the place, as in lib/nearby.ts. NULL: nobody asked for a place, or they do not
judged AS (
  SELECT f.*, CASE
    WHEN p_km IS NULL THEN 'here'
    -- They chose it, or nothing they chose answers it: then their base does. A distance picked by the customer always counts
    WHEN f.serves OR (f.serves IS NULL AND (NOT f.has_chosen OR p_lat IS NULL))
      THEN CASE WHEN f.inside THEN 'here' WHEN f.serves AND NOT p_picked_km THEN 'comes' END
    -- They chose other places: do they go close to this one?
    WHEN p_picked_km AND NOT f.inside THEN NULL
    -- Nobody could choose a place outside our list, so there the base counts as well
    WHEN (p_village IS NOT NULL OR cardinality(p_areas) = 0) AND f.km <= rules.near_km THEN 'here'
    WHEN f.near_km IS NOT NULL THEN 'near'
  END AS how
  FROM fits f CROSS JOIN rules
),
ranked AS (
  SELECT j.*,
         -- Whoever only goes close is a group of their own, except in a village outside our list
         j.how = 'near' AND p_village IS NULL AS apart,
         -- Takes one of the places for new members (lib/new-members.ts)
         rules.own_order AND rules.every >= 2 AND p_village IS NULL AND j.how <> 'near'
           AND coalesce(j.review_count, 0) = 0 AND j.created_at >= now() - interval '183 days' AS fresh,
         row_number() OVER (ORDER BY
           p_village IS NOT NULL AND j.village DESC, -- those who chose the village itself
           CASE WHEN p_sort = 'price' THEN j.price END NULLS LAST,
           CASE WHEN p_sort = 'nearest' THEN CASE WHEN j.how = 'near' THEN j.near_km ELSE j.km END END NULLS LAST,
           CASE WHEN p_sort = 'rating' THEN j.rating ELSE j.list_score END DESC,
           CASE WHEN p_sort <> 'rating' THEN j.review_count END DESC,
           j.id) AS rank
  FROM judged j CROSS JOIN rules
  WHERE j.how IS NOT NULL AND (NOT p_open_today OR j.open_today)
),
counted AS (
  SELECT r.*,
         row_number() OVER (PARTITION BY r.apart, r.fresh ORDER BY
           CASE WHEN r.apart THEN r.near_km WHEN r.fresh THEN r.km END NULLS LAST,
           CASE WHEN r.fresh THEN r.created_at END DESC NULLS LAST,
           r.rank) AS n,
         count(*) FILTER (WHERE r.fresh) OVER () AS all_fresh,
         count(*) FILTER (WHERE NOT r.fresh AND NOT r.apart) OVER () AS all_others
  FROM ranked r
),
found AS (
  SELECT c.*, count(*) OVER () AS total,
         count(*) FILTER (WHERE NOT public.is_demo_professional(c.id)) OVER () AS total_real,
         CASE
           WHEN c.apart THEN c.all_fresh + c.all_others + c.n
           -- The n-th new member gets place n × every, while there are others to stand between
           WHEN c.fresh THEN CASE WHEN c.all_others > c.n * (rules.every - 1) THEN c.n * rules.every ELSE c.all_others + c.n END
           WHEN c.all_fresh = 0 THEN c.n
           ELSE c.n + least(c.all_fresh, floor((c.n - 1) / (rules.every - 1)))
         END AS place
  FROM counted c CROSS JOIN rules
  WHERE NOT c.apart OR c.all_fresh + c.all_others < 3 -- ENOUGH in lib/nearby.ts
),
shown AS (
  SELECT f.* FROM found f CROSS JOIN rules
  WHERE ceil(f.place / rules.per_page) = least(greatest(p_page, 1), ceil(f.total::numeric / rules.per_page))
)
SELECT jsonb_build_object(
  'total', coalesce((SELECT f.total FROM found f LIMIT 1), 0),
  'total_real', coalesce((SELECT f.total_real FROM found f LIMIT 1), 0), -- without the demo profiles
  -- Has the admin added the village, so that professionals can choose it?
  'village_known', p_village IS NOT NULL AND EXISTS (SELECT 1 FROM public.service_areas a WHERE a.id = p_village),
  'people', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', p.id, 'slug', p.slug, 'first_name', p.first_name, 'last_name', p.last_name, 'avatar_url', p.avatar_url,
      'category_id', p.category_id, 'category_ids', p.category_ids, 'tier', p.tier, 'city', p.city, 'lat', p.lat, 'lng', p.lng,
      'rating', p.rating, 'review_count', p.review_count, 'created_at', p.created_at, 'price_text', p.price_text,
      'booking_mode', CASE WHEN public.takes_online_booking(p.category_ids) THEN p.booking_mode ELSE 'contact' END, 'booking_enabled', p.booking_enabled,
      'review_facts', (SELECT to_jsonb(r) - 'professional_id' FROM public.review_facts r WHERE r.professional_id = p.id),
      'distance_km', s.km, 'open_today', s.open_today, 'comes_here', s.how = 'comes',
      'near_id', CASE WHEN s.how = 'near' THEN s.near_id END, 'near_km', CASE WHEN s.how = 'near' THEN s.near_km END
    ) ORDER BY s.place)
    FROM shown s JOIN public.professionals p ON p.id = s.id), '[]'::jsonb))
$$;
