-- =============================================================
-- 097_search_professionals.sql: the search, answered by the database
-- =============================================================
-- Until now the site read every professional who might fit, with every
-- matching service, and threw away all but 24. This returns the 24 and
-- how many there are. The results and their order stay the same.
--
-- WHO DECIDES WHAT
--   The site  understands words and places (lib/search-words.ts,
--             lib/areas.ts, lib/places.ts) and sends plain values.
--   This      filters, sorts and counts.
--
-- It runs with the rights of the visitor (no SECURITY DEFINER), so the
-- access rules of the tables hold. No phone and no email in the answer.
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
  p_category     text    DEFAULT NULL,  -- the category that was chosen
  p_name         text    DEFAULT NULL,  -- typed text: matches the names of services
  p_trade        text    DEFAULT NULL,  -- the trade that the same text certainly means: lists all of it too
  p_km           float8  DEFAULT NULL,  -- radius around the place. NULL: any distance, or no place
  p_picked_km    boolean DEFAULT false, -- the customer chose the radius: whoever is outside is left out
  p_lat          float8  DEFAULT NULL,
  p_lng          float8  DEFAULT NULL,
  p_areas        text[]  DEFAULT '{}',  -- areas of the place, for those who said where they go
  p_cities       text[]  DEFAULT '{}',  -- ways to write the place, for when either side has no coordinates
  p_min_rating   numeric DEFAULT NULL,
  p_mode         text    DEFAULT NULL,
  p_with_reviews boolean DEFAULT false,
  p_open_today   boolean DEFAULT false,
  p_sort         text    DEFAULT 'reviews', -- reviews, rating, price, nearest
  p_page         integer DEFAULT 1,     -- a page that does not exist gives the nearest one that does
  p_per_page     integer DEFAULT 24
) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = '' AS $$
WITH
clock AS (SELECT now() AT TIME ZONE 'Europe/Athens' AS here, now() AT TIME ZONE 'UTC' AS utc),
-- Whose free or paid period is over
expired AS (SELECT e.id FROM public.expired_professional_ids() AS e(id)),
-- Who offers a service with this name. "%" and "_" are letters here, not wildcards
named AS (
  SELECT s.professional_id FROM public.professional_services s
  WHERE p_name IS NOT NULL AND s.active
    AND (s.name_el ILIKE '%' || replace(replace(replace(p_name, '\', '\\'), '%', '\%'), '_', '\_') || '%'
      OR s.name_en ILIKE '%' || replace(replace(replace(p_name, '\', '\\'), '%', '\%'), '_', '\_') || '%')
),
-- Who chose any area, and whether one of them is in the place
serving AS (
  SELECT a.professional_id, bool_or(a.area_id = ANY (p_areas)) AS here
  FROM public.professional_areas a WHERE p_km IS NOT NULL AND cardinality(p_areas) > 0
  GROUP BY a.professional_id
),
-- Working hours left today, for those with an online calendar (lib/open-today.ts)
open_now AS (
  SELECT DISTINCT w.professional_id FROM public.availability_slots w, clock
  WHERE NOT w.is_blocked AND w.day_of_week = extract(dow FROM clock.here) AND w.end_time > clock.here::time
    AND NOT EXISTS (SELECT 1 FROM public.availability_slots b
      WHERE b.professional_id = w.professional_id AND b.is_blocked AND b.blocked_date = clock.here::date)
),
fits AS (
  SELECT p.id, p.rating, p.review_count, public.first_number(p.price_text) AS price, d.km,
         CASE WHEN d.km IS NOT NULL THEN d.km <= p_km ELSE p.city = ANY (p_cities) END AS near,
         v.here AS serves, o.professional_id IS NOT NULL AND p.booking_mode = 'full' AS open_today
  FROM public.professionals p
  CROSS JOIN clock
  LEFT JOIN serving v ON v.professional_id = p.id
  LEFT JOIN open_now o ON o.professional_id = p.id
  CROSS JOIN LATERAL (SELECT CASE WHEN p_lat IS NOT NULL AND p_lng IS NOT NULL AND p.lat IS NOT NULL AND p.lng IS NOT NULL
    THEN public.km_between(p_lat, p_lng, p.lat::float8, p.lng::float8) END AS km) d
  WHERE p.status = 'active' AND p.profile_complete AND p.deleted_at IS NULL
    AND p.id NOT IN (SELECT e.id FROM expired e WHERE e.id IS NOT NULL)
    AND (p_category IS NULL OR p.category_id = p_category)
    AND (p_name IS NULL OR p.category_id = p_trade OR p.id IN (SELECT n.professional_id FROM named n))
    AND (p_min_rating IS NULL OR p.rating >= p_min_rating)
    AND (p_mode IS NULL OR p.booking_mode = p_mode)
    AND (NOT p_with_reviews OR p.review_count > 0)
    AND NOT COALESCE(clock.utc >= p.vacation_start AND clock.utc <= p.vacation_end, false)
),
found AS (
  SELECT f.*, count(*) OVER () AS total,
         row_number() OVER (ORDER BY
           CASE WHEN p_sort = 'price' THEN f.price END NULLS LAST,
           CASE WHEN p_sort = 'nearest' THEN f.km END NULLS LAST,
           CASE WHEN p_sort = 'rating' THEN f.rating ELSE f.review_count END DESC NULLS FIRST,
           f.id) AS place
  FROM fits f
  WHERE (NOT p_open_today OR f.open_today)
    -- The areas they chose decide. Without an answer from them, the distance of their base
    AND (p_km IS NULL OR (f.serves IS NOT FALSE AND (COALESCE(f.near, false) OR (COALESCE(f.serves, false) AND NOT p_picked_km))))
),
shown AS (
  SELECT f.* FROM found f
  WHERE (f.place - 1) / p_per_page = least(greatest(p_page, 1), greatest(ceil(f.total::numeric / p_per_page), 1)) - 1
)
SELECT jsonb_build_object(
  'total', COALESCE((SELECT f.total FROM found f LIMIT 1), 0),
  'people', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', p.id, 'slug', p.slug, 'first_name', p.first_name, 'last_name', p.last_name, 'avatar_url', p.avatar_url,
      'category_id', p.category_id, 'tier', p.tier, 'city', p.city, 'lat', p.lat, 'lng', p.lng,
      'rating', p.rating, 'review_count', p.review_count, 'price_text', p.price_text,
      'booking_mode', p.booking_mode, 'booking_enabled', p.booking_enabled,
      'distance_km', s.km, 'open_today', s.open_today,
      'comes_here', p_km IS NOT NULL AND NOT COALESCE(s.near, false)
    ) ORDER BY s.place)
    FROM shown s JOIN public.professionals p ON p.id = s.id), '[]'::jsonb))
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
