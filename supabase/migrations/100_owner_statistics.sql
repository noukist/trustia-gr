-- =============================================================
-- 100_owner_statistics.sql
-- =============================================================
-- Numbers for the owner of the site: admin page /admin?tab=stats.
-- How many search, open a profile, ask and get an answer; what is
-- asked for where nobody is; how fast professionals reply.
--
-- NO PERSON IS FOLLOWED. Searches, profile views and phones are kept
-- only as "how many, on that day, for that service and city". There is
-- no visitor id, no address, no text that somebody typed. So the steps
-- compare totals, never what one person did.
--
-- Needs 028 (rights) and 031 (bookings). Adds only. Safe to run again.
-- =============================================================

-- ── 1. Counts per day ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS private.stat_cities (
  id text PRIMARY KEY, name_el text NOT NULL, name_en text NOT NULL, lat float8 NOT NULL, lng float8 NOT NULL
);
-- The cities of the map on the home page
INSERT INTO private.stat_cities VALUES
  ('athens', 'Αθήνα', 'Athens', 37.9838, 23.7275),               ('thessaloniki', 'Θεσσαλονίκη', 'Thessaloniki', 40.6401, 22.9444),
  ('patras', 'Πάτρα', 'Patras', 38.2466, 21.7346),               ('heraklion', 'Ηράκλειο', 'Heraklion', 35.3387, 25.1442),
  ('larissa', 'Λάρισα', 'Larissa', 39.6390, 22.4191),            ('volos', 'Βόλος', 'Volos', 39.3622, 22.9420),
  ('ioannina', 'Ιωάννινα', 'Ioannina', 39.6650, 20.8537),        ('kavala', 'Καβάλα', 'Kavala', 40.9396, 24.4069),
  ('alexandroupoli', 'Αλεξανδρούπολη', 'Alexandroupoli', 40.8457, 25.8744), ('kozani', 'Κοζάνη', 'Kozani', 40.3007, 21.7887),
  ('lamia', 'Λαμία', 'Lamia', 38.8996, 22.4337),                 ('kalamata', 'Καλαμάτα', 'Kalamata', 37.0389, 22.1142),
  ('chania', 'Χανιά', 'Chania', 35.5138, 24.0180),               ('rhodes', 'Ρόδος', 'Rhodes', 36.4341, 28.2176),
  ('corfu', 'Κέρκυρα', 'Corfu', 39.6243, 19.9217),               ('mytilene', 'Μυτιλήνη', 'Mytilene', 39.1100, 26.5547),
  ('chios', 'Χίος', 'Chios', 38.3680, 26.1358),                  ('syros', 'Σύρος', 'Syros', 37.4415, 24.9423)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS private.daily_counts (
  day         date NOT NULL,
  -- search            a search with a service or a place
  -- search_none       … that found nobody at all
  -- search_none_real  … that found nobody, or only made-up profiles
  -- profile_view, phone
  what        text NOT NULL CHECK (what IN ('search', 'search_none', 'search_none_real', 'profile_view', 'phone')),
  category_id text NOT NULL DEFAULT '',   -- '' = none chosen
  city_id     text NOT NULL DEFAULT '',   -- '' = no place, 'other' = a place outside the list
  demo        boolean NOT NULL DEFAULT false,
  n           integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, what, category_id, city_id, demo)
);
ALTER TABLE private.stat_cities  ENABLE ROW LEVEL SECURITY; -- no rule: only the functions below
ALTER TABLE private.daily_counts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.stat_cities, private.daily_counts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.count_one(p_what text, p_category text, p_city text, p_demo boolean, p_times int DEFAULT 1)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO private.daily_counts AS c (day, what, category_id, city_id, demo, n)
  VALUES ((now() AT TIME ZONE 'Europe/Athens')::date, p_what, coalesce(p_category, ''), coalesce(p_city, ''), p_demo, p_times)
  ON CONFLICT (day, what, category_id, city_id, demo) DO UPDATE SET n = c.n + EXCLUDED.n;
$$;
REVOKE ALL ON FUNCTION private.count_one(text, text, text, boolean, int) FROM PUBLIC, anon, authenticated;

-- The nearest city of the list within 60 km (the radius of the search),
-- or the one with that name. The place itself is not kept.
CREATE OR REPLACE FUNCTION private.stat_city(p_place text, p_lat float8, p_lng float8)
RETURNS text
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN p_lat IS NULL AND coalesce(btrim(p_place), '') = '' THEN ''
    ELSE coalesce(
      (SELECT c.id FROM private.stat_cities c, LATERAL (SELECT 12742 * asin(sqrt(least(1, power(sin(radians(p_lat - c.lat) / 2), 2)
         + cos(radians(c.lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - c.lng) / 2), 2)))) AS km) d
       WHERE d.km <= 60 ORDER BY d.km LIMIT 1),
      (SELECT c.id FROM private.stat_cities c WHERE lower(btrim(split_part(p_place, ',', 1))) IN (lower(c.name_el), lower(c.name_en))),
      'other') END;
