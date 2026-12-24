-- =============================================================
-- 121_villages_and_requests.sql: villages that are not in our list
-- =============================================================
-- Needs 120 (service_areas) and 028 (rights of the staff).
--
-- 1. platform_settings.near_areas_km: how far outside their areas a
--    professional still comes up (lib/nearby.ts). 0 switches it off.
-- 2. missing_places: villages customers searched for that professionals
--    cannot choose. KEPT: the number GeoNames gives the village, how many
--    times, when last. Not who, not where they stood, and no text at all,
--    so nobody can leave a name or a phone here.
-- 3. service_areas: the admin adds such a village with one press, and
--    takes it away again while nobody has chosen it.
-- 4. bookings.area_id: where the job is, when the customer says so. The
--    professional reads whether it is outside their areas.
--
-- Safe to run twice. Deletes nothing.
-- Run it before the site that uses it; the old site works with it too.
-- Back: DROP the functions below, missing_places and bookings_area_id_check, and
--       delete the rows of service_areas that have a name.
-- =============================================================

-- ── 1. The limit ──────────────────────────────────────────────
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('near_areas_km', '10'::jsonb, 'Πόσα χλμ έξω από τις περιοχές του εμφανίζεται ακόμα ένας επαγγελματίας, με την απόσταση γραμμένη (0 = καθόλου)')
ON CONFLICT (key) DO NOTHING;

-- ── 2. Villages somebody searched for ─────────────────────────
CREATE TABLE IF NOT EXISTS public.missing_places (
  settlement_id integer PRIMARY KEY CHECK (settlement_id > 0),  -- lib/settlements/data.json has its name
  times         integer NOT NULL DEFAULT 1,
  first_at      timestamptz NOT NULL DEFAULT now(),
  last_at       timestamptz NOT NULL DEFAULT now(),
  hidden        boolean NOT NULL DEFAULT false                  -- staff put it aside
);
-- No rules and no rights: only the functions below reach it
ALTER TABLE public.missing_places ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.missing_places FROM PUBLIC, anon, authenticated;

-- Called by the results page in the browser, so that robots do not count.
-- Anyone can call it many times: the numbers are a hint, no vote. The same
-- limits as for missing services (115): 50 new ones an hour, 2,000 in all.
CREATE OR REPLACE FUNCTION public.count_missing_place(p_settlement_id integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_settlement_id IS NULL OR p_settlement_id <= 0
     OR EXISTS (SELECT 1 FROM public.service_areas s WHERE s.id = 'gn-' || p_settlement_id) THEN RETURN; END IF;
  UPDATE public.missing_places SET times = times + 1, last_at = now() WHERE settlement_id = p_settlement_id;
  IF FOUND THEN RETURN; END IF;

  -- New ones are counted one after the other, so that many at once cannot pass together
  PERFORM pg_advisory_xact_lock(hashtext('missing_places'));
  IF (SELECT count(*) FROM public.missing_places WHERE first_at > now() - interval '1 hour') >= 50 THEN RETURN; END IF;
  -- Full: searched the fewest times, and longest ago, goes first
  DELETE FROM public.missing_places WHERE settlement_id IN (
    SELECT m.settlement_id FROM public.missing_places m ORDER BY m.times, m.last_at
    LIMIT greatest(0, (SELECT count(*) FROM public.missing_places) - 1999));
  INSERT INTO public.missing_places (settlement_id) VALUES (p_settlement_id)
  ON CONFLICT (settlement_id) DO UPDATE SET times = public.missing_places.times + 1, last_at = now();
END;
$$;

-- ── 3. For the staff ──────────────────────────────────────────
-- Only villages added from the admin have a name here; those of 120 have
-- theirs in lib/regions.ts
ALTER TABLE public.service_areas ADD COLUMN IF NOT EXISTS name  text CHECK (length(name) <= 100);
ALTER TABLE public.service_areas ADD COLUMN IF NOT EXISTS place text CHECK (length(place) <= 100);  -- "Δήμος Θέρμης"

CREATE OR REPLACE FUNCTION public.staff_missing_places()
RETURNS TABLE (settlement_id integer, times integer, last_at timestamptz, hidden boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.settlement_id, m.times, m.last_at, m.hidden FROM public.missing_places m
  WHERE private.staff_can('categories.edit')
    AND NOT EXISTS (SELECT 1 FROM public.service_areas s WHERE s.id = 'gn-' || m.settlement_id)
  ORDER BY m.hidden, m.times DESC, m.last_at DESC
  LIMIT 100;
$$;

CREATE OR REPLACE FUNCTION public.staff_hide_missing_place(p_settlement_id integer, p_hidden boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.staff_can('categories.edit') THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
  UPDATE public.missing_places SET hidden = coalesce(p_hidden, false) WHERE settlement_id = p_settlement_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
END;
$$;

-- Name and position come from our own server, which looks them up by the number
CREATE OR REPLACE FUNCTION public.staff_add_area(p_settlement_id integer, p_name text, p_place text, p_region text, p_side text, p_lat numeric, p_lng numeric)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.staff_can('categories.edit') THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
  IF p_settlement_id IS NULL OR p_settlement_id <= 0 OR coalesce(btrim(p_name), '') = '' THEN RAISE EXCEPTION 'not_found'; END IF;
  INSERT INTO public.service_areas (id, region, side, lat, lng, name, place)
  VALUES ('gn-' || p_settlement_id, p_region, p_side, p_lat, p_lng, btrim(p_name), p_place)
  ON CONFLICT (id) DO NOTHING;
  PERFORM private.write_audit('area.insert', 'area', NULL, p_name, NULL, jsonb_build_object('id', 'gn-' || p_settlement_id));
END;
$$;

-- Only one added here, and only while no professional has chosen it
CREATE OR REPLACE FUNCTION public.staff_remove_area(p_settlement_id integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  area  text := 'gn-' || p_settlement_id;
  title text;
BEGIN
  IF NOT private.staff_can('categories.edit') THEN RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.professional_areas pa WHERE pa.area_id = area) THEN RAISE EXCEPTION 'area_chosen'; END IF;
  DELETE FROM public.service_areas s WHERE s.id = area RETURNING s.name INTO title;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found'; END IF;
  PERFORM private.write_audit('area.delete', 'area', NULL, title, jsonb_build_object('id', area), NULL);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.count_missing_place(integer), public.staff_missing_places(), public.staff_hide_missing_place(integer, boolean),
  public.staff_add_area(integer, text, text, text, text, numeric, numeric), public.staff_remove_area(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.count_missing_place(integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_missing_places(), public.staff_hide_missing_place(integer, boolean),
  public.staff_add_area(integer, text, text, text, text, numeric, numeric), public.staff_remove_area(integer) TO authenticated;

-- ── 4. Where the job is ───────────────────────────────────────
-- bookings.area_id is there since 001 and was never filled in. Now it holds
-- the id of an area ("thermi") or a village ("gn-735492"), never free text.
-- send_to_another() already copies it.
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_area_id_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_area_id_check CHECK (area_id ~ '^[a-z0-9-]{1,60}$');
