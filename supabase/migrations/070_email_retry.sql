-- =============================================================
-- 070_email_retry.sql
-- =============================================================
-- An email that could not leave is tried again, and part of the 100
-- emails a day of the free plan is kept free.
--
-- UNTIL NOW one refusal of the mail service (a busy minute, no more
-- emails for today) marked an email as failed for good, and an email
-- whose sender stopped half-way stayed "sending" for ever.
--
-- NOW
--   • up to 5 tries: at once, then after 5 minutes, 15 minutes, 1 hour
--     and 4 hours. After a day it is no longer news and is given up.
--   • notifications use at most 70 emails a day. The other 30 are for
--     new accounts, forgotten passwords and answers from the inbox: a
--     busy day of bookings must not lock out a new customer.
--   • a welcome and the yearly service reminder wait behind news about a booking.
-- The day is counted in UTC, as Resend counts it.
--
-- ORDER: this file, then the function send-notification-emails.
-- The older function keeps working after this file. Safe to run again.
-- =============================================================

ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS email_attempts int NOT NULL DEFAULT 0;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS email_tried_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_notifications_email_tried
  ON public.notifications (email_tried_at) WHERE email_tried_at IS NOT NULL;

/* How many emails of ours left today. The limit itself is in claim_notification_email */
CREATE OR REPLACE FUNCTION public.emails_sent_today()
RETURNS int
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*)::int FROM notifications
  WHERE email_status IN ('sent', 'sending')
    AND email_tried_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
$$;
REVOKE EXECUTE ON FUNCTION public.emails_sent_today() FROM PUBLIC, anon, authenticated;

/* Hands out the next email whose turn it is, to one caller only, or nothing */
CREATE OR REPLACE FUNCTION public.claim_notification_email()
RETURNS TABLE (id uuid, user_id uuid, title text, body text, link text, kind text, booking_id uuid, attempts int)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- One at a time, so that two callers cannot both take the last email of the day
  PERFORM pg_advisory_xact_lock(hashtext('claim_email'));
  IF emails_sent_today() >= 70 THEN
    RETURN;
  END IF;

  RETURN QUERY
  UPDATE notifications n
  SET email_status = 'sending', email_attempts = n.email_attempts + 1, email_tried_at = now()
  WHERE n.id = (
    SELECT w.id FROM notifications w
    WHERE w.email_status = 'pending'
      AND w.created_at > now() - interval '24 hours'
      AND w.email_attempts < 5
      AND (w.email_tried_at IS NULL OR w.email_tried_at < now() -
           (ARRAY['0', '5 minutes', '15 minutes', '1 hour', '4 hours'])[w.email_attempts + 1]::interval)
    ORDER BY coalesce(w.kind LIKE 'welcome%' OR w.kind = 'service_reminder', false), w.created_at, w.id
    LIMIT 1)
  RETURNING n.id, n.user_id, n.title, n.body, n.link, n.kind, n.booking_id, n.email_attempts;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_notification_email() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.claim_notification_email() TO service_role;

/* Every 5 minutes: frees what a stopped sender left behind, gives up what is too old.
   What becomes "pending" here is sent by the knock of run_booking_clock (031). */
CREATE OR REPLACE FUNCTION public.tidy_notification_emails()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE notifications SET email_status = 'pending'
  WHERE email_status = 'sending' AND email_attempts < 5
    AND created_at > now() - interval '24 hours'
    AND coalesce(email_tried_at, created_at) < now() - interval '10 minutes';

  UPDATE notifications SET email_status = 'failed'
  WHERE (email_status = 'pending' AND (created_at <= now() - interval '24 hours' OR email_attempts >= 5))
     OR (email_status = 'sending' AND coalesce(email_tried_at, created_at) < now() - interval '10 minutes');
$$;
REVOKE EXECUTE ON FUNCTION public.tidy_notification_emails() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('tidy-emails', '*/5 * * * *', 'SELECT public.tidy_notification_emails()');
