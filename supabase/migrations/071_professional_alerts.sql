-- =============================================================
-- 071_professional_alerts.sql
-- =============================================================
-- "Notify me" keeps its promise. A search without results takes an
-- email address (018) and says that we will write when a professional
-- joins. Until now nothing did.
--
-- WHEN: a real professional registered after the request, for the same
-- category, and serves the place. An hour later, so that the profile
-- has had time to fill up, the person gets ONE email for that request.
--
-- WHO SERVES THE PLACE: the rule of the search (lib/areas.ts). Chosen
-- areas decide; without them 60 km from the base; without coordinates
-- the name of the town.
--
-- LIMITS, because the form takes any address without proof that it
-- belongs to whoever typed it:
--   • one such email a day to an address, 20 a day in all, inside the
--     70 a day of migration 070
--   • the email never repeats the text somebody typed as the place
--   • visitors can fill in only the columns of the form
--   • requests are deleted after a year
-- Never to made-up addresses, never because of made-up professionals.
--
-- ORDER: after 070, before the function send-notification-emails.
-- Safe to run again.
-- =============================================================

ALTER TABLE public.notification_requests
  ADD COLUMN IF NOT EXISTS lat            double precision,
  ADD COLUMN IF NOT EXISTS lng            double precision,
  ADD COLUMN IF NOT EXISTS area_ids       text[] NOT NULL DEFAULT '{}',  -- areasOfPlace() in lib/areas.ts
  ADD COLUMN IF NOT EXISTS locale         text   NOT NULL DEFAULT 'el',
  ADD COLUMN IF NOT EXISTS email_attempts int    NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS email_tried_at timestamptz;

ALTER TABLE public.notification_requests DROP CONSTRAINT IF EXISTS notification_requests_place_check;
ALTER TABLE public.notification_requests ADD CONSTRAINT notification_requests_place_check CHECK (
  locale IN ('el', 'en')
  AND cardinality(area_ids) <= 100 AND length(array_to_string(area_ids, '')) <= 4000
  AND (lat IS NULL) = (lng IS NULL)
  AND (lat IS NULL OR (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)));

-- The form writes these and nothing else, e.g. not "already notified"
REVOKE INSERT ON public.notification_requests FROM anon, authenticated;
GRANT  INSERT (email, category_id, location, lat, lng, area_ids, locale) ON public.notification_requests TO anon, authenticated;

/* The same two groups as in lib/demo.ts */
CREATE OR REPLACE FUNCTION public.is_demo_professional(p_id uuid)
RETURNS boolean
LANGUAGE sql IMMUTABLE
AS $$
  SELECT p_id::text LIKE 'd0000000-%'
      OR p_id BETWEEN 'a1000000-0000-0000-0000-000000000001' AND 'a1000000-0000-0000-0000-000000000008';
$$;

/* "Γλυφάδα, Αττική" and "γλυφαδα" are the same town: normalize() in lib/location.ts */
CREATE OR REPLACE FUNCTION public.town_name(p_text text)
RETURNS text
LANGUAGE sql IMMUTABLE
AS $$
  SELECT translate(lower(trim(split_part(p_text, ',', 1))), 'άέήίόύώϊϋΐΰ', 'αεηιουωιυιυ');
$$;

