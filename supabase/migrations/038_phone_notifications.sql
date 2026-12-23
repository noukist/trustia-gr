-- =============================================================
-- 038_phone_notifications.sql
-- =============================================================
-- Every notification also reaches the phones (or computers) whose
-- owner switched phone notifications on. "Web push": free, no app store,
-- no SMS. The sending is in supabase/functions/send-notification-emails.
--
--   1. push_keys      the pair of keys that proves a message is from us
--   2. push_devices   which device belongs to whom
--   3. push_status    what happened to each notification on the phone
--   4. a test message to oneself
--
-- An email still goes out as before; the phone is on top of it.
-- Safe to run again.
-- =============================================================

-- ── 1. Our keys ───────────────────────────────────────────────
-- The function makes them the first time it runs, so nobody ever copies
-- or sees the private one. DO NOT delete the row: every phone is tied to
-- this key and would have to be switched on again.
CREATE TABLE IF NOT EXISTS public.push_keys (
  one         boolean PRIMARY KEY DEFAULT true CHECK (one), -- a single row
  public_key  text NOT NULL,
  private_key text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.push_keys ENABLE ROW LEVEL SECURITY; -- and no policy: nobody signed in reads it
REVOKE ALL ON public.push_keys FROM anon, authenticated;
GRANT ALL ON public.push_keys TO service_role; -- the function that sends

-- The public half, which the browser needs to switch a phone on
CREATE OR REPLACE FUNCTION public.push_public_key()
RETURNS text
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$ SELECT public_key FROM push_keys $$;
REVOKE EXECUTE ON FUNCTION public.push_public_key() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.push_public_key() TO authenticated;

-- ── 2. The devices ────────────────────────────────────────────
-- endpoint is a secret address at Google, Apple, Mozilla or Microsoft:
-- whoever knows it, together with our key, can reach the phone. So no
-- table rights at all; a browser goes through the functions below.
CREATE TABLE IF NOT EXISTS public.push_devices (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint   text NOT NULL UNIQUE,
  p256dh     text NOT NULL, -- with these two only that device can read the message
  auth       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_devices_user ON public.push_devices (user_id, updated_at DESC);
ALTER TABLE public.push_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_devices FROM anon, authenticated;
GRANT ALL ON public.push_devices TO service_role;

CREATE OR REPLACE FUNCTION public.save_push_device(p_endpoint text, p_p256dh text, p_auth text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501'; END IF;
  -- Our server will call this address, so only the known push services:
  -- otherwise anyone could point it at any machine on the internet
  IF length(p_endpoint) > 1000 OR p_endpoint !~
     '^https://(fcm\.googleapis\.com|jmt17\.google\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)/[A-Za-z0-9_\-./:=?&%+~]+$' THEN
    RAISE EXCEPTION 'unknown_push_service';
  END IF;
  IF p_p256dh !~ '^[A-Za-z0-9_-]{87}=?$' OR p_auth !~ '^[A-Za-z0-9_-]{22}(==)?$' THEN RAISE EXCEPTION 'bad_keys'; END IF;

  -- A device has one owner: the person signed in on it now. Somebody who
  -- used it before must not have their news shown to the next one.
  INSERT INTO push_devices (user_id, endpoint, p256dh, auth) VALUES (auth.uid(), p_endpoint, p_p256dh, p_auth)
  ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();

  -- Ten devices are plenty; the ones not seen for longest go first
  DELETE FROM push_devices WHERE id IN (
    SELECT id FROM push_devices WHERE user_id = auth.uid() ORDER BY updated_at DESC, id OFFSET 10);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.save_push_device(text, text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.save_push_device(text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.remove_push_device(p_endpoint text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$ DELETE FROM push_devices WHERE endpoint = p_endpoint AND user_id = auth.uid() $$;
REVOKE EXECUTE ON FUNCTION public.remove_push_device(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.remove_push_device(text) TO authenticated;

-- ── 3. What happened to each notification ─────────────────────
-- Same words as email_status (025). "sent" = the push service took it,
-- not that somebody read it. Older notifications: skipped.
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS push_status text NOT NULL DEFAULT 'skipped';
ALTER TABLE public.notifications ALTER COLUMN push_status SET DEFAULT 'pending';
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_push_status_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_push_status_check
  CHECK (push_status IN ('pending', 'sending', 'sent', 'failed', 'skipped'));
CREATE INDEX IF NOT EXISTS idx_notifications_push_pending
  ON public.notifications (created_at) WHERE push_status = 'pending';

-- ── 4. "Send me a test" ───────────────────────────────────────
-- Only to oneself, with a fixed text, once every 30 seconds.
CREATE OR REPLACE FUNCTION public.send_test_push()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  en boolean := coalesce((SELECT language = 'en' FROM customers WHERE user_id = me), false);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM push_devices WHERE user_id = me) THEN RAISE EXCEPTION 'no_device'; END IF;
  -- Two presses at once must not pass the check together
  PERFORM pg_advisory_xact_lock(hashtextextended('test_push:' || me::text, 0));
  IF EXISTS (SELECT 1 FROM notifications WHERE user_id = me AND kind = 'push_test' AND created_at > now() - interval '30 seconds') THEN
    RAISE EXCEPTION 'too_soon';
  END IF;
  DELETE FROM notifications WHERE user_id = me AND kind = 'push_test'; -- no pile of old tests
  INSERT INTO notifications (user_id, title, body, link, channel, kind, read, email_status)
  VALUES (me,
    CASE WHEN en THEN 'It works!' ELSE 'Δουλεύει!' END,
    CASE WHEN en THEN 'This is how you will hear about your appointments.' ELSE 'Έτσι θα μαθαίνεις τα νέα για τα ραντεβού σου.' END,
    '/my-bookings', 'inbox', 'push_test', true, 'skipped');
END;
$$;
REVOKE EXECUTE ON FUNCTION public.send_test_push() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.send_test_push() TO authenticated;
