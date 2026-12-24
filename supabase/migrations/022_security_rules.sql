-- =============================================================
-- 022_security_rules.sql
-- =============================================================
-- Each user reads and changes only their own data.
--
-- The live database had two sets of rules on the same tables: the
-- right ones from 001 and an older, loose set ("any signed-in user
-- may update any row"). Rules on one table add up, so the loose one
-- always won. This file:
--   1. removes the loose set (the right rules are already there)
--   2. guards the columns that even the owner of a row must not set
--      (own rating, own status, price of a booking, type of a review)
--   3. adds the two small functions the site needs now that it can
--      no longer read everybody's bookings and subscriptions
-- Written for the live schema, where status, tier and type columns are
-- text; 001 makes some of them enums. Safe to run again.
-- =============================================================

-- ── 1. Loose rules ────────────────────────────────────────────
DO $$
DECLARE
  rule text[];
BEGIN
  FOREACH rule SLICE 1 IN ARRAY ARRAY[
    ['announcements','insert_announcements'], ['announcements','update_announcements'], ['announcements','select_announcements'],
    ['audit_log','insert_audit'], ['audit_log','audit_log_insert'], ['audit_log','select_audit'],
    ['availability_slots','insert_availability'], ['availability_slots','update_availability'], ['availability_slots','delete_availability'],
    ['bookings','insert_bookings'], ['bookings','select_bookings'], ['bookings','update_bookings'],
    ['categories','insert_categories'], ['categories','update_categories'], ['categories','delete_categories'],
    ['professionals','select_professionals'], ['professionals','update_professionals'],
    ['review_photos','insert_review_photos'],
    ['reviews','insert_reviews'], ['reviews','update_reviews'], ['reviews','select_reviews'],
    ['role_permissions','insert_role_perms'], ['role_permissions','delete_role_perms'], ['role_permissions','select_role_perms'],
    ['roles','insert_roles'], ['roles','update_roles'], ['roles','delete_roles'], ['roles','select_roles'],
    ['scheduled_emails','insert_scheduled_emails'], ['scheduled_emails','select_scheduled_emails'], ['scheduled_emails','update_scheduled_emails'],
    ['subscriptions','insert_subscriptions'], ['subscriptions','select_subscriptions'], ['subscriptions','update_subscriptions'],
    -- A professional and their subscription are now created only by
    -- register_professional() (migration 023)
    ['professionals','professionals_insert_self'], ['subscriptions','subscriptions_insert_own']
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', rule[2], rule[1]);
  END LOOP;
END $$;

-- The browser roles never need these; RLS does not cover TRUNCATE
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

-- Visitors without an account must not read phones and emails of
-- professionals. Column rights only count without a table-wide right.
-- user_id stays readable: the rules of other tables (services, photos)
-- compare it with the caller, and fail if the caller cannot see it.
REVOKE SELECT ON public.professionals FROM anon;
DO $$
DECLARE
  cols text;
BEGIN
  SELECT string_agg(quote_ident(column_name), ', ') INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'professionals'
    AND column_name NOT IN ('phone', 'email');
  EXECUTE format('GRANT SELECT (%s) ON public.professionals TO anon', cols);
END $$;

-- ── 2. Guarded columns ────────────────────────────────────────
-- True when a visitor or an ordinary user is writing directly.
-- False for admins, for the server (service role) and for the
-- SECURITY DEFINER functions, which run as the database owner.
CREATE OR REPLACE FUNCTION public.is_direct_user_write()
RETURNS boolean
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT current_user IN ('anon', 'authenticated') AND NOT public.is_admin();
$$;

-- Professionals: the owner edits the profile, not its standing
CREATE OR REPLACE FUNCTION public.guard_professional_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_direct_user_write() THEN
    NEW.id            := OLD.id;
    NEW.user_id       := OLD.user_id;
    NEW.status        := OLD.status;
    NEW.category_id   := OLD.category_id;  -- decides the price tier
    NEW.tier          := OLD.tier;
    NEW.account_type  := OLD.account_type;
    NEW.billing_plan  := OLD.billing_plan;
    NEW.rating        := OLD.rating;
    NEW.review_count  := OLD.review_count;
    NEW.job_count     := OLD.job_count;
    NEW.rank          := OLD.rank;
    NEW.featured      := OLD.featured;
    NEW.profile_views := OLD.profile_views;
    NEW.phone_reveals := OLD.phone_reveals;
    NEW.slug          := OLD.slug;         -- trg_professional_slug runs later and may renew it
    NEW.created_at    := OLD.created_at;
    NEW.deleted_at    := OLD.deleted_at;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_columns ON public.professionals;
CREATE TRIGGER trg_guard_columns BEFORE UPDATE ON public.professionals
  FOR EACH ROW EXECUTE FUNCTION public.guard_professional_columns();

-- Bookings: the customer may only cancel, the professional may only
-- answer. Neither may change who, when or how much.
CREATE OR REPLACE FUNCTION public.guard_booking_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  kept bookings%ROWTYPE;
BEGIN
  IF NOT public.is_direct_user_write() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- A new request always starts unanswered; a "completed" one
    -- would allow a verified review without any job
    NEW.status       := 'pending';
    NEW.confirmed_at := NULL;
    NEW.completed_at := NULL;
    NEW.cancelled_at := NULL;
    NEW.cancelled_by := NULL;
    NEW.no_show      := false;
    NEW.deleted_at   := NULL;
    RETURN NEW;
  END IF;

  kept := OLD;
  kept.updated_at := NEW.updated_at;
  kept.status     := NEW.status;

  IF EXISTS (SELECT 1 FROM professionals p
             WHERE p.id = OLD.professional_id AND p.user_id = auth.uid()) THEN
    kept.decline_reason := NEW.decline_reason;
    kept.cancel_reason  := NEW.cancel_reason;
    kept.cancelled_by   := NEW.cancelled_by;
    kept.cancelled_at   := NEW.cancelled_at;
    kept.confirmed_at   := NEW.confirmed_at;
    kept.completed_at   := NEW.completed_at;
    kept.no_show        := NEW.no_show;
  ELSE
    IF NEW.status IS DISTINCT FROM OLD.status
       AND NOT (NEW.status = 'cancelled' AND OLD.status IN ('pending', 'confirmed')) THEN
      RAISE EXCEPTION 'customers can only cancel an open booking' USING ERRCODE = '42501';
    END IF;
    kept.cancel_reason := NEW.cancel_reason;
    IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
      kept.cancelled_by := 'customer';
      kept.cancelled_at := now();
    END IF;
  END IF;
  RETURN kept;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_columns ON public.bookings;
CREATE TRIGGER trg_guard_columns BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.guard_booking_columns();

-- Two customers cannot take the same hour. Needed here because the
-- calendar page can no longer read the bookings of other people.
CREATE OR REPLACE FUNCTION public.refuse_taken_slot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.start_time IS NULL OR NEW.end_time IS NULL THEN
    RETURN NEW;
  END IF;
  -- One request at a time per professional and day
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.professional_id::text || NEW.booking_date::text, 0));
  IF EXISTS (
    SELECT 1 FROM bookings b
    WHERE b.professional_id = NEW.professional_id
      AND b.booking_date    = NEW.booking_date
      AND b.status IN ('pending', 'confirmed')
      AND b.deleted_at IS NULL
      AND b.start_time < NEW.end_time
      AND b.end_time   > NEW.start_time
  ) THEN
    RAISE EXCEPTION 'slot_taken' USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_refuse_taken_slot ON public.bookings;
