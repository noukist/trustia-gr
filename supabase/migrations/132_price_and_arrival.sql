-- =============================================================
-- 132_price_and_arrival.sql
-- =============================================================
--   1. A service without a price: "Κατόπιν συνεννόησης" (NULL). Until now
--      an empty price was stored as 0 and read "Δωρεάν". 0 is still free.
--      check_new_booking() needs no change: sum() passes over a NULL.
--   2. Arrival within two hours: "16:00 με 18:00" for trades that go to
--      homes, whose jobs run over. An exact hour invites a bad review for
--      half an hour. Beauty, lessons and care keep the exact hour, and
--      every professional can change it.
--
-- Runs before the function send-notification-emails and the site: both
-- read bookings.arrival_minutes. The site of before works with it too.
-- Can run twice.
-- =============================================================

-- ── 1. No price ───────────────────────────────────────────────
ALTER TABLE public.professional_services ALTER COLUMN price DROP NOT NULL;
COMMENT ON COLUMN public.professional_services.price IS 'Euro. 0: free. NULL: by agreement, no amount is shown.';

-- ── 2. The arrival window ─────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'categories' AND column_name = 'arrival_window') THEN
    ALTER TABLE public.categories ADD COLUMN arrival_window boolean NOT NULL DEFAULT true;
    -- Only the first time: later the admin may have changed them
    UPDATE public.categories SET arrival_window = false
    WHERE id IN ('hairdresser', 'nail-tech', 'makeup-artist', 'lash-brow',
                 'tutoring', 'babysitting', 'elderly-care', 'pet-sitting',
                 'architect', 'civil-engineer', 'interior-designer');
  END IF;
END $$;
COMMENT ON COLUMN public.categories.arrival_window IS 'Bookings with an hour show two hours for the arrival, unless the professional chose otherwise';

ALTER TABLE public.professionals ADD COLUMN IF NOT EXISTS arrival_window boolean;
COMMENT ON COLUMN public.professionals.arrival_window IS 'NULL: as the category says. Read it through arrival_minutes()';

-- Kept on the booking: what the customer was promised stays, even if the
-- professional changes the setting later
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS arrival_minutes smallint;
COMMENT ON COLUMN public.bookings.arrival_minutes IS 'Arrival within so many minutes after start_time. NULL: exactly then. Written by trg_w_set_arrival only';

-- The one place that knows the rule, for the site too. The choice of the
-- professional, else the trade of the job, else the main trade: a
-- hairdresser who also paints comes within two hours to a painting job
DROP FUNCTION IF EXISTS public.arrival_minutes(uuid); -- one argument more needs a new function
CREATE OR REPLACE FUNCTION public.arrival_minutes(p_professional_id uuid, p_category_id text DEFAULT NULL)
RETURNS smallint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN coalesce(p.arrival_window, job.arrival_window, main.arrival_window) THEN 120 END::smallint
  FROM professionals p
  LEFT JOIN categories job  ON job.id  = p_category_id
  LEFT JOIN categories main ON main.id = p.category_id
  WHERE p.id = p_professional_id;
$$;
REVOKE EXECUTE ON FUNCTION public.arrival_minutes(uuid, text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.arrival_minutes(uuid, text) TO anon, authenticated, service_role;

-- On INSERT it runs after trg_check_new_booking, which takes the hour out
-- of a booking that is only for a day, and after trg_trade (160), which
-- checks the trade: triggers run in the order of their names, hence the w.
-- bookings.category_id comes with 160. Until then to_jsonb() gives NULL
CREATE OR REPLACE FUNCTION public.set_arrival()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.start_time IS NULL THEN
    NEW.arrival_minutes := NULL;
  ELSIF TG_OP = 'INSERT' OR OLD.start_time IS NULL THEN
    NEW.arrival_minutes := arrival_minutes(NEW.professional_id, to_jsonb(NEW) ->> 'category_id');
  ELSE
    NEW.arrival_minutes := OLD.arrival_minutes;
  END IF;

  -- "It did not happen" has to wait until the two hours are over
  IF TG_OP = 'UPDATE' AND NEW.arrival_minutes IS NOT NULL
     AND ((NEW.customer_happened IS FALSE     AND OLD.customer_happened IS NULL)
       OR (NEW.professional_happened IS FALSE AND OLD.professional_happened IS NULL))
     AND now() < booking_starts(NEW.booking_date, NEW.start_time) + make_interval(mins => NEW.arrival_minutes) THEN
    RAISE EXCEPTION 'too_early';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_arrival() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_set_arrival ON public.bookings;
DROP TRIGGER IF EXISTS trg_w_set_arrival ON public.bookings;
CREATE TRIGGER trg_w_set_arrival BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.set_arrival();

-- Notifications: "14/01/2027 στις 16:00" becomes "14/01/2027, άφιξη 16:00
-- με 18:00". Here and not in notify_booking(), so that every text about a
-- booking gets it. Deadlines are written without a year and stay as they are.
CREATE OR REPLACE FUNCTION public.write_arrival()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  minutes smallint := (SELECT arrival_minutes FROM bookings WHERE id = NEW.booking_id);
  hour_   text[]   := regexp_match(NEW.body, '\d\d/\d\d/\d{4} (στις|at) (\d\d:\d\d)');
  until_  text;
BEGIN
  IF minutes IS NULL OR hour_ IS NULL THEN RETURN NEW; END IF;
  -- Not past midnight, where the clock would start again
  until_ := to_char(least(hour_[2]::time - time '00:00' + make_interval(mins => minutes), interval '23:59'), 'HH24:MI');
  NEW.body := regexp_replace(NEW.body, '(\d\d/\d\d/\d{4}) (στις|at) (\d\d:\d\d)',
    '\1' || CASE WHEN hour_[1] = 'at' THEN ', arrival \3 to ' ELSE ', άφιξη \3 με ' END || until_);
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.write_arrival() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_write_arrival ON public.notifications;
CREATE TRIGGER trg_write_arrival BEFORE INSERT ON public.notifications
  FOR EACH ROW WHEN (NEW.booking_id IS NOT NULL) EXECUTE FUNCTION public.write_arrival();
