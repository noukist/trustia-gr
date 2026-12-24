-- =============================================================
-- 096_faster_reads.sql: the admin and the profiles stay fast as the site grows
-- =============================================================
-- Measured on a copy with 10,000 professionals: the list of the admin
-- did not open in 30 seconds. One batch of it took 3.4 seconds, and takes
-- 0.03 with this file. Nobody sees or may do anything different.
-- Safe to run twice.
-- =============================================================

-- 1. Without these the database reads the whole table once for EVERY
--    professional, photo or booking it is asked about.
CREATE INDEX IF NOT EXISTS idx_subscriptions_professional ON public.subscriptions (professional_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_services_professional      ON public.professional_services (professional_id);
CREATE INDEX IF NOT EXISTS idx_portfolio_professional     ON public.portfolio_photos (professional_id);
CREATE INDEX IF NOT EXISTS idx_review_photos_review       ON public.review_photos (review_id);
CREATE INDEX IF NOT EXISTS idx_notifications_booking      ON public.notifications (booking_id) WHERE booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_scheduled_emails_booking   ON public.scheduled_emails (booking_id);
-- The search asks "who serves this area"; the primary key starts from the professional
CREATE INDEX IF NOT EXISTS idx_areas_area                 ON public.professional_areas (area_id);

-- 2. "Is this person an admin?" was asked again for every row. Inside a
--    SELECT it is asked once per question. The answer is the same.
--    Only rules that say exactly is_admin(); the rest already do this.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename, policyname, with_check FROM pg_policies WHERE schemaname = 'public' AND qual = 'is_admin()' LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I USING ((SELECT public.is_admin()))', r.policyname, r.tablename);
  END LOOP;
END $$;