$$;
REVOKE ALL ON FUNCTION private.stat_city(text, float8, float8) FROM PUBLIC, anon, authenticated;

-- Called by the results page in the browser, so that robots are left out.
-- Open to everyone, like the page: the number is a good guess, not a proof.
CREATE OR REPLACE FUNCTION public.count_search(p_category text, p_place text, p_lat float8, p_lng float8, p_found int, p_found_real int)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cat  text := (SELECT id::text FROM public.categories WHERE id::text = p_category);
  city text := private.stat_city(left(p_place, 200), p_lat, p_lng);
BEGIN
  IF cat IS NULL AND city = '' THEN RETURN; END IF;
  PERFORM private.count_one('search', cat, city, false);
  IF p_found = 0      THEN PERFORM private.count_one('search_none', cat, city, false); END IF;
  IF p_found_real = 0 THEN PERFORM private.count_one('search_none_real', cat, city, false); END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.count_search(text, text, float8, float8, int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.count_search(text, text, float8, float8, int, int) TO anon, authenticated;

-- The site already counts views and phones per profile, for ever. This
-- adds the day, whatever function did the counting.
CREATE OR REPLACE FUNCTION private.count_profile_use()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  made_up boolean := NEW.id::text LIKE 'd0000000-%';
  city    text    := private.stat_city(NEW.city, NEW.lat::float8, NEW.lng::float8);
BEGIN
  IF NEW.profile_views > OLD.profile_views THEN
    PERFORM private.count_one('profile_view', NEW.category_id::text, city, made_up, NEW.profile_views - OLD.profile_views);
  END IF;
  IF NEW.phone_reveals > OLD.phone_reveals THEN
    PERFORM private.count_one('phone', NEW.category_id::text, city, made_up, NEW.phone_reveals - OLD.phone_reveals);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.count_profile_use() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_count_profile_use ON public.professionals;
CREATE TRIGGER trg_count_profile_use AFTER UPDATE OF profile_views, phone_reveals ON public.professionals
  FOR EACH ROW WHEN (NEW.profile_views > OLD.profile_views OR NEW.phone_reveals > OLD.phone_reveals)
  EXECUTE FUNCTION private.count_profile_use();

-- ── 2. When was a request answered? ───────────────────────────
-- bookings knows when it was accepted, not when it was declined.
CREATE TABLE IF NOT EXISTS private.booking_answers (
  booking_id  uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  answered_at timestamptz NOT NULL
);
ALTER TABLE private.booking_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.booking_answers FROM PUBLIC, anon, authenticated;
INSERT INTO private.booking_answers (booking_id, answered_at)
  SELECT id, confirmed_at FROM public.bookings WHERE confirmed_at >= created_at ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION private.note_booking_answer()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO private.booking_answers VALUES (NEW.id, now()) ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.note_booking_answer() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_note_answer ON public.bookings;
CREATE TRIGGER trg_note_answer AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status::text = 'pending' AND NEW.status::text IN ('confirmed', 'declined'))
  EXECUTE FUNCTION private.note_booking_answer();

-- ── 3. The page ───────────────────────────────────────────────
INSERT INTO private.permissions (id, scoped) VALUES ('stats.view', false) ON CONFLICT (id) DO NOTHING;

