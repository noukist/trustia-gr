-- =============================================================
-- 119: an address that is dead is not saved a second time
-- =============================================================
-- Google and Apple tell us when the address of a device is gone (404,
-- 410), and we delete it. But the browser does not know: it still shows
-- "on" and gives us the same address at the next visit. So the person
-- believed that notifications come, and none did (first test on a real
-- Android, 24 December).
--
--   1. dead_push_addresses   the fingerprint of each dead address
--   2. push_device_gone()    the sender deletes the device through this
--   3. save_push_device()    refuses a dead one: 'gone_address'. The site
--                            then asks the browser for a new address
--   4. send_test_push()      a test that never left does not make the
--                            person wait 30 seconds for the next one
--   5. push_on_elsewhere()   yes or no: are they on, on another device of
--                            mine? On an iPhone the icon and Safari know
--                            nothing of each other, so Safari kept asking
--
-- Needs 038. Works with the code that is live: there "gone_address" only
-- means that the old address is not saved. Deletes nothing. Safe to run again.
-- To go back: run save_push_device() and send_test_push() of 038 again.
-- =============================================================

-- ── 1. The dead ones ──────────────────────────────────────────
-- Only a fingerprint, without a person: the address itself is a secret
CREATE TABLE IF NOT EXISTS private.dead_push_addresses (
  fingerprint bytea PRIMARY KEY,
  died_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.dead_push_addresses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.dead_push_addresses FROM PUBLIC, anon, authenticated;

-- ── 2. Told by the push service ───────────────────────────────
CREATE OR REPLACE FUNCTION public.push_device_gone(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  address text;
BEGIN
  DELETE FROM push_devices WHERE id = p_id RETURNING endpoint INTO address;
  IF address IS NULL THEN RETURN; END IF; -- another run was faster
  INSERT INTO private.dead_push_addresses (fingerprint) VALUES (sha256(convert_to(address, 'UTF8')))
  ON CONFLICT (fingerprint) DO UPDATE SET died_at = now();
  -- A browser that was not opened for a year finds out with the next message
  DELETE FROM private.dead_push_addresses WHERE died_at < now() - interval '1 year';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.push_device_gone(uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.push_device_gone(uuid) TO service_role;

-- ── 3. Saving a device ────────────────────────────────────────
-- As in 038, plus the check for a dead address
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
  IF EXISTS (SELECT 1 FROM private.dead_push_addresses WHERE fingerprint = sha256(convert_to(p_endpoint, 'UTF8'))) THEN
    RAISE EXCEPTION 'gone_address';
  END IF;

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

-- ── 4. "Send me a test" ───────────────────────────────────────
-- As in 038, except which earlier test counts, and that it returns the
-- id, so that the page can see what became of it
DROP FUNCTION IF EXISTS public.send_test_push();
CREATE FUNCTION public.send_test_push()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  en boolean := coalesce((SELECT language = 'en' FROM customers WHERE user_id = me), false);
  test uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM push_devices WHERE user_id = me) THEN RAISE EXCEPTION 'no_device'; END IF;
  -- Two presses at once must not pass the check together
  PERFORM pg_advisory_xact_lock(hashtextextended('test_push:' || me::text, 0));
  -- "skipped": it had no living address to go to, so nobody was disturbed
  IF EXISTS (SELECT 1 FROM notifications WHERE user_id = me AND kind = 'push_test' AND push_status <> 'skipped' AND created_at > now() - interval '30 seconds') THEN
    RAISE EXCEPTION 'too_soon';
  END IF;
  DELETE FROM notifications WHERE user_id = me AND kind = 'push_test'; -- no pile of old tests
  INSERT INTO notifications (user_id, title, body, link, channel, kind, read, email_status)
  VALUES (me,
    CASE WHEN en THEN 'It works!' ELSE 'Δουλεύει!' END,
    CASE WHEN en THEN 'This is how you will hear about your appointments.' ELSE 'Έτσι θα μαθαίνεις τα νέα για τα ραντεβού σου.' END,
    '/my-bookings', 'inbox', 'push_test', true, 'skipped')
  RETURNING id INTO test;
  RETURN test;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.send_test_push() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.send_test_push() TO authenticated;

-- ── 5. On, but on another device ──────────────────────────────
-- Only yes or no, and only about oneself. p_endpoint: this device, if it has one
CREATE OR REPLACE FUNCTION public.push_on_elsewhere(p_endpoint text DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM push_devices WHERE user_id = auth.uid() AND endpoint IS DISTINCT FROM p_endpoint) $$;
REVOKE EXECUTE ON FUNCTION public.push_on_elsewhere(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.push_on_elsewhere(text) TO authenticated;
