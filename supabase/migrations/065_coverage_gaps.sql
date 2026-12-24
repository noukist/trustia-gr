-- =============================================================
-- 065_coverage_gaps.sql
-- =============================================================
-- Where are professionals missing? For every big city and service:
-- how many real people we have, how many we want, and in which order
-- to look for the rest. Plain SQL, no AI model, no cost.
--
-- Used by the admin page /admin?tab=coverage. Later it is the first
-- tool of the marketing agent: a tool that only reads, answers with
-- numbers instead of names, and never more than 60 rows.
--
-- Needs 028 (rights) and 018 (notification_requests).
-- Adds only. Safe to run again.
-- =============================================================

-- ── The cities we look at ─────────────────────────────────────
-- A place that is not in this list is never proposed.
-- RULE: 30,000 people or more, and not a suburb of a city in the list.
-- people_k = thousands of residents, census of 2021, rounded. Only the
-- order of the cities depends on it.
--   Athens: the regional units North, West, Central, South and Piraeus
--   Thessaloniki, Volos: the city with its suburbs above 20,000
--   the rest: the community of the city, without its villages
-- area_ids = the areas of lib/constants.ts that belong to the city
-- also     = other names people write for it
CREATE TABLE IF NOT EXISTS private.target_cities (
  id       text PRIMARY KEY,
  name_el  text    NOT NULL,
  name_en  text    NOT NULL,
  people_k integer NOT NULL CHECK (people_k > 0),
  lat      float8  NOT NULL,
  lng      float8  NOT NULL,
  area_ids text[]  NOT NULL DEFAULT '{}',
  also     text[]  NOT NULL DEFAULT '{}'
);
ALTER TABLE private.target_cities ENABLE ROW LEVEL SECURITY; -- no rule: read only through the function below

