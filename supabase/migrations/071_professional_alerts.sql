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
-- belongs to whoever typed it, so it could be used to bother a stranger:
--   • an address that nobody proved gets ONE such email in 30 days, and
--     has at most 3 open requests. Whoever is signed in and asks for
--     their own address gets one a day, and at most 10 open requests
--   • 20 a day in all, at most 10 of them to unproven addresses, inside
--     the 70 a day of migration 070
--   • every email has a link that stops them for good (/stop/<token>)
--   • "a+1@…" and "a@…" count as one address, and so do two spellings
--     of the same town
--   • the email never repeats the text somebody typed as the place
--   • the only way in is request_alert(). It answers the same whether the
--     request is new, repeated or refused, so that nobody can find out
--     what somebody else is looking for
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
  ADD COLUMN IF NOT EXISTS email_tried_at timestamptz,
  -- Asked by the signed-in owner of the address
  ADD COLUMN IF NOT EXISTS proven         boolean NOT NULL DEFAULT false;

/* What a request may hold. One place for the table and for the form below */
CREATE OR REPLACE FUNCTION public.is_valid_request(email text, location text, lat double precision, lng double precision, area_ids text[], locale text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT coalesce(
    -- One address, no spaces or line breaks, no list of addresses
    length(email) <= 254 AND email ~ '^[^[:space:][:cntrl:]@,;:<>()"\\]+@[^[:space:][:cntrl:]@,;:<>()"\\.]+(\.[^[:space:][:cntrl:]@,;:<>()"\\.]+)+$'
    AND length(location) <= 200
    AND locale IN ('el', 'en')
    AND cardinality(area_ids) <= 100 AND length(array_to_string(area_ids, '')) <= 4000
    AND (lat IS NULL) = (lng IS NULL)
    AND (lat IS NULL OR (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180)), false);
$$;
ALTER TABLE public.notification_requests DROP CONSTRAINT IF EXISTS notification_requests_valid;
ALTER TABLE public.notification_requests ADD CONSTRAINT notification_requests_valid
  CHECK (public.is_valid_request(email, location, lat, lng, area_ids, locale));

-- Nobody writes here directly any more: request_alert() below does
DROP POLICY IF EXISTS notification_requests_insert ON public.notification_requests;
REVOKE INSERT ON public.notification_requests FROM anon, authenticated;

/* The mailbox behind an address: "A.b+shop@Gmail.com" is ab@gmail.com */
CREATE OR REPLACE FUNCTION public.mailbox(p_email text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN host IN ('gmail.com', 'googlemail.com') THEN replace(name, '.', '') || '@gmail.com' ELSE name || '@' || host END
  FROM (SELECT split_part(split_part(lower(trim(p_email)), '@', 1), '+', 1) AS name, split_part(lower(trim(p_email)), '@', 2) AS host) parts;
$$;

-- One row for each mailbox we wrote to. The token is the link that stops the
-- emails. The address itself is not here, only a fingerprint of it, so that
-- "never again" can outlive the request. No rule and no right: only the
-- functions of this file, and the service role that sends, can touch it.
CREATE TABLE IF NOT EXISTS public.alert_mailboxes (
  fingerprint text        PRIMARY KEY,
  stop_token  uuid        NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  stopped_at  timestamptz
);
ALTER TABLE public.alert_mailboxes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.alert_mailboxes FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mailbox_fingerprint(p_email text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$ SELECT encode(sha256(convert_to(public.mailbox(p_email), 'UTF8')), 'hex'); $$;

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

/* The form. Says nothing about what was already there, on purpose */
CREATE OR REPLACE FUNCTION public.request_alert(
  p_email text, p_category text, p_location text DEFAULT '', p_lat double precision DEFAULT NULL,
  p_lng double precision DEFAULT NULL, p_area_ids text[] DEFAULT '{}', p_locale text DEFAULT 'el')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email    text    := lower(trim(p_email));
  v_location text    := trim(coalesce(p_location, ''));
  v_proven   boolean := EXISTS (SELECT 1 FROM auth.users u WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL AND lower(u.email) = v_email);
  v_locale   text    := CASE WHEN p_locale = 'en' THEN 'en' ELSE 'el' END;
  v_areas    text[]  := coalesce(p_area_ids, '{}');
  v_same     uuid;
BEGIN
  -- First of all, before any look at the table: an error that only new
  -- requests get would tell who is already there
  IF NOT is_valid_request(v_email, v_location, p_lat, p_lng, v_areas, v_locale) THEN
    RAISE EXCEPTION 'invalid_request' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM categories WHERE id = p_category AND active) THEN
    RAISE EXCEPTION 'unknown_category';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('request_alert'));
  -- For all unproven ones together, so it tells nothing about one address.
  -- Somebody who floods the form cannot close it for signed-in people
  IF NOT v_proven AND (SELECT count(*) FROM notification_requests WHERE NOT proven AND created_at > now() - interval '1 hour') >= 200 THEN
    RAISE EXCEPTION 'too_many_now';
  END IF;

  IF v_proven THEN -- The owner may change their mind
    UPDATE alert_mailboxes SET stopped_at = NULL WHERE fingerprint = mailbox_fingerprint(v_email);
  ELSIF EXISTS (SELECT 1 FROM alert_mailboxes WHERE fingerprint = mailbox_fingerprint(v_email) AND stopped_at IS NOT NULL) THEN
    RETURN;
  END IF;

  SELECT r.id INTO v_same FROM notification_requests r
  WHERE r.notified_at IS NULL AND r.category_id = p_category
    AND mailbox(r.email) = mailbox(v_email) AND town_name(r.location) = town_name(v_location) LIMIT 1;
  IF v_same IS NOT NULL THEN
    IF v_proven THEN UPDATE notification_requests SET proven = true, email = v_email WHERE id = v_same; END IF;
    RETURN;
  END IF;
  IF (SELECT count(*) FROM notification_requests r
      WHERE r.notified_at IS NULL AND r.proven = v_proven AND mailbox(r.email) = mailbox(v_email)) >= (CASE WHEN v_proven THEN 10 ELSE 3 END) THEN
    RETURN;
  END IF;

  -- The index of migration 018 refuses what was already answered for the same words
  INSERT INTO notification_requests (email, category_id, location, lat, lng, area_ids, locale, proven)
  VALUES (v_email, p_category, v_location, p_lat, p_lng, v_areas, v_locale, v_proven)
  ON CONFLICT DO NOTHING;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.request_alert(text, text, text, double precision, double precision, text[], text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.request_alert(text, text, text, double precision, double precision, text[], text) TO anon, authenticated;

/* The link in the email. The same answer for a token that does not exist */
CREATE OR REPLACE FUNCTION public.stop_alerts(p_token uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_mailbox text;
BEGIN
  UPDATE alert_mailboxes SET stopped_at = coalesce(stopped_at, now()) WHERE stop_token = p_token RETURNING fingerprint INTO v_mailbox;
  DELETE FROM notification_requests r WHERE v_mailbox IS NOT NULL AND r.notified_at IS NULL AND mailbox_fingerprint(r.email) = v_mailbox;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.stop_alerts(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.stop_alerts(uuid) TO anon, authenticated;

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
DROP FUNCTION IF EXISTS public.claim_professional_alert();
CREATE FUNCTION public.claim_professional_alert()
RETURNS TABLE (id uuid, email text, category_id text, name_el text, name_en text, location text, lat double precision, lng double precision, locale text, attempts int, stop_token uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today timestamptz := date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
  v_id    uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('claim_email'));
  IF emails_sent_today() >= 70 OR (SELECT count(*) FROM notification_requests n WHERE n.notified_at >= v_today) >= 20 THEN
    RETURN;
  END IF;

  SELECT m.id INTO v_id FROM matched_requests() m
  WHERE m.email_attempts < 5
    AND (m.email_tried_at IS NULL OR m.email_tried_at < now() -
         (ARRAY['0', '5 minutes', '15 minutes', '1 hour', '4 hours'])[m.email_attempts + 1]::interval)
    AND (m.proven OR (SELECT count(*) FROM notification_requests n WHERE n.notified_at >= v_today AND NOT n.proven) < 10)
    AND NOT EXISTS (SELECT 1 FROM alert_mailboxes a WHERE a.fingerprint = mailbox_fingerprint(m.email) AND a.stopped_at IS NOT NULL)
    -- The pause of a mailbox, also while another one is on its way
    AND NOT EXISTS (
      SELECT 1 FROM notification_requests o
      WHERE mailbox(o.email) = mailbox(m.email) AND o.id <> m.id
        AND (o.notified_at > now() - CASE WHEN m.proven THEN interval '1 day' ELSE interval '30 days' END
             OR (o.notified_at IS NULL AND o.email_tried_at > now() - interval '10 minutes')))
  ORDER BY m.proven DESC, m.created_at, m.id
  LIMIT 1;
  IF v_id IS NULL THEN RETURN; END IF;

  INSERT INTO alert_mailboxes (fingerprint)
  SELECT mailbox_fingerprint(r.email) FROM notification_requests r WHERE r.id = v_id
  ON CONFLICT DO NOTHING;

  RETURN QUERY
  UPDATE notification_requests r
  SET email_attempts = r.email_attempts + 1, email_tried_at = now()
  FROM categories c, alert_mailboxes a
  WHERE r.id = v_id AND c.id = r.category_id AND a.fingerprint = mailbox_fingerprint(r.email)
  RETURNING r.id, r.email, r.category_id, c.name_el, c.name_en, r.location, r.lat, r.lng, r.locale, r.email_attempts, a.stop_token;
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
  -- Without a request left there is no email whose link must work. A "stop" stays
  DELETE FROM alert_mailboxes a WHERE a.stopped_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM notification_requests r WHERE mailbox_fingerprint(r.email) = a.fingerprint);
  IF EXISTS (SELECT 1 FROM matched_requests() WHERE email_attempts < 5)
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    EXECUTE $net$SELECT net.http_post(url := 'https://www.trustia.gr/api/notifications/send', body := '{}'::jsonb)$net$;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.run_professional_alerts() FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.mailbox(text), public.mailbox_fingerprint(text) FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('professional-alerts', '7-59/15 * * * *', 'SELECT public.run_professional_alerts()');
