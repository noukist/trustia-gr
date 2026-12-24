-- =============================================================
-- 151_danger_reports.sql: anybody can report, and danger reaches us at once
-- =============================================================
-- Regulation (EU) 2022/2065, article 16: anybody can tell us about
-- something wrong on the site, without an account. Article 18: we act at
-- once when somebody's life or safety is at risk.
--
--   1. a report can come from a visitor, who may leave an email
--   2. submit_report() is the way in for everybody (components/professional/ReportModal.tsx)
--   3. a report of danger writes a notification to every member of staff
--      who can do something about it. It goes to phones and as an email, past
--      the setting that switches emails off and past the 70 emails a day
--      The same for `customer_danger`, a professional about a customer (157)
--   4. the list of the admin begins with danger and shows the email
--
-- LIMITS. A first report of danger about somebody is always kept and
-- always announced, however many others are written. After it:
--   • more about the same professional are kept, up to 20 open ones, and
--     announced again only 6 hours later
--   • after 10 alerts in an hour, or about 20 emails in a day to all the
--     staff together, one last email says that there are many, and the
--     other emails keep their place in the day. The phone keeps ringing
--   • visitors together write 60 an hour about danger and 60 with other
--     reasons; a signed-in person 10 a day, as in 086, danger not counted
--
-- NEEDS 086, 070 and 038. Before the function send-notification-emails.
-- Safe to run again.
-- =============================================================

-- ── 1. Reports without an account ────────────────────────────
ALTER TABLE public.reports ALTER COLUMN reporter_id DROP NOT NULL;
ALTER TABLE public.reports ADD COLUMN IF NOT EXISTS reporter_email text;
ALTER TABLE public.reports DROP CONSTRAINT IF EXISTS reports_reporter_email_valid;
ALTER TABLE public.reports ADD  CONSTRAINT reports_reporter_email_valid CHECK (
  reporter_email IS NULL OR (length(reporter_email) <= 254 AND reporter_email ~ '^[^[:space:]@,;:<>()"\\]+@[^[:space:]@,;:<>()"\\]+\.[^[:space:]@,;:<>()"\\]+$'));
CREATE INDEX IF NOT EXISTS idx_reports_open_target ON public.reports (target_id) WHERE status = 'pending';