INSERT INTO private.target_cities (id, name_el, name_en, people_k, lat, lng, area_ids, also) VALUES
  ('athens', 'Αθήνα', 'Athens', 3060, 37.9838, 23.7275,
   ARRAY['athens-kentro', 'kolonaki', 'exarchia', 'pagkrati', 'koukaki', 'glyfada', 'marousi', 'kifisia', 'piraeus', 'peristeri'], ARRAY['Αττική', 'Κολωνάκι', 'Εξάρχεια', 'Παγκράτι', 'Κουκάκι', 'Γλυφάδα', 'Μαρούσι', 'Κηφισιά', 'Πειραιάς', 'Περιστέρι']),
  ('thessaloniki', 'Θεσσαλονίκη', 'Thessaloniki', 726, 40.6401, 22.9444,
   ARRAY['kentro', 'ano-poli', 'charilaou', 'toumpa', 'depo', 'kalamaria', 'pylaia', 'chortiatis', 'panorama', 'thermi', 'kato-scholari', 'trilofo', 'mikra', 'vasilika', 'neapoli', 'sykies', 'pefka', 'stavroupoli', 'polixni', 'efkarpia', 'ampelokipoi', 'menemeni', 'evosmos', 'kordelio', 'sindos', 'kalochori', 'peraia', 'nei-epivates', 'agia-triada'], ARRAY['Άνω Πόλη', 'Χαριλάου', 'Τούμπα', 'Ντεπώ', 'Καλαμαριά', 'Πυλαία', 'Χορτιάτης', 'Πανόραμα', 'Θέρμη', 'Κάτω Σχολάρι', 'Τρίλοφος', 'Μίκρα', 'Βασιλικά', 'Νεάπολη', 'Συκιές', 'Πεύκα', 'Σταυρούπολη', 'Πολίχνη', 'Ευκαρπία', 'Αμπελόκηποι', 'Μενεμένη', 'Εύοσμος', 'Κορδελιό', 'Σίνδος', 'Καλοχώρι', 'Περαία', 'Νέοι Επιβάτες', 'Αγία Τριάδα']),
  ('patras', 'Πάτρα', 'Patras', 171, 38.2466, 21.7346,
   ARRAY['patra-kentro'], '{}'),
  ('heraklion', 'Ηράκλειο', 'Heraklion', 150, 35.3387, 25.1442,
   ARRAY['irakleio-kentro'], '{}'),
  ('larissa', 'Λάρισα', 'Larissa', 147, 39.6390, 22.4191,
   ARRAY['larisa-kentro'], '{}'),
  ('volos', 'Βόλος', 'Volos', 117, 39.3622, 22.9420,
   ARRAY['volos-kentro'], '{}'),
  ('ioannina', 'Ιωάννινα', 'Ioannina', 65, 39.6650, 20.8537, '{}', '{}'),
  ('chalcis', 'Χαλκίδα', 'Chalcis', 64, 38.4650, 23.6000, '{}', '{}'),
  ('trikala', 'Τρίκαλα', 'Trikala', 62, 39.5557, 21.7679, '{}', '{}'),
  ('alexandroupoli', 'Αλεξανδρούπολη', 'Alexandroupoli', 60, 40.8457, 25.8744, '{}', '{}'),
  ('serres', 'Σέρρες', 'Serres', 59, 41.0900, 23.5480, '{}', '{}'),
  ('katerini', 'Κατερίνη', 'Katerini', 59, 40.2700, 22.5080, '{}', '{}'),
  ('kalamata', 'Καλαμάτα', 'Kalamata', 59, 37.0389, 22.1142, '{}', '{}'),
  ('xanthi', 'Ξάνθη', 'Xanthi', 59, 41.1350, 24.8880, '{}', '{}'),
  ('rhodes', 'Ρόδος', 'Rhodes', 56, 36.4341, 28.2176, '{}', '{}'),
  ('chania', 'Χανιά', 'Chania', 55, 35.5138, 24.0180, '{}', '{}'),
  ('komotini', 'Κομοτηνή', 'Komotini', 54, 41.1200, 25.4050, '{}', '{}'),
  ('kavala', 'Καβάλα', 'Kavala', 54, 40.9396, 24.4069,
   ARRAY['kavala-kentro', 'kalamitsa', 'nea-karvali', 'krinides', 'eleftheroupoli', 'chrysoupoli'], ARRAY['Κέντρο Καβάλας', 'Καλαμίτσα', 'Νέα Καρβάλη', 'Κρηνίδες', 'Ελευθερούπολη', 'Χρυσούπολη']),
  ('agrinio', 'Αγρίνιο', 'Agrinio', 51, 38.6250, 21.4100, '{}', '{}'),
  ('lamia', 'Λαμία', 'Lamia', 48, 38.8996, 22.4337, '{}', '{}'),
  ('drama', 'Δράμα', 'Drama', 44, 41.1510, 24.1470, '{}', '{}'),
  ('kozani', 'Κοζάνη', 'Kozani', 43, 40.3007, 21.7887, '{}', '{}'),
  ('veria', 'Βέροια', 'Veria', 43, 40.5240, 22.2030, '{}', '{}'),
  ('karditsa', 'Καρδίτσα', 'Karditsa', 40, 39.3650, 21.9220, '{}', '{}'),
  ('rethymno', 'Ρέθυμνο', 'Rethymno', 36, 35.3600, 24.4750, '{}', '{}'),
  ('mytilene', 'Μυτιλήνη', 'Mytilene', 34, 39.1100, 26.5547, '{}', '{}'),
  ('ptolemaida', 'Πτολεμαΐδα', 'Ptolemaida', 32, 40.5150, 21.6790, '{}', '{}'),
  ('corinth', 'Κόρινθος', 'Corinth', 31, 37.9320, 22.9300, '{}', '{}'),
  ('corfu', 'Κέρκυρα', 'Corfu', 31, 39.6243, 19.9217, '{}', '{}'),
  ('giannitsa', 'Γιαννιτσά', 'Giannitsa', 30, 40.7920, 22.4080, '{}', '{}'),
  ('tripoli', 'Τρίπολη', 'Tripoli', 30, 37.5100, 22.3750, '{}', '{}')
