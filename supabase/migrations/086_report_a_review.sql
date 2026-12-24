-- =============================================================
-- 086_report_a_review.sql: "Report" on a single review
-- =============================================================
-- The report lands with the others in the admin (tab "Αναφορές"), with
-- the text and the stars of the review. A review about a professional of
-- a category belongs to whoever handles the reports of that category.
--
-- A report changes nothing by itself: the review stays where it is until
-- a person looks at it. Otherwise a professional could hide a bad review
-- by reporting it.
--
-- LIMITS, for every report a person writes: one open report about the
-- same thing, and 10 in 24 hours.
-- =============================================================

-- ── 1. Which professional is it about? As in 028, plus reviews ─
CREATE OR REPLACE FUNCTION private.report_professional(p_target_type text, p_target_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE p_target_type
    WHEN 'professional' THEN (SELECT p.id FROM public.professionals p WHERE p.id = p_target_id)
    WHEN 'booking'      THEN (SELECT b.professional_id FROM public.bookings b WHERE b.id = p_target_id)
    WHEN 'review'       THEN (SELECT r.professional_id FROM public.reviews r WHERE r.id = p_target_id)
  END;
$$;

-- ── 2. What the admin page shows. As in 028, plus the review ──
DROP FUNCTION IF EXISTS public.staff_reports(); -- more columns need a new function
CREATE FUNCTION public.staff_reports()
RETURNS TABLE (id uuid, reason text, details text, status public.report_status, created_at timestamptz,
               professional_name text, professional_slug text, booking_date date, booking_customer text,
               review_id uuid, review_rating integer, review_text text, review_down text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.id, r.reason, r.details, r.status, r.created_at,
         nullif(concat_ws(' ', p.first_name, p.last_name), ''), p.slug::text, b.booking_date, b.customer_name,
         v.id, v.rating::integer, v.text, CASE WHEN v.status = 'removed' THEN v.removed_reason END  -- see 105
  FROM public.reports r
  LEFT JOIN public.professionals p ON p.id = private.report_professional(r.target_type, r.target_id)
  LEFT JOIN public.bookings b ON r.target_type = 'booking' AND b.id = r.target_id
  LEFT JOIN public.reviews  v ON r.target_type = 'review'  AND v.id = r.target_id
  WHERE r.id IN (SELECT private.staff_report_ids())
  ORDER BY r.created_at DESC
  LIMIT 200;
$$;
REVOKE EXECUTE ON FUNCTION public.staff_reports() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_reports() TO authenticated;

-- ── 3. The limits ─────────────────────────────────────────────
-- Runs as the person who reports: they can read their own reports and
-- the public reviews, and that is all it needs. The reports that the
-- database itself writes (031) pass through.
CREATE OR REPLACE FUNCTION public.guard_report()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_direct_user_write() THEN RETURN NEW; END IF;
  -- Two presses at once are counted one after the other
  PERFORM pg_advisory_xact_lock(hashtextextended('report' || auth.uid(), 0));

  IF NEW.target_type = 'review' THEN
    IF NOT EXISTS (SELECT 1 FROM reviews r WHERE r.id = NEW.target_id) THEN
      RAISE EXCEPTION 'not_found';
    END IF;
  ELSIF NEW.target_type <> 'professional' THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (SELECT 1 FROM reports r WHERE r.reporter_id = auth.uid() AND r.target_type = NEW.target_type
             AND r.target_id = NEW.target_id AND r.status = 'pending') THEN
    RAISE EXCEPTION 'already_reported';
  END IF;
  IF (SELECT count(*) FROM reports r WHERE r.reporter_id = auth.uid() AND r.created_at > now() - interval '24 hours') >= 10 THEN
    RAISE EXCEPTION 'too_many';
  END IF;
  NEW.created_at := now(); -- not from the browser: an old date would escape the count
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_report ON public.reports;
CREATE TRIGGER trg_guard_report BEFORE INSERT ON public.reports
  FOR EACH ROW EXECUTE FUNCTION public.guard_report();
-- The limit of migration 050 does the same: whichever comes second, only this one stays
DROP TRIGGER IF EXISTS trg_limit_reports ON public.reports;