-- p_days  7, 30, 90 or 365; the same number of days before is the comparison
-- p_demo  count made-up professionals and customers too
-- Answers with numbers only: no name, no id of a person or a booking.
CREATE OR REPLACE FUNCTION public.owner_statistics(p_days int DEFAULT 30, p_demo boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  days   int  := CASE WHEN p_days IN (7, 30, 90, 365) THEN p_days ELSE 30 END;
  demo_too boolean := coalesce(p_demo, false);
  today  date := (now() AT TIME ZONE 'Europe/Athens')::date;
  none   text := CASE WHEN demo_too THEN 'search_none' ELSE 'search_none_real' END;
  answer jsonb;
BEGIN
  IF NOT private.staff_can('stats.view') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  WITH counted AS (
    SELECT what, category_id, city_id, n, day > today - days AS now_
    FROM private.daily_counts WHERE day > today - 2 * days AND (demo_too OR NOT demo)
  ), asked AS (
    SELECT b.status::text AS status, b.created_at, a.answered_at,
           (b.created_at AT TIME ZONE 'Europe/Athens')::date > today - days AS now_
    FROM public.bookings b JOIN public.professionals p ON p.id = b.professional_id JOIN public.customers c ON c.id = b.customer_id
    LEFT JOIN private.booking_answers a ON a.booking_id = b.id
    WHERE b.deleted_at IS NULL AND (b.created_at AT TIME ZONE 'Europe/Athens')::date > today - 2 * days
      AND (demo_too OR (p.id::text NOT LIKE 'd0000000-%' AND c.user_id::text NOT LIKE 'd0000000-%'))
  ), people AS (
    SELECT 'customer' AS kind, u.raw_app_meta_data ->> 'provider' AS way, false AS invited,
           (c.created_at AT TIME ZONE 'Europe/Athens')::date AS day
    FROM public.customers c JOIN auth.users u ON u.id = c.user_id
    WHERE (demo_too OR c.user_id::text NOT LIKE 'd0000000-%')
      -- A professional has a customer row too: counted once, as a professional
      AND NOT EXISTS (SELECT 1 FROM public.professionals p WHERE p.user_id = c.user_id)
    UNION ALL
    SELECT 'professional', NULL, EXISTS (SELECT 1 FROM public.referrals r WHERE r.referred_id = p.id),
           (p.created_at AT TIME ZONE 'Europe/Athens')::date
    FROM public.professionals p WHERE demo_too OR p.id::text NOT LIKE 'd0000000-%'
  ), missing AS (
    SELECT category_id, city_id, sum(n) FILTER (WHERE what = 'search')::int AS searches, coalesce(sum(n) FILTER (WHERE what = none), 0)::int AS empty
    FROM counted WHERE now_ GROUP BY 1, 2
  ), step AS (
    SELECT t.now_,
      (SELECT coalesce(sum(n), 0) FROM counted c WHERE c.now_ = t.now_ AND what = 'search')       AS searches,
      (SELECT coalesce(sum(n), 0) FROM counted c WHERE c.now_ = t.now_ AND what = none)           AS empty,
      (SELECT coalesce(sum(n), 0) FROM counted c WHERE c.now_ = t.now_ AND what = 'profile_view') AS views,
      (SELECT coalesce(sum(n), 0) FROM counted c WHERE c.now_ = t.now_ AND what = 'phone')        AS phones,
      count(a.status)                                                                    AS requests,
      count(*) FILTER (WHERE a.status IN ('confirmed', 'completed', 'no_show') OR (a.status = 'cancelled' AND a.answered_at IS NOT NULL)) AS accepted,
      count(*) FILTER (WHERE a.status = 'declined')                                      AS declined,
      count(*) FILTER (WHERE a.status = 'expired')                                       AS expired,
      count(*) FILTER (WHERE a.status = 'pending')                                       AS waiting,
      count(*) FILTER (WHERE a.status = 'cancelled' AND a.answered_at IS NULL)           AS taken_back,
      count(*) FILTER (WHERE a.status = 'completed')                                     AS completed,
      round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM a.answered_at - a.created_at))
             FILTER (WHERE a.answered_at IS NOT NULL) / 60)::numeric)                    AS median_minutes
    FROM (VALUES (true), (false)) t(now_) LEFT JOIN asked a ON a.now_ = t.now_ GROUP BY t.now_
  )
  SELECT jsonb_build_object(
    'days', days,
    -- Searches were not counted before this file ran: "0" then means "not known"
    'counting_since', (SELECT min(day) FROM private.daily_counts),
    'now',    (SELECT to_jsonb(s) - 'now_' FROM step s WHERE s.now_),
    'before', (SELECT to_jsonb(s) - 'now_' FROM step s WHERE NOT s.now_),
    'missing', (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.empty DESC, m.searches DESC, m.category_id, m.city), '[]') FROM (
        SELECT m.category_id, coalesce(c.name_el, m.city_id) AS city, m.searches, m.empty
        FROM missing m LEFT JOIN private.stat_cities c ON c.id = m.city_id
        WHERE m.empty > 0 ORDER BY m.empty DESC, m.searches DESC, 1, 2 LIMIT 10) m),
    'wanted', (SELECT coalesce(jsonb_agg(to_jsonb(w) ORDER BY w.searches DESC, w.category_id), '[]') FROM (
        SELECT category_id, sum(searches)::int AS searches FROM missing WHERE category_id <> '' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10) w),
    'members', (SELECT jsonb_build_object(
        'customers',            count(*) FILTER (WHERE kind = 'customer' AND day > today - days),
        'customers_google',     count(*) FILTER (WHERE kind = 'customer' AND day > today - days AND way = 'google'),
        'customers_before',     count(*) FILTER (WHERE kind = 'customer' AND day <= today - days),
        'professionals',        count(*) FILTER (WHERE kind = 'professional' AND day > today - days),
        'professionals_invited', count(*) FILTER (WHERE kind = 'professional' AND day > today - days AND invited),
        'professionals_before', count(*) FILTER (WHERE kind = 'professional' AND day <= today - days))
      FROM people WHERE day > today - 2 * days)
  ) INTO answer;
  RETURN answer;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_statistics(int, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_statistics(int, boolean) TO authenticated;