CREATE TRIGGER trg_refuse_taken_slot BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.refuse_taken_slot();

-- Reviews: the database, not the browser, decides type and weight
CREATE OR REPLACE FUNCTION public.guard_review_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  kept reviews%ROWTYPE;
BEGIN
  IF NOT public.is_direct_user_write() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Only the stars and the text of a review can be edited
    kept := OLD;
    kept.rating     := NEW.rating;
    kept.text       := NEW.text;
    kept.edited_at  := now();
    kept.updated_at := NEW.updated_at;
    RETURN kept;
  END IF;

  IF EXISTS (SELECT 1 FROM professionals p
             WHERE p.id = NEW.professional_id AND p.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'professionals cannot review themselves' USING ERRCODE = '42501';
  END IF;

  NEW.status        := 'active';
  NEW.removed_by    := NULL;
  NEW.deleted_at    := NULL;
  NEW.created_at    := now();

  -- The customer can see their own bookings, so this check works as the caller
  IF NEW.booking_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM bookings b
    WHERE b.id = NEW.booking_id
      AND b.customer_id     = NEW.customer_id
      AND b.professional_id = NEW.professional_id
      AND b.status = 'completed'
  ) THEN
    NEW.type := 'verified';   NEW.weight := 2.0; NEW.invitation_id := NULL;
  ELSIF NEW.invitation_id IS NOT NULL
        AND public.is_open_invitation(NEW.invitation_id, NEW.professional_id) THEN
    NEW.type := 'invitation'; NEW.weight := 1.0; NEW.booking_id := NULL;
  ELSE
    NEW.type := 'user';       NEW.weight := 0.5; NEW.booking_id := NULL; NEW.invitation_id := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_open_invitation(p_invitation_id uuid, p_professional_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM review_invitations i
    WHERE i.id = p_invitation_id
      AND i.professional_id = p_professional_id
      AND i.used_count < i.max_uses
      AND (i.expires_at IS NULL OR i.expires_at > now())
  );