/* Requests whose professional has come */
CREATE OR REPLACE FUNCTION public.matched_requests()
RETURNS SETOF public.notification_requests
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.* FROM notification_requests r
  JOIN categories c ON c.id = r.category_id AND c.active
  WHERE r.notified_at IS NULL
    AND r.email NOT ILIKE '%.invalid'
    AND EXISTS (
      SELECT 1 FROM professionals p
      LEFT JOIN auth.users u ON u.id = p.user_id
      WHERE p.category_id = r.category_id
        AND p.created_at > r.created_at AND p.created_at < now() - interval '1 hour'
        AND p.status = 'active' AND p.profile_complete AND p.deleted_at IS NULL
        AND NOT is_demo_professional(p.id) AND coalesce(u.email, '') NOT ILIKE '%.invalid'
        AND NOT coalesce(current_date BETWEEN p.vacation_start AND p.vacation_end, false)
        AND p.id NOT IN (SELECT x FROM expired_professional_ids() x WHERE x IS NOT NULL)
        AND CASE
          WHEN r.location = '' THEN true
          WHEN r.area_ids <> '{}' AND EXISTS (SELECT 1 FROM professional_areas a WHERE a.professional_id = p.id)
            THEN EXISTS (SELECT 1 FROM professional_areas a WHERE a.professional_id = p.id AND a.area_id = ANY (r.area_ids))
          WHEN r.lat IS NOT NULL AND p.lat IS NOT NULL AND p.lng IS NOT NULL
            THEN 12742 * asin(least(1, sqrt(
                   power(sin(radians(p.lat - r.lat) / 2), 2)
                   + cos(radians(r.lat)) * cos(radians(p.lat)) * power(sin(radians(p.lng - r.lng) / 2), 2)))) <= 60
          ELSE town_name(p.city) = town_name(r.location)
        END);
$$;
REVOKE EXECUTE ON FUNCTION public.matched_requests() FROM PUBLIC, anon, authenticated;

/* As in 070, with these emails counted too */
CREATE OR REPLACE FUNCTION public.emails_sent_today()
RETURNS int
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH today AS (SELECT date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' AS start)
  SELECT ((SELECT count(*) FROM notifications, today WHERE email_status IN ('sent', 'sending') AND email_tried_at >= start)
        + (SELECT count(*) FROM notification_requests, today WHERE notified_at >= start))::int;
$$;
REVOKE EXECUTE ON FUNCTION public.emails_sent_today() FROM PUBLIC, anon, authenticated;

/* Hands out the next request to write to, to one caller only, or nothing. Tries and pauses as in 070 */
CREATE OR REPLACE FUNCTION public.claim_professional_alert()
RETURNS TABLE (id uuid, email text, category_id text, name_el text, name_en text, location text, lat double precision, lng double precision, locale text, attempts int)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('claim_email'));
  IF emails_sent_today() >= 70 OR (
    SELECT count(*) >= 20 FROM notification_requests n
    WHERE n.notified_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') THEN
    RETURN;
  END IF;

  RETURN QUERY
  UPDATE notification_requests r
  SET email_attempts = r.email_attempts + 1, email_tried_at = now()
  FROM categories c
  WHERE c.id = r.category_id AND r.id = (
    SELECT m.id FROM matched_requests() m
    WHERE m.email_attempts < 5
      AND (m.email_tried_at IS NULL OR m.email_tried_at < now() -
           (ARRAY['0', '5 minutes', '15 minutes', '1 hour', '4 hours'])[m.email_attempts + 1]::interval)
      -- One a day to an address, also while another one is on its way
      AND NOT EXISTS (
        SELECT 1 FROM notification_requests o
        WHERE lower(o.email) = lower(m.email) AND o.id <> m.id
          AND (o.notified_at > now() - interval '1 day' OR (o.notified_at IS NULL AND o.email_tried_at > now() - interval '10 minutes')))
    ORDER BY m.created_at, m.id
    LIMIT 1)
  RETURNING r.id, r.email, r.category_id, c.name_el, c.name_en, r.location, r.lat, r.lng, r.locale, r.email_attempts;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_professional_alert() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.claim_professional_alert() TO service_role;

/* The site holds the key of the mail service, so we knock on its door, as in 031 */
CREATE OR REPLACE FUNCTION public.run_professional_alerts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM notification_requests WHERE created_at < now() - interval '1 year';
  IF EXISTS (SELECT 1 FROM matched_requests() WHERE email_attempts < 5)
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    EXECUTE $net$SELECT net.http_post(url := 'https://www.trustia.gr/api/notifications/send', body := '{}'::jsonb)$net$;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.run_professional_alerts() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('professional-alerts', '7-59/15 * * * *', 'SELECT public.run_professional_alerts()');