-- ── 2. The way in ────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.submit_report(p_type text, p_id uuid, p_reason text, p_details text DEFAULT NULL, p_email text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_me     uuid    := auth.uid();
  v_danger boolean := p_reason = 'danger';
  v_email  text    := CASE WHEN v_me IS NULL THEN nullif(lower(btrim(p_email)), '') END; -- we know where to find the others
BEGIN
  IF p_reason IS NULL OR p_type IS NULL OR NOT (CASE p_type
       WHEN 'professional' THEN p_reason IN ('danger', 'identity', 'fake_info', 'inappropriate', 'scam', 'spam', 'other')
       WHEN 'review'       THEN p_reason IN ('danger', 'not_customer', 'inappropriate', 'personal_info', 'spam', 'other')
       ELSE false END) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  -- Only about what the site shows
  IF NOT (CASE p_type
       WHEN 'professional' THEN EXISTS (SELECT 1 FROM public.professionals p WHERE p.id = p_id AND p.deleted_at IS NULL)
       ELSE EXISTS (SELECT 1 FROM public.reviews r WHERE r.id = p_id AND r.deleted_at IS NULL) END) THEN
    RAISE EXCEPTION 'not_found';
  END IF;

  -- One after the other: all visitors share one limit, a person has their own
  PERFORM pg_advisory_xact_lock(hashtextextended('report' || coalesce(v_me::text, ''), 0));

  -- The same person about the same thing. Danger can still follow another reason
  IF v_me IS NOT NULL AND EXISTS (SELECT 1 FROM public.reports r WHERE r.reporter_id = v_me AND r.target_type = p_type
       AND r.target_id = p_id AND r.status = 'pending' AND (NOT v_danger OR r.reason = 'danger')) THEN
    RAISE EXCEPTION 'already_reported';
  END IF;

  IF v_danger THEN
    -- Twenty others have said it and nobody has settled it yet: it is at the top of the list
    IF (SELECT count(*) FROM public.reports r WHERE r.target_id = p_id AND r.reason = 'danger' AND r.status = 'pending') >= 20 THEN
      RETURN;
    END IF;
    IF v_me IS NULL AND (SELECT count(*) FROM public.reports r WHERE r.reporter_id IS NULL AND r.reason = 'danger'
         AND r.created_at > now() - interval '1 hour') >= 60 THEN
      RAISE EXCEPTION 'too_many_now';
    END IF;
  ELSIF v_me IS NOT NULL THEN
    IF (SELECT count(*) FROM public.reports r WHERE r.reporter_id = v_me AND r.created_at > now() - interval '24 hours') >= 10 THEN
      RAISE EXCEPTION 'too_many';
    END IF;
  ELSIF (SELECT count(*) FROM public.reports r WHERE r.reporter_id IS NULL AND r.reason NOT IN ('danger', 'many_reviews') -- the second is written by the system (140)
         AND r.created_at > now() - interval '1 hour') >= 60 THEN
    RAISE EXCEPTION 'too_many_now';
  END IF;

  INSERT INTO public.reports (reporter_id, reporter_email, target_type, target_id, reason, details)
  VALUES (v_me, v_email, p_type, p_id, p_reason, nullif(btrim(left(p_details, 2000)), ''));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.submit_report(text, uuid, text, text, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.submit_report(text, uuid, text, text, text) TO anon, authenticated;

-- ── 3. The alert ─────────────────────────────────────────────
-- Who can act: a Global admin, whoever handles the reports of the category,
-- and whoever may hide a dangerous profile (the right `pros.hide`)
CREATE OR REPLACE FUNCTION private.danger_staff(p_professional uuid)
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT DISTINCT ur.user_id
  FROM public.user_roles ur
  JOIN public.roles r ON r.id = ur.role_id
  LEFT JOIN public.professionals p ON p.id = p_professional
  LEFT JOIN public.categories    c ON c.id = p.category_id
  LEFT JOIN public.role_permissions rp ON rp.role_id = ur.role_id AND rp.permission IN ('reports.handle', 'pros.hide')
  WHERE r.is_system
     OR rp.scope_type = 'all'
     OR (rp.scope_type = 'tier'     AND rp.scope_id = c.tier::text)
     OR (rp.scope_type = 'category' AND rp.scope_id = c.id::text);
$$;
REVOKE EXECUTE ON FUNCTION private.danger_staff(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.announce_danger()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pro  uuid := private.report_professional(NEW.target_type, NEW.target_id);
  v_name text;
  v_hour int;
  v_left int;  -- emails about danger that may still leave today, to all the staff together
  v_last boolean;
BEGIN
  -- Two at the same moment are one alert
  PERFORM pg_advisory_xact_lock(hashtextextended('announce_danger', 0));
  IF EXISTS (SELECT 1 FROM public.reports r WHERE r.target_id = NEW.target_id AND r.reason = NEW.reason AND r.id <> NEW.id
             AND r.status = 'pending' AND r.created_at > now() - interval '6 hours') THEN
    RETURN NULL;
  END IF;

  SELECT concat_ws(' ', p.first_name, p.last_name) INTO v_name FROM public.professionals p WHERE p.id = v_pro;
  SELECT coalesce(max(n), 0) INTO v_hour FROM (
    SELECT count(*) AS n FROM public.notifications
    WHERE kind = 'danger_report' AND created_at > now() - interval '1 hour' GROUP BY user_id) alerts;
  SELECT 20 - count(*) INTO v_left FROM public.notifications
  WHERE kind = 'danger_report' AND created_at > now() - interval '24 hours' AND email_status IS DISTINCT FROM 'skipped';
  -- The next alert would find no place left: this one says so
  v_last := v_hour = 10 OR v_left <= (SELECT count(*) FROM private.danger_staff(v_pro));

  -- The words of the visitor are not in it: an email of ours carries only our own
  INSERT INTO public.notifications (user_id, title, body, link, kind, email_status)
  SELECT s, 'Αναφορά κινδύνου',
         CASE WHEN v_last THEN 'Έρχονται πολλές αναφορές κινδύνου μαζί, και σταματάμε για λίγο τα email. Οι επόμενες φαίνονται στο site και στο κινητό. Άνοιξε τη λίστα τώρα.'
              WHEN NEW.reason = 'customer_danger' THEN 'Ο επαγγελματίας «' || coalesce(nullif(v_name, ''), 'χωρίς όνομα') || '» έγραψε ότι κινδύνεψε από πελάτη. Δες το τώρα.'
              WHEN NEW.target_type = 'review' THEN 'Κάποιος έγραψε ότι υπάρχει κίνδυνος, σε κριτική για «' || coalesce(nullif(v_name, ''), 'χωρίς όνομα') || '». Δες το τώρα.'
              ELSE 'Κάποιος έγραψε ότι υπάρχει κίνδυνος με το προφίλ «' || coalesce(nullif(v_name, ''), 'χωρίς όνομα') || '». Δες το τώρα.' END,
         '/admin?tab=reports', 'danger_report', CASE WHEN v_hour > 10 OR v_left <= 0 THEN 'skipped' ELSE 'pending' END
  FROM private.danger_staff(v_pro) s;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.announce_danger() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_announce_danger ON public.reports;
CREATE TRIGGER trg_announce_danger AFTER INSERT ON public.reports
  FOR EACH ROW WHEN (NEW.reason IN ('danger', 'customer_danger')) EXECUTE FUNCTION private.announce_danger();

-- As in 070, but danger goes first and does not wait for tomorrow
CREATE OR REPLACE FUNCTION public.claim_notification_email()
RETURNS TABLE (id uuid, user_id uuid, title text, body text, link text, kind text, booking_id uuid, attempts int)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_full boolean;
BEGIN
  -- One at a time, so that two callers cannot both take the last email of the day
  PERFORM pg_advisory_xact_lock(hashtext('claim_email'));
  v_full := emails_sent_today() >= 70;

  RETURN QUERY
  UPDATE notifications n
  SET email_status = 'sending', email_attempts = n.email_attempts + 1, email_tried_at = now()
  WHERE n.id = (
    SELECT w.id FROM notifications w
    WHERE w.email_status = 'pending'
      AND (NOT v_full OR w.kind = 'danger_report')
      AND w.created_at > now() - interval '24 hours'
      AND w.email_attempts < 5
      AND (w.email_tried_at IS NULL OR w.email_tried_at < now() -
           (ARRAY['0', '5 minutes', '15 minutes', '1 hour', '4 hours'])[w.email_attempts + 1]::interval)
    ORDER BY (w.kind = 'danger_report') IS NOT TRUE,
             coalesce(w.kind LIKE 'welcome%' OR w.kind = 'service_reminder', false), w.created_at, w.id
    LIMIT 1)
  RETURNING n.id, n.user_id, n.title, n.body, n.link, n.kind, n.booking_id, n.email_attempts;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_notification_email() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.claim_notification_email() TO service_role;

-- ── 4. What the admin page shows. As in 086, plus the email ──
DROP FUNCTION IF EXISTS public.staff_reports(); -- more columns need a new function
CREATE FUNCTION public.staff_reports()
RETURNS TABLE (id uuid, reason text, details text, status public.report_status, created_at timestamptz,
               professional_name text, professional_slug text, booking_date date, booking_customer text,
               review_id uuid, review_rating integer, review_text text, review_down text,
               reporter_email text, by_visitor boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.id, r.reason, r.details, r.status, r.created_at,
         nullif(concat_ws(' ', p.first_name, p.last_name), ''), p.slug::text, b.booking_date, b.customer_name,
         v.id, v.rating::integer, v.text, CASE WHEN v.status = 'removed' THEN v.removed_reason END, -- see 105
         r.reporter_email, r.reporter_id IS NULL AND r.reason <> 'many_reviews'
  FROM public.reports r
  LEFT JOIN public.professionals p ON p.id = private.report_professional(r.target_type, r.target_id)
  LEFT JOIN public.bookings b ON r.target_type = 'booking' AND b.id = r.target_id
  LEFT JOIN public.reviews  v ON r.target_type = 'review'  AND v.id = r.target_id
  WHERE r.id IN (SELECT private.staff_report_ids())
  ORDER BY (r.status = 'pending' AND r.reason IN ('danger', 'customer_danger')) DESC, r.created_at DESC
  LIMIT 200;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_reports() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_reports() TO authenticated;
