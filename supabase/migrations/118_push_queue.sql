-- =============================================================
-- 118: a phone notification leaves at once, and none is forgotten
-- =============================================================
-- What went wrong on live on 24 December: every notification waited for
-- the phone, also those of people who have no device. The sender took the
-- 50 oldest, all of them such rows, and the one that mattered stayed
-- behind them. And nobody came back for it, because the clock knocks on
-- the site only when an EMAIL is waiting.
--
--   1. No device, no queue: the notification is "skipped" from the start.
--   2. Every minute: if one is still waiting, knock on the site.
--
-- Needs 038. Works with the code that is live. Deletes nothing. Safe to run again.
-- To go back: DROP TRIGGER trg_push_only_with_device ON public.notifications;
--             SELECT cron.unschedule('waiting-pushes');
-- =============================================================

-- ── 1. Only people with a device wait ─────────────────────────
-- SECURITY DEFINER: nobody signed in may read push_devices
CREATE OR REPLACE FUNCTION private.push_only_with_device()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.push_devices d WHERE d.user_id = NEW.user_id) THEN
    NEW.push_status := 'skipped';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.push_only_with_device() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_push_only_with_device ON public.notifications;
CREATE TRIGGER trg_push_only_with_device BEFORE INSERT ON public.notifications
  FOR EACH ROW WHEN (NEW.push_status = 'pending') EXECUTE FUNCTION private.push_only_with_device();

-- Those already in the queue: the same rule, and no news older than a day
UPDATE public.notifications n SET push_status = 'skipped'
WHERE n.push_status = 'pending'
  AND (n.created_at < now() - interval '24 hours'
       OR NOT EXISTS (SELECT 1 FROM public.push_devices d WHERE d.user_id = n.user_id));

-- ── 2. Somebody comes back for the ones left behind ───────────
-- A new notification is sent by the page that caused it. After 20 seconds
-- it is late. The address only sends what is already waiting here. Older
-- than a day: the sender leaves it too (MAX_AGE_MS in push.ts).
CREATE OR REPLACE FUNCTION private.knock_for_pushes()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.notifications
                 WHERE push_status = 'pending' AND created_at BETWEEN now() - interval '24 hours' AND now() - interval '20 seconds') THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'pg_net') THEN
    EXECUTE $net$SELECT net.http_post(url := 'https://www.trustia.gr/api/notifications/send', body := '{}'::jsonb)$net$;
  END IF;
  RETURN true;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.knock_for_pushes() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('waiting-pushes', '* * * * *', 'SELECT private.knock_for_pushes()');
