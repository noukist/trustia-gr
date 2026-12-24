-- =============================================================
-- 171_rules_the_database_keeps.sql: wrong values are refused at the door
-- =============================================================
-- The site already checks these. Here the database does too, so that a
-- new part, an import or a mistake cannot leave a row that points
-- nowhere. Every row of live kept every rule on 24 December 2026
-- (read only). Safe to run twice. No page changes.
-- =============================================================

-- 1. A row that belongs to someone always says to whom, and always has a state
ALTER TABLE public.bookings           ALTER COLUMN professional_id SET NOT NULL, ALTER COLUMN customer_id SET NOT NULL, ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.reviews            ALTER COLUMN professional_id SET NOT NULL, ALTER COLUMN status SET NOT NULL;
ALTER TABLE public.subscriptions      ALTER COLUMN professional_id SET NOT NULL, ALTER COLUMN payment_status SET NOT NULL, ALTER COLUMN billing_plan SET NOT NULL;
ALTER TABLE public.availability_slots ALTER COLUMN professional_id SET NOT NULL, ALTER COLUMN is_blocked SET NOT NULL;
ALTER TABLE public.professionals      ALTER COLUMN status SET NOT NULL, ALTER COLUMN booking_mode SET NOT NULL, ALTER COLUMN profile_complete SET NOT NULL;

-- 2. Only words that exist, and values that fit together
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('professionals',      'professionals_booking_mode_check',  'booking_mode IN (''contact'', ''date'', ''full'')'),
    ('professionals',      'professionals_point_check',         '(lat IS NULL) = (lng IS NULL)'),
    ('professionals',      'professionals_vacation_check',      'vacation_end >= vacation_start'),
    ('bookings',           'bookings_booking_mode_check',       'booking_mode IN (''contact'', ''date'', ''full'')'),
    ('bookings',           'bookings_hours_check',              'end_time > start_time'),
    ('subscriptions',      'subscriptions_tier_check',          'tier IN (''free'', ''light'', ''trades'', ''specialists'')'),
    ('subscriptions',      'subscriptions_billing_plan_check',  'billing_plan IN (''monthly'', ''semi'', ''annual'')'),
    ('subscriptions',      'subscriptions_payment_status_check','payment_status IN (''pending'', ''verified'', ''failed'', ''refunded'')'),
    -- Equal: a renewal that waits for its payment has no length yet (125)
    ('subscriptions',      'subscriptions_period_check',        'ends_at >= starts_at'),
    -- Weekly hours have a day and two times; a day off has its date
    ('availability_slots', 'availability_slots_shape_check',    'CASE WHEN is_blocked THEN blocked_date IS NOT NULL ELSE day_of_week IS NOT NULL AND start_time IS NOT NULL AND end_time > start_time END')
  ) AS v(tbl, name, rule) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = r.name AND conrelid = ('public.' || r.tbl)::regclass) THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%s)', r.tbl, r.name, r.rule);
    END IF;
  END LOOP;

  -- 3. A category that is named somewhere exists
  FOR r IN SELECT * FROM (VALUES ('notification_requests'), ('professional_licences')) AS v(tbl) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = r.tbl || '_category_fk') THEN
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (category_id) REFERENCES public.categories (id)', r.tbl, r.tbl || '_category_fk');
    END IF;
  END LOOP;

  -- 4. When was this last changed? For the tables whose rows are edited and did not say.
  --    Another system can then ask "what is new since yesterday".
  FOR r IN SELECT * FROM (VALUES ('announcements'), ('contact_messages'), ('portfolio_photos'), ('professional_licences'), ('review_invitations'), ('team_members')) AS v(tbl) LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now()', r.tbl);
    EXECUTE format('DROP TRIGGER IF EXISTS trg_updated_at ON public.%I', r.tbl);
    EXECUTE format('CREATE TRIGGER trg_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.update_updated_at()', r.tbl);
  END LOOP;
END $$;
