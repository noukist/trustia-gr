-- =============================================================
-- 159_after_a_report_of_danger.sql: who it was, for a year
-- =============================================================
-- Deleting an account empties name, phone and email at once (046). Somebody
-- who threatened a person could erase themselves before anybody looks.
-- So a report of danger keeps a copy of the three, taken at the report:
--   • for 12 months from the report, then the daily clean-up deletes it
--   • only a Global admin reads it, and only once the account is deleted
--   • staff dismiss the report: the copy goes at once
-- For customers (`customer_danger`, 157) and professionals (`danger`, 151).
-- Not for a report about a review: it does not say who the danger is.
-- The privacy page and components/profile/DeleteAccount.tsx say the same.
--
-- Uses triggers and replaces no function of others. Needs 157.
-- Safe to run again, before or after 151.
-- =============================================================

CREATE TABLE IF NOT EXISTS private.danger_people (
  report_id   uuid PRIMARY KEY REFERENCES public.reports(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL,
  name        text,
  phone       text,
  email       text,
  reported_at timestamptz NOT NULL
);
ALTER TABLE private.danger_people ENABLE ROW LEVEL SECURITY;  -- no rule: only the functions here
REVOKE ALL ON private.danger_people FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.remember_danger()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status::text = 'dismissed' THEN
    DELETE FROM private.danger_people WHERE report_id = NEW.id;
  ELSIF NEW.created_at > now() - interval '12 months' THEN
    -- A report that opens again takes a new copy, if the account is still there
    INSERT INTO private.danger_people (report_id, user_id, name, phone, email, reported_at)
    SELECT NEW.id, c.user_id, coalesce(nullif(btrim(b.customer_name), ''), c.display_name),
           coalesce(nullif(btrim(b.customer_phone), ''), c.phone), coalesce(u.email, c.email), NEW.created_at
    FROM public.bookings b JOIN public.customers c ON c.id = b.customer_id JOIN auth.users u ON u.id = c.user_id
    WHERE NEW.reason = 'customer_danger' AND NEW.target_type = 'booking' AND b.id = NEW.target_id
      AND c.deleted_at IS NULL AND u.deleted_at IS NULL
    UNION ALL
    SELECT NEW.id, p.user_id, concat_ws(' ', p.first_name, p.last_name), p.phone, coalesce(u.email, p.email), NEW.created_at
    FROM public.professionals p JOIN auth.users u ON u.id = p.user_id
    WHERE NEW.reason = 'danger' AND NEW.target_type = 'professional' AND p.id = NEW.target_id
      AND p.deleted_at IS NULL AND u.deleted_at IS NULL
    ON CONFLICT (report_id) DO NOTHING;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.remember_danger() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_remember_danger ON public.reports;
CREATE TRIGGER trg_remember_danger AFTER INSERT OR UPDATE OF status ON public.reports
  FOR EACH ROW WHEN (NEW.reason IN ('danger', 'customer_danger')) EXECUTE FUNCTION private.remember_danger();

-- While the account exists, its own page shows the details
CREATE OR REPLACE FUNCTION public.staff_danger_people()
RETURNS TABLE (report_id uuid, name text, phone text, email text, until date)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT d.report_id, d.name, d.phone, d.email, (d.reported_at + interval '12 months')::date
  FROM private.danger_people d LEFT JOIN auth.users u ON u.id = d.user_id
  WHERE public.is_admin() AND (u.id IS NULL OR u.deleted_at IS NOT NULL)
    AND d.reported_at > now() - interval '12 months';
$$;
REVOKE EXECUTE ON FUNCTION public.staff_danger_people() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_danger_people() TO authenticated;

CREATE OR REPLACE FUNCTION private.forget_danger_people()
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM private.danger_people WHERE reported_at < now() - interval '12 months';
$$;
REVOKE EXECUTE ON FUNCTION private.forget_danger_people() FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('forget-danger-people', '45 3 * * *', 'SELECT private.forget_danger_people()');
  END IF;
END $$;