ON CONFLICT (id) DO NOTHING;

-- ── Services people need first ────────────────────────────────
-- Our own choice, not a statistic: a breakdown that cannot wait, or a
-- job that most homes need again and again.
CREATE TABLE IF NOT EXISTS private.first_need_categories (category_id text PRIMARY KEY);
ALTER TABLE private.first_need_categories ENABLE ROW LEVEL SECURITY;
INSERT INTO private.first_need_categories VALUES
  ('plumber'), ('electrician'), ('locksmith'), ('hvac'), ('heating'), ('drainage'),
  ('appliance-repair'), ('handyman'), ('house-cleaning'), ('painter'), ('moving'), ('pest-control')
ON CONFLICT DO NOTHING;

-- ── Who may see it ────────────────────────────────────────────
INSERT INTO private.permissions (id, scoped) VALUES ('coverage.view', false) ON CONFLICT (id) DO NOTHING;

-- "Θεσσαλονίκη, Ελλάδα" → "θεσσαλονικη"
CREATE OR REPLACE FUNCTION private.plain_place(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$ SELECT translate(lower(trim(split_part(p, ',', 1))), 'άέήίόύώϊϋΐΰςΆΈΉΊΌΎΏ', 'αεηιουωιυιυσαεηιουω') $$;

CREATE OR REPLACE FUNCTION private.km_apart(a_lat float8, a_lng float8, b_lat float8, b_lng float8)
RETURNS float8 LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT 12742 * asin(sqrt(least(1, power(sin(radians(b_lat - a_lat) / 2), 2)
    + cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng - a_lng) / 2), 2))))
$$;

-- ── The question ──────────────────────────────────────────────
-- p_goal   how many professionals we want per service and city (1 to 10)
-- p_km     how far from the centre still counts as "in the city" (5 to 60)
-- p_demo   count the made-up profiles and requests too, to see how a
--          full site looks
-- p_city   only this city, or null for all
-- p_limit  rows of the list (1 to 60)
-- Numbers outside the limits are brought back inside them.
--
-- WHO COUNTS: profiles the site shows (active, complete, not expired).
-- Someone on holiday counts, they come back.
-- WHERE: the same rule as the search (lib/areas.ts). Whoever chose areas
-- counts where they chose; everyone else within p_km of their base.
-- ORDER: 1. services of first need before the rest
--        2. residents × share that is missing × demand, where demand
--           grows with the people who asked to be told, and at most
--           doubles: the form is open to anyone, so nobody can push a
--           city to the top by filling it in again and again.
CREATE OR REPLACE FUNCTION public.coverage_gaps(
  p_goal int DEFAULT 3, p_km int DEFAULT 25, p_demo boolean DEFAULT false, p_city text DEFAULT NULL, p_limit int DEFAULT 15)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  goal int := least(greatest(coalesce(p_goal, 3), 1), 10);
  near_km int := least(greatest(coalesce(p_km, 25), 5), 60);
  rows_max int := least(greatest(coalesce(p_limit, 15), 1), 60);
  answer jsonb;
