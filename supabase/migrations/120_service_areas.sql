-- =============================================================
-- 120_service_areas.sql: "others nearby" follow the chosen areas
-- =============================================================
-- Until now similar_professionals() looked only at the distance of the
-- base. A professional from Πειραιάς who does not go to Κηφισιά was still
-- offered there. Now the rule is the one of the search (lib/areas.ts):
-- chosen areas decide, and without any the base does.
--
-- 1. service_areas: the list of lib/regions.ts, for the database. Public,
--    nobody can change it through the site. Rows made by tools/area-table.mts.
-- 2. areas_near(): the areas an address belongs to, as in areasOfPlace().
-- 3. similar_professionals(): the function of 031 with the new rule. Same
--    name, input and answer, so the site works before and after.
--
-- Safe to run twice. Changes no existing row: professional_areas is only read.
-- Back: run section "similar_professionals" of 031, then
--       DROP FUNCTION public.areas_near(numeric, numeric); DROP TABLE public.service_areas;
-- =============================================================

-- ── 1. The list ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.service_areas (
  id     text PRIMARY KEY,          -- the same as professional_areas.area_id
  region text NOT NULL,
  side   text,                      -- only the big cities have sides
  lat    numeric(9,6) NOT NULL,
  lng    numeric(9,6) NOT NULL
);
ALTER TABLE public.service_areas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_areas_read_all ON public.service_areas;
CREATE POLICY service_areas_read_all ON public.service_areas FOR SELECT USING (true);
REVOKE ALL ON public.service_areas FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.service_areas TO anon, authenticated;

