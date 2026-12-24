-- =============================================================
-- 170_search_professionals.sql: the search, answered by the database
-- =============================================================
-- Until now the site read every professional who might fit, with every
-- matching service, and threw away all but 12. This returns the 12 and
-- how many there are. The results and their order stay the same.
--
-- WHO DECIDES WHAT
--   The site  understands words and places (lib/search-words.ts,
--             lib/nearby.ts, lib/places.ts) and sends plain values.
--   This      filters, sorts and counts, by the rules written in
--             lib/nearby.ts (who comes up for a place), lib/new-members.ts
--             (every fifth place) and 152 (the order).
--             tests/copy/29-search-in-database.spec.ts holds them together.
--
-- It runs with the rights of the visitor (no SECURITY DEFINER), so the
-- access rules of the tables hold. No phone and no email in the answer.
--
-- NEEDS 071, 085, 120, 121, 125, 150, 152, 160. Run it before the site that uses
-- it. Changes no table and no row. Safe to run twice.
-- Back: DROP FUNCTION public.search_professionals, public.professional_cities,
--       public.first_number, public.km_between;
-- =============================================================

-- "Από 30€/ώρα" → 30. The first number of the text, as the site read it (parsePrice)
CREATE OR REPLACE FUNCTION public.first_number(p_text text)
RETURNS numeric LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = '' AS $$
  SELECT substring(p_text FROM '[0-9]+(?:\.[0-9]+)?')::numeric
$$;

-- Kilometres between two points (haversine), the same formula as kmBetween() in lib/location.ts
CREATE OR REPLACE FUNCTION public.km_between(a_lat float8, a_lng float8, b_lat float8, b_lng float8)
RETURNS float8 LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = '' AS $$
  SELECT 12742 * asin(sqrt(least(1,
    sin(radians(b_lat - a_lat) / 2) ^ 2
    + cos(radians(a_lat)) * cos(radians(b_lat)) * sin(radians(b_lng - a_lng) / 2) ^ 2)))
$$;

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
         p.booking_mode = 'full' AND p.id IN (SELECT o.professional_id FROM open_now o) AS open_today
  FROM public.professionals p
  CROSS JOIN clock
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
    AND (p_mode IS NULL OR p.booking_mode = p_mode)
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
      'booking_mode', p.booking_mode, 'booking_enabled', p.booking_enabled,
      'review_facts', (SELECT to_jsonb(r) - 'professional_id' FROM public.review_facts r WHERE r.professional_id = p.id),
      'distance_km', s.km, 'open_today', s.open_today, 'comes_here', s.how = 'comes',
      'near_id', CASE WHEN s.how = 'near' THEN s.near_id END, 'near_km', CASE WHEN s.how = 'near' THEN s.near_km END
    ) ORDER BY s.place)
    FROM shown s JOIN public.professionals p ON p.id = s.id), '[]'::jsonb))
$$;

-- Every search asks whose period is over. The days of grace were read again for each subscription
-- (0.06 seconds with 10,000); now once. Otherwise word for word as in 125: after a change there, change it here
CREATE OR REPLACE FUNCTION public.expired_professional_ids()
RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH grace AS MATERIALIZED (SELECT now() - make_interval(days => private.setting_int('grace_period_days', 7)) AS since),
  over AS (
    SELECT s.professional_id AS id FROM subscriptions s
    WHERE s.deleted_at IS NULL AND s.professional_id IS NOT NULL
    GROUP BY s.professional_id
    HAVING max(s.ends_at) < (SELECT g.since FROM grace g))
  SELECT o.id FROM over o
  WHERE NOT EXISTS (SELECT 1 FROM private.member_deals d WHERE d.professional_id = o.id AND d.kind = 'free'
          AND least(coalesce(d.ends_at, 'infinity'), coalesce(d.ended_at, 'infinity')) >= (SELECT g.since FROM grace g))
    AND NOT EXISTS (SELECT 1 FROM private.member_terms t WHERE t.professional_id = o.id AND t.on_time_until > now());
$$;

-- The ways people wrote their city. The site picks those that mean the searched place: only it knows
-- every spelling. With coordinates for the place, only people without their own are compared by name.
CREATE OR REPLACE FUNCTION public.professional_cities(p_without_point boolean DEFAULT false)
RETURNS text[] LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE(array_agg(DISTINCT p.city), '{}') FROM public.professionals p
  WHERE p.status = 'active' AND p.profile_complete AND p.deleted_at IS NULL AND p.city IS NOT NULL
    AND (NOT p_without_point OR p.lat IS NULL OR p.lng IS NULL)
$$;

REVOKE EXECUTE ON FUNCTION public.search_professionals, public.professional_cities, public.first_number, public.km_between FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_professionals, public.professional_cities, public.first_number, public.km_between TO anon, authenticated, service_role;
