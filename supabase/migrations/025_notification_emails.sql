-- =============================================================
-- 025_notification_emails.sql
-- =============================================================
-- Every new notification also goes out as an email (lib/email/).
--
-- notifications.email_status says what happened to the email:
--   pending  not looked at yet          sending  taken by one server
--   sent     handed to the mail service failed   refused by it
--   skipped  switched off, a made-up address, or older than this file
--
-- The choice of each person is in email_unsubscribes, which exists
-- since 001: a row there means "no emails", no row means "yes".
--
-- Existing notifications become "skipped", so nobody gets old news.
-- Safe to run again.
-- =============================================================

ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS email_status text NOT NULL DEFAULT 'skipped';
ALTER TABLE public.notifications ALTER COLUMN email_status SET DEFAULT 'pending';

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_email_status_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_email_status_check
  CHECK (email_status IN ('pending', 'sending', 'sent', 'failed', 'skipped'));

CREATE INDEX IF NOT EXISTS idx_notifications_email_pending
  ON public.notifications (created_at) WHERE email_status = 'pending';

-- People may only mark their notifications as read. Without this they
-- could write any text into one and have the site email it.
REVOKE UPDATE ON public.notifications FROM anon, authenticated;
GRANT  UPDATE (read) ON public.notifications TO authenticated;

-- One choice per person
DELETE FROM public.email_unsubscribes a USING public.email_unsubscribes b
  WHERE a.user_id = b.user_id AND a.ctid > b.ctid;
CREATE UNIQUE INDEX IF NOT EXISTS email_unsubscribes_user_id_key ON public.email_unsubscribes (user_id);