INSERT INTO public.service_areas (id, region, side, lat, lng) VALUES
  ('kentro', 'thessaloniki', 'kentriki-thessaloniki', 40.636, 22.942),
  ('ano-poli', 'thessaloniki', 'kentriki-thessaloniki', 40.644, 22.953),
  ('xirokrini', 'thessaloniki', 'kentriki-thessaloniki', 40.648, 22.93),
  ('saranta-ekklisies', 'thessaloniki', 'kentriki-thessaloniki', 40.631, 22.964),
  ('triandria', 'thessaloniki', 'kentriki-thessaloniki', 40.622, 22.97),
  ('toumpa', 'thessaloniki', 'kentriki-thessaloniki', 40.613, 22.976),
  ('analipsi', 'thessaloniki', 'kentriki-thessaloniki', 40.607, 22.956),
  ('depo', 'thessaloniki', 'kentriki-thessaloniki', 40.594, 22.96),
  ('charilaou', 'thessaloniki', 'kentriki-thessaloniki', 40.601, 22.972),
  ('nea-elvetia', 'thessaloniki', 'kentriki-thessaloniki', 40.608, 22.978),
  ('ampelokipoi', 'thessaloniki', 'dytiki-thessaloniki', 40.654, 22.922),
  ('menemeni', 'thessaloniki', 'dytiki-thessaloniki', 40.658, 22.897),
  ('evosmos', 'thessaloniki', 'dytiki-thessaloniki', 40.671, 22.908),
  ('kordelio', 'thessaloniki', 'dytiki-thessaloniki', 40.673, 22.889),
  ('stavroupoli', 'thessaloniki', 'dytiki-thessaloniki', 40.669, 22.938),
  ('polixni', 'thessaloniki', 'dytiki-thessaloniki', 40.667, 22.949),
  ('efkarpia', 'thessaloniki', 'dytiki-thessaloniki', 40.688, 22.953),
  ('neapoli', 'thessaloniki', 'dytiki-thessaloniki', 40.653, 22.942),
  ('sykies', 'thessaloniki', 'dytiki-thessaloniki', 40.649, 22.951),
  ('agios-pavlos', 'thessaloniki', 'dytiki-thessaloniki', 40.641, 22.96),
  ('pefka', 'thessaloniki', 'voreia-thessaloniki', 40.66, 22.992),
  ('asvestochori', 'thessaloniki', 'voreia-thessaloniki', 40.641, 23.025),
  ('exochi', 'thessaloniki', 'voreia-thessaloniki', 40.63, 23.043),
  ('filyro', 'thessaloniki', 'voreia-thessaloniki', 40.692, 23.005),
  ('chortiatis', 'thessaloniki', 'voreia-thessaloniki', 40.61, 23.102),
  ('oraiokastro', 'thessaloniki', 'voreia-thessaloniki', 40.731, 22.917),
  ('pentalofos', 'thessaloniki', 'voreia-thessaloniki', 40.743, 22.853),
  ('neochorouda', 'thessaloniki', 'voreia-thessaloniki', 40.738, 22.876),
  ('liti', 'thessaloniki', 'voreia-thessaloniki', 40.745, 22.98),
  ('drymos', 'thessaloniki', 'voreia-thessaloniki', 40.781, 22.959),
  ('melissochori', 'thessaloniki', 'voreia-thessaloniki', 40.768, 22.929),
  ('kalamaria', 'thessaloniki', 'anatoliki-thessaloniki', 40.583, 22.95),
  ('pylaia', 'thessaloniki', 'anatoliki-thessaloniki', 40.599, 22.986),
  ('panorama', 'thessaloniki', 'anatoliki-thessaloniki', 40.586, 23.031),
  ('thermi', 'thessaloniki', 'thermi-choria', 40.547, 23.019),
  ('mikra', 'thessaloniki', 'thermi-choria', 40.535, 22.99),
  ('nea-raidestos', 'thessaloniki', 'thermi-choria', 40.524, 23.054),
  ('neo-rysio', 'thessaloniki', 'thermi-choria', 40.496, 22.988),
  ('tagarades', 'thessaloniki', 'thermi-choria', 40.489, 23.022),
  ('trilofo', 'thessaloniki', 'thermi-choria', 40.469, 22.972),
  ('plagiari', 'thessaloniki', 'thermi-choria', 40.473, 22.958),
  ('kardia', 'thessaloniki', 'thermi-choria', 40.469, 22.994),
  ('kato-scholari', 'thessaloniki', 'thermi-choria', 40.429, 23.03),
  ('vasilika', 'thessaloniki', 'thermi-choria', 40.48, 23.137),
  ('agia-paraskevi-thermis', 'thessaloniki', 'thermi-choria', 40.481, 23.049),
  ('souroti', 'thessaloniki', 'thermi-choria', 40.473, 23.092),
  ('agios-antonios', 'thessaloniki', 'thermi-choria', 40.437, 23.093),
  ('lakkia', 'thessaloniki', 'thermi-choria', 40.515, 23.109),
  ('livadi', 'thessaloniki', 'thermi-choria', 40.523, 23.222),
  ('peristera', 'thessaloniki', 'thermi-choria', 40.549, 23.165),
  ('peraia', 'thessaloniki', 'thermaikos', 40.499, 22.926),
  ('nei-epivates', 'thessaloniki', 'thermaikos', 40.499, 22.912),
  ('agia-triada', 'thessaloniki', 'thermaikos', 40.5, 22.874),
  ('nea-michaniona', 'thessaloniki', 'thermaikos', 40.464, 22.862),
  ('nea-kerasia', 'thessaloniki', 'thermaikos', 40.475, 22.869),
  ('angelochori', 'thessaloniki', 'thermaikos', 40.497, 22.834),
  ('epanomi', 'thessaloniki', 'thermaikos', 40.426, 22.928),
  ('mesimeri', 'thessaloniki', 'thermaikos', 40.413, 23.008),
  ('sindos', 'thessaloniki', 'delta-chalkidona', 40.67, 22.805),
  ('kalochori', 'thessaloniki', 'delta-chalkidona', 40.642, 22.857),
  ('diavata', 'thessaloniki', 'delta-chalkidona', 40.687, 22.858),
  ('nea-magnisia', 'thessaloniki', 'delta-chalkidona', 40.688, 22.846),
  ('chalastra', 'thessaloniki', 'delta-chalkidona', 40.626, 22.733),
  ('anatoliko', 'thessaloniki', 'delta-chalkidona', 40.662, 22.712),
  ('kymina', 'thessaloniki', 'delta-chalkidona', 40.614, 22.693),
  ('nea-malgara', 'thessaloniki', 'delta-chalkidona', 40.61, 22.682),
  ('agios-athanasios', 'thessaloniki', 'delta-chalkidona', 40.716, 22.728),
  ('anchialos', 'thessaloniki', 'delta-chalkidona', 40.715, 22.78),
  ('gefyra', 'thessaloniki', 'delta-chalkidona', 40.733, 22.694),
  ('nea-mesimvria', 'thessaloniki', 'delta-chalkidona', 40.752, 22.769),
  ('vathylakkos', 'thessaloniki', 'delta-chalkidona', 40.769, 22.709),
  ('chalkidona', 'thessaloniki', 'delta-chalkidona', 40.732, 22.6),
  ('adendro', 'thessaloniki', 'delta-chalkidona', 40.671, 22.605),
  ('koufalia', 'thessaloniki', 'delta-chalkidona', 40.778, 22.572),
  ('prochoma', 'thessaloniki', 'delta-chalkidona', 40.798, 22.667),
  ('lagkadas', 'thessaloniki', 'lagkadas-volvi', 40.75, 23.067),
  ('lagyna', 'thessaloniki', 'lagkadas-volvi', 40.724, 23.004),
  ('kavallari', 'thessaloniki', 'lagkadas-volvi', 40.715, 23.046),
  ('perivolaki', 'thessaloniki', 'lagkadas-volvi', 40.744, 23.036),
  ('kolchiko', 'thessaloniki', 'lagkadas-volvi', 40.757, 23.134),
  ('chrysavgi', 'thessaloniki', 'lagkadas-volvi', 40.765, 23.081),
  ('assiros', 'thessaloniki', 'lagkadas-volvi', 40.821, 23.031),
  ('sochos', 'thessaloniki', 'lagkadas-volvi', 40.818, 23.355),
  ('agios-vasileios', 'thessaloniki', 'lagkadas-volvi', 40.664, 23.114),
  ('gerakarou', 'thessaloniki', 'lagkadas-volvi', 40.627, 23.216),
  ('zagkliveri', 'thessaloniki', 'lagkadas-volvi', 40.571, 23.289),
  ('profitis', 'thessaloniki', 'lagkadas-volvi', 40.688, 23.277),
  ('nea-apollonia', 'thessaloniki', 'lagkadas-volvi', 40.626, 23.441),
  ('nea-madytos', 'thessaloniki', 'lagkadas-volvi', 40.623, 23.561),
  ('stavros', 'thessaloniki', 'lagkadas-volvi', 40.665, 23.7),
  ('asprovalta', 'thessaloniki', 'lagkadas-volvi', 40.73, 23.712),
  ('nea-vrasna', 'thessaloniki', 'lagkadas-volvi', 40.706, 23.698),
  ('athens-kentro', 'attiki', 'kentriki-athina', 37.979, 23.729),
  ('kolonaki', 'attiki', 'kentriki-athina', 37.978, 23.742),
  ('exarchia', 'attiki', 'kentriki-athina', 37.986, 23.735),
  ('pagkrati', 'attiki', 'kentriki-athina', 37.968, 23.751),
  ('koukaki', 'attiki', 'kentriki-athina', 37.964, 23.724),
  ('neos-kosmos', 'attiki', 'kentriki-athina', 37.957, 23.729),
  ('petralona', 'attiki', 'kentriki-athina', 37.967, 23.709),
  ('kolonos', 'attiki', 'kentriki-athina', 37.996, 23.712),
  ('sepolia', 'attiki', 'kentriki-athina', 38.003, 23.714),
  ('kypseli', 'attiki', 'kentriki-athina', 38.003, 23.738),
  ('patisia', 'attiki', 'kentriki-athina', 38.018, 23.735),
  ('gkyzi', 'attiki', 'kentriki-athina', 37.991, 23.746),
  ('ampelokipoi-athinas', 'attiki', 'kentriki-athina', 37.987, 23.758),
  ('ilisia', 'attiki', 'kentriki-athina', 37.977, 23.757),
  ('zografou', 'attiki', 'kentriki-athina', 37.976, 23.769),
  ('vyronas', 'attiki', 'kentriki-athina', 37.961, 23.753),
  ('kaisariani', 'attiki', 'kentriki-athina', 37.963, 23.765),
  ('dafni', 'attiki', 'kentriki-athina', 37.95, 23.734),
  ('ymittos', 'attiki', 'kentriki-athina', 37.953, 23.749),
  ('ilioupoli', 'attiki', 'kentriki-athina', 37.931, 23.768),
  ('galatsi', 'attiki', 'kentriki-athina', 38.017, 23.75),
  ('nea-filadelfeia', 'attiki', 'kentriki-athina', 38.035, 23.738),
  ('nea-chalkidona', 'attiki', 'kentriki-athina', 38.027, 23.731),
  ('marousi', 'attiki', 'voreia-proastia', 38.056, 23.808),
  ('chalandri', 'attiki', 'voreia-proastia', 38.024, 23.801),
  ('agia-paraskevi', 'attiki', 'voreia-proastia', 38.017, 23.833),
  ('kifisia', 'attiki', 'voreia-proastia', 38.074, 23.811),
  ('nea-erythraia', 'attiki', 'voreia-proastia', 38.093, 23.822),
  ('ekali', 'attiki', 'voreia-proastia', 38.11, 23.835),
  ('vrilissia', 'attiki', 'voreia-proastia', 38.034, 23.83),
  ('melissia', 'attiki', 'voreia-proastia', 38.05, 23.833),
  ('penteli', 'attiki', 'voreia-proastia', 38.05, 23.867),
  ('nea-penteli', 'attiki', 'voreia-proastia', 38.061, 23.859),
  ('cholargos', 'attiki', 'voreia-proastia', 38, 23.8),
  ('papagou', 'attiki', 'voreia-proastia', 37.986, 23.793),
  ('psychiko', 'attiki', 'voreia-proastia', 38.013, 23.772),
  ('neo-psychiko', 'attiki', 'voreia-proastia', 38.006, 23.784),
  ('filothei', 'attiki', 'voreia-proastia', 38.025, 23.783),
  ('nea-ionia', 'attiki', 'voreia-proastia', 38.036, 23.757),
  ('irakleio-attikis', 'attiki', 'voreia-proastia', 38.053, 23.765),
  ('metamorfosi', 'attiki', 'voreia-proastia', 38.066, 23.764),
  ('lykovrysi', 'attiki', 'voreia-proastia', 38.069, 23.782),
  ('pefki', 'attiki', 'voreia-proastia', 38.06, 23.793),
  ('peristeri', 'attiki', 'dytika-proastia', 38.015, 23.692),
  ('aigaleo', 'attiki', 'dytika-proastia', 37.983, 23.683),
  ('chaidari', 'attiki', 'dytika-proastia', 38.011, 23.666),
  ('agia-varvara', 'attiki', 'dytika-proastia', 37.989, 23.66),
  ('petroupoli', 'attiki', 'dytika-proastia', 38.042, 23.685),
  ('ilion', 'attiki', 'dytika-proastia', 38.033, 23.7),
  ('agioi-anargyroi', 'attiki', 'dytika-proastia', 38.03, 23.724),
  ('kamatero', 'attiki', 'dytika-proastia', 38.056, 23.705),
  ('kallithea', 'attiki', 'notia-proastia', 37.95, 23.7),
  ('moschato', 'attiki', 'notia-proastia', 37.948, 23.679),
  ('tavros', 'attiki', 'notia-proastia', 37.971, 23.69),
  ('nea-smyrni', 'attiki', 'notia-proastia', 37.945, 23.714),
  ('palaio-faliro', 'attiki', 'notia-proastia', 37.928, 23.701),
  ('agios-dimitrios', 'attiki', 'notia-proastia', 37.933, 23.733),
  ('alimos', 'attiki', 'notia-proastia', 37.91, 23.724),
  ('argyroupoli', 'attiki', 'notia-proastia', 37.906, 23.75),
  ('elliniko', 'attiki', 'notia-proastia', 37.89, 23.744),
  ('glyfada', 'attiki', 'notia-proastia', 37.863, 23.758),
  ('piraeus', 'attiki', 'peiraias-gyro', 37.942, 23.646),
  ('nikaia', 'attiki', 'peiraias-gyro', 37.967, 23.65),
  ('rentis', 'attiki', 'peiraias-gyro', 37.965, 23.665),
  ('korydallos', 'attiki', 'peiraias-gyro', 37.985, 23.647),
  ('keratsini', 'attiki', 'peiraias-gyro', 37.962, 23.62),
  ('drapetsona', 'attiki', 'peiraias-gyro', 37.95, 23.623),
  ('perama', 'attiki', 'peiraias-gyro', 37.968, 23.572),
  ('pallini', 'attiki', 'anatoliki-attiki', 38.005, 23.883),
  ('gerakas', 'attiki', 'anatoliki-attiki', 38.023, 23.858),
  ('anthousa', 'attiki', 'anatoliki-attiki', 38.025, 23.876),
  ('paiania', 'attiki', 'anatoliki-attiki', 37.955, 23.854),
  ('glyka-nera', 'attiki', 'anatoliki-attiki', 37.992, 23.848),
  ('spata', 'attiki', 'anatoliki-attiki', 37.962, 23.915),
  ('artemida', 'attiki', 'anatoliki-attiki', 37.967, 23.997),
  ('koropi', 'attiki', 'anatoliki-attiki', 37.899, 23.872),
  ('markopoulo', 'attiki', 'anatoliki-attiki', 37.883, 23.933),
  ('porto-rafti', 'attiki', 'anatoliki-attiki', 37.891, 24.003),
  ('voula', 'attiki', 'anatoliki-attiki', 37.842, 23.777),
  ('vouliagmeni', 'attiki', 'anatoliki-attiki', 37.814, 23.779),
  ('vari', 'attiki', 'anatoliki-attiki', 37.833, 23.803),
  ('varkiza', 'attiki', 'anatoliki-attiki', 37.818, 23.805),
  ('kalyvia', 'attiki', 'anatoliki-attiki', 37.839, 23.925),
  ('lagonisi', 'attiki', 'anatoliki-attiki', 37.785, 23.895),
  ('saronida', 'attiki', 'anatoliki-attiki', 37.748, 23.911),
  ('anavyssos', 'attiki', 'anatoliki-attiki', 37.734, 23.944),
  ('palaia-fokaia', 'attiki', 'anatoliki-attiki', 37.72, 23.948),
  ('keratea', 'attiki', 'anatoliki-attiki', 37.806, 23.977),
  ('lavrio', 'attiki', 'anatoliki-attiki', 37.714, 24.056),
  ('rafina', 'attiki', 'anatoliki-attiki', 38.018, 24.006),
  ('pikermi', 'attiki', 'anatoliki-attiki', 38.002, 23.941),
  ('nea-makri', 'attiki', 'anatoliki-attiki', 38.087, 23.976),
  ('marathonas', 'attiki', 'anatoliki-attiki', 38.153, 23.963),
  ('dionysos', 'attiki', 'anatoliki-attiki', 38.105, 23.879),
  ('agios-stefanos', 'attiki', 'anatoliki-attiki', 38.147, 23.856),
  ('anoixi', 'attiki', 'anatoliki-attiki', 38.133, 23.859),
  ('drosia', 'attiki', 'anatoliki-attiki', 38.12, 23.864),
  ('stamata', 'attiki', 'anatoliki-attiki', 38.125, 23.88),
  ('kryoneri', 'attiki', 'anatoliki-attiki', 38.137, 23.831),
  ('rodopoli', 'attiki', 'anatoliki-attiki', 38.117, 23.876),
  ('acharnes', 'attiki', 'anatoliki-attiki', 38.083, 23.733),
  ('thrakomakedones', 'attiki', 'anatoliki-attiki', 38.13, 23.758),
  ('varympompi', 'attiki', 'anatoliki-attiki', 38.127, 23.787),
  ('oropos', 'attiki', 'anatoliki-attiki', 38.303, 23.755),
  ('kapandriti', 'attiki', 'anatoliki-attiki', 38.216, 23.879),
  ('kalamos', 'attiki', 'anatoliki-attiki', 38.284, 23.863),
  ('avlonas', 'attiki', 'anatoliki-attiki', 38.251, 23.696),
  ('afidnes', 'attiki', 'anatoliki-attiki', 38.203, 23.84),
  ('ano-liosia', 'attiki', 'dytiki-attiki', 38.083, 23.7),
  ('zefyri', 'attiki', 'dytiki-attiki', 38.066, 23.717),
  ('fyli', 'attiki', 'dytiki-attiki', 38.102, 23.669),
  ('aspropyrgos', 'attiki', 'dytiki-attiki', 38.061, 23.59),
  ('elefsina', 'attiki', 'dytiki-attiki', 38.041, 23.543),
  ('magoula', 'attiki', 'dytiki-attiki', 38.08, 23.521),
  ('mandra', 'attiki', 'dytiki-attiki', 38.067, 23.5),
  ('vilia', 'attiki', 'dytiki-attiki', 38.167, 23.337),
  ('megara', 'attiki', 'dytiki-attiki', 37.995, 23.343),
  ('nea-peramos', 'attiki', 'dytiki-attiki', 38.006, 23.423),
  ('salamina', 'attiki', 'nisia-argosaronikou', 37.964, 23.496),
  ('aigina', 'attiki', 'nisia-argosaronikou', 37.747, 23.427),
  ('agkistri', 'attiki', 'nisia-argosaronikou', 37.71, 23.347),
  ('poros', 'attiki', 'nisia-argosaronikou', 37.5, 23.455),
  ('galatas', 'attiki', 'nisia-argosaronikou', 37.497, 23.449),
  ('methana', 'attiki', 'nisia-argosaronikou', 37.581, 23.386),
  ('ydra', 'attiki', 'nisia-argosaronikou', 37.35, 23.466),
  ('spetses', 'attiki', 'nisia-argosaronikou', 37.263, 23.16),
  ('kythira', 'attiki', 'nisia-argosaronikou', 36.149, 22.999),
  ('patra-kentro', 'patra', NULL, 38.244, 21.734),
  ('irakleio-kentro', 'irakleio', NULL, 35.339, 25.144),
  ('larisa-kentro', 'larisa', NULL, 39.637, 22.418),
  ('volos-kentro', 'volos', NULL, 39.361, 22.942),
  ('kavala-kentro', 'kavala', NULL, 40.937, 24.412),
  ('kalamitsa', 'kavala', NULL, 40.927, 24.385),
  ('nea-karvali', 'kavala', NULL, 40.962, 24.512),
  ('krinides', 'kavala', NULL, 41.015, 24.3),
  ('eleftheroupoli', 'kavala', NULL, 40.916, 24.255),
  ('chrysoupoli', 'kavala', NULL, 40.988, 24.703)