BEGIN
  IF NOT private.staff_can('coverage.view') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  WITH shown AS MATERIALIZED (
    SELECT p.id, p.category_id::text AS category_id, p.lat::float8 AS lat, p.lng::float8 AS lng, private.plain_place(p.city) AS place,
           p.id::text LIKE 'd0000000-%' AS demo,
           ARRAY(SELECT a.area_id::text FROM public.professional_areas a WHERE a.professional_id = p.id) AS areas
    FROM public.professionals p
    WHERE p.status = 'active' AND p.profile_complete AND p.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.expired_professional_ids() e(pid) WHERE e.pid = p.id)
  ), city AS (
    SELECT c.*, ARRAY(SELECT private.plain_place(n) FROM unnest(ARRAY[c.name_el, c.name_en] || c.also) n) AS names
    FROM private.target_cities c
  ), service AS (
    SELECT k.id::text AS id, EXISTS (SELECT 1 FROM private.first_need_categories f WHERE f.category_id = k.id::text) AS first_need
    FROM public.categories k WHERE k.active AND k.deleted_at IS NULL
  ), have AS (
    SELECT c.id AS city_id, s.category_id, count(*)::int AS n
    FROM city c JOIN shown s ON (p_demo OR NOT s.demo) AND CASE
      WHEN cardinality(s.areas) > 0 AND cardinality(c.area_ids) > 0 THEN s.areas && c.area_ids
      WHEN s.lat IS NULL OR s.lng IS NULL THEN s.place = ANY (c.names)
      ELSE private.km_apart(c.lat, c.lng, s.lat, s.lng) <= near_km END
    GROUP BY 1, 2
  ), request AS (
    SELECT DISTINCT lower(r.email) AS who, r.category_id::text AS category_id,
           (SELECT c.id FROM city c WHERE private.plain_place(r.location) = ANY (c.names) LIMIT 1) AS city_id
    FROM public.notification_requests r WHERE r.created_at > now() - interval '180 days'
      AND (p_demo OR r.email NOT ILIKE '%@example.invalid')
  ), asked AS (
    SELECT city_id, category_id, count(*)::int AS n FROM request WHERE city_id IS NOT NULL GROUP BY 1, 2
  ), cell AS (
    SELECT c.id AS city_id, c.people_k, k.id AS category_id, k.first_need, coalesce(h.n, 0) AS have, coalesce(a.n, 0) AS asked,
           round((c.people_k * greatest(goal - coalesce(h.n, 0), 0)::numeric / goal) * (1 + least(coalesce(a.n, 0), 10) / 10.0), 1) AS score
    FROM city c CROSS JOIN service k
    LEFT JOIN have  h ON h.city_id = c.id AND h.category_id = k.id
    LEFT JOIN asked a ON a.city_id = c.id AND a.category_id = k.id
  ), listed AS (
    SELECT * FROM cell WHERE have < goal AND (p_city IS NULL OR city_id = p_city)
    ORDER BY first_need DESC, score DESC, asked DESC, city_id, category_id LIMIT rows_max
  )
  SELECT jsonb_build_object(
    'goal', goal, 'km', near_km, 'services', (SELECT count(*) FROM service),
    'real', (SELECT count(*) FROM shown WHERE NOT demo),
    'demo', (SELECT count(*) FROM shown WHERE demo),
    -- Requests for a place outside the list. Many of them: the list needs a city more
    'elsewhere', (SELECT count(*) FROM request WHERE city_id IS NULL),
    'cities', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.people_k DESC, t.id), '[]') FROM (
        SELECT c.id, c.name_el, c.name_en, c.people_k,
               count(*) FILTER (WHERE x.have >= goal)::int                  AS covered,
               count(*) FILTER (WHERE x.have > 0 AND x.have < goal)::int    AS some,
               count(*) FILTER (WHERE x.have = 0)::int                      AS none,
               count(*) FILTER (WHERE x.first_need AND x.have < goal)::int  AS first_need_missing,
               sum(x.asked)::int                                            AS asked
        FROM city c JOIN cell x ON x.city_id = c.id GROUP BY c.id, c.name_el, c.name_en, c.people_k) t),
    'gaps', (SELECT coalesce(jsonb_agg(jsonb_build_object('city', city_id, 'category', category_id, 'first_need', first_need,
               'have', have, 'asked', asked, 'score', score) ORDER BY first_need DESC, score DESC, asked DESC, city_id, category_id), '[]') FROM listed)
  ) INTO answer;
  RETURN answer;
END;
$$;

REVOKE ALL ON FUNCTION private.plain_place(text), private.km_apart(float8, float8, float8, float8) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.coverage_gaps(int, int, boolean, text, int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.coverage_gaps(int, int, boolean, text, int) TO authenticated;