$$;

DROP TRIGGER IF EXISTS trg_guard_columns ON public.reviews;
CREATE TRIGGER trg_guard_columns BEFORE INSERT OR UPDATE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_review_columns();

-- Count the use of an invitation here: the browser may not, and
-- increment_invitation_used_count() (013) never existed on live
CREATE OR REPLACE FUNCTION public.count_invitation_use()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE review_invitations SET used_count = used_count + 1 WHERE id = NEW.invitation_id;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_count_invitation_use ON public.reviews;
CREATE TRIGGER trg_count_invitation_use AFTER INSERT ON public.reviews
  FOR EACH ROW WHEN (NEW.invitation_id IS NOT NULL)
  EXECUTE FUNCTION public.count_invitation_use();
DROP FUNCTION IF EXISTS public.increment_invitation_used_count(text);

-- These two must see and write rows the caller cannot: the rating of
-- the professional, and the addresses already taken by hidden profiles
ALTER FUNCTION public.recalculate_professional_rating() SECURITY DEFINER;
ALTER FUNCTION public.generate_professional_slug()      SECURITY DEFINER;

-- A referral can be claimed only for the caller's own new profile
CREATE OR REPLACE FUNCTION public.claim_referral(ref_slug text, new_pro_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_referrer_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM professionals WHERE id = new_pro_id AND user_id = auth.uid()) THEN
    RETURN 'not_allowed';
  END IF;

  SELECT id INTO v_referrer_id FROM professionals WHERE slug = ref_slug LIMIT 1;
  IF v_referrer_id IS NULL THEN
    RETURN 'not_found';
  END IF;
  IF v_referrer_id = new_pro_id THEN
    RETURN 'self_referral';
  END IF;
  -- One referrer per new professional
  IF EXISTS (SELECT 1 FROM referrals WHERE referred_id = new_pro_id) THEN
    RETURN 'already_claimed';
  END IF;

  INSERT INTO referrals (referrer_id, referred_id, referral_code, status)
  VALUES (v_referrer_id, new_pro_id,
          'REF-' || upper(substring(md5(v_referrer_id::text || new_pro_id::text || now()::text) FROM 1 FOR 8)),
          'pending');
  RETURN 'ok';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.claim_referral(text, uuid) FROM PUBLIC, anon;

-- ── 3. What the site may still ask about other people ─────────
-- Taken hours of one day, without saying who took them
CREATE OR REPLACE FUNCTION public.busy_times(p_professional_id uuid, p_date date)
RETURNS TABLE (start_time time, end_time time)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.start_time, b.end_time FROM bookings b
  WHERE b.professional_id = p_professional_id
    AND b.booking_date    = p_date
    AND b.status IN ('pending', 'confirmed')
    AND b.deleted_at IS NULL
    AND b.start_time IS NOT NULL
    AND b.end_time   IS NOT NULL;
$$;
GRANT EXECUTE ON FUNCTION public.busy_times(uuid, date) TO anon, authenticated;

-- Professionals to leave out of the search: their free or paid period
-- ended and the days of grace (admin setting) are over. Profiles that
-- never had a subscription are not affected.
CREATE OR REPLACE FUNCTION public.expired_professional_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.professional_id FROM subscriptions s
  WHERE s.deleted_at IS NULL AND s.professional_id IS NOT NULL
    AND s.payment_status::text IN ('pending', 'verified')
  GROUP BY s.professional_id
  HAVING max(s.ends_at) < now() - make_interval(days => coalesce(
    (SELECT (value #>> '{}')::int FROM platform_settings WHERE key = 'grace_period_days'), 7));
$$;
GRANT EXECUTE ON FUNCTION public.expired_professional_ids() TO anon, authenticated;