ON CONFLICT (id) DO UPDATE SET region = excluded.region, side = excluded.side, lat = excluded.lat, lng = excluded.lng;

-- ── 2. The areas of an address ────────────────────────────────
-- The nearest one and those almost as near (1 km more), none beyond 5 km.
CREATE OR REPLACE FUNCTION public.areas_near(p_lat numeric, p_lng numeric)
RETURNS SETOF text
LANGUAGE sql STABLE
SET search_path = public
AS $$
  WITH far AS (
    SELECT s.id, 6371 * 2 * asin(least(1, sqrt(
        power(sin(radians((s.lat - p_lat)::float8) / 2), 2)
        + cos(radians(p_lat::float8)) * cos(radians(s.lat::float8))
          * power(sin(radians((s.lng - p_lng)::float8) / 2), 2)))) AS km
    FROM service_areas s
  )
  SELECT id FROM far WHERE km <= (SELECT min(km) FROM far) + 1 AND (SELECT min(km) FROM far) <= 5;
$$;
REVOKE EXECUTE ON FUNCTION public.areas_near(numeric, numeric) FROM PUBLIC, anon, authenticated;

-- ── 3. Others nearby ──────────────────────────────────────────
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
      6371 * 2 * asin(least(1, sqrt(
        power(sin(radians((p.lat - a.lat)::float8) / 2), 2)
        + cos(radians(a.lat::float8)) * cos(radians(p.lat::float8))
          * power(sin(radians((p.lng - a.lng)::float8) / 2), 2)))) AS km,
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
