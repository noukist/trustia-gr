-- =============================================================
-- 023_registration_and_payment.sql
-- =============================================================
-- A professional registers in one step, with 3 free months and no
-- payment, and can pay or renew later.
--
--   register  → period ends in 3 months, payment_status 'pending'
--   pay       → 'verified', the paid months are ADDED after the free ones
--   renew     → a new 'pending' row, which gets its months when paid
--
-- Prices live in subscription_prices. The amount to charge is read
-- from the database, never from the browser. KEEP THEM EQUAL to
-- PLAN_OPTIONS in lib/constants.ts, which is what the pages show; if
-- they differ, registration stops instead of storing a wrong price.
-- Written for the live schema, where status, tier and type columns are
-- text; 001 makes some of them enums. Safe to run again.
-- =============================================================

-- ── 1. Columns and rules that live and the repo disagree on ───
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS stripe_session_id        text,
  ADD COLUMN IF NOT EXISTS stripe_payment_intent_id text;

CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_stripe_session_id_unique
  ON public.subscriptions (stripe_session_id) WHERE stripe_session_id IS NOT NULL;

-- Older live columns the site does not use: they only blocked the insert
DO $$
DECLARE
  col text;
BEGIN
  FOR col IN SELECT column_name FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'subscriptions'
               AND column_name IN ('plan_type', 'amount_paid', 'start_date', 'end_date')
               AND is_nullable = 'NO'
  LOOP
    EXECUTE format('ALTER TABLE public.subscriptions ALTER COLUMN %I DROP NOT NULL', col);
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'subscriptions_payment_method_check'
             AND conrelid = 'public.subscriptions'::regclass) THEN
    ALTER TABLE public.subscriptions DROP CONSTRAINT subscriptions_payment_method_check;
    ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_payment_method_check
      CHECK (payment_method::text = ANY (ARRAY['iris', 'bank', 'paypal', 'viva', 'stripe']));
  END IF;
END $$;

-- One profile per account, also when the button is pressed twice
CREATE UNIQUE INDEX IF NOT EXISTS professionals_user_id_unique
  ON public.professionals (user_id) WHERE user_id IS NOT NULL AND deleted_at IS NULL;

-- Payment code TRS-YYYY-0001. On live the empty search_path hid the
-- table. It also has to see everybody's codes to find the next one.
CREATE OR REPLACE FUNCTION public.generate_payment_reference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  prefix text := 'TRS-' || to_char(now(), 'YYYY') || '-';
  n      int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('payment_reference'));
  SELECT coalesce(max(split_part(payment_reference, '-', 3)::int), 0) + 1 INTO n
  FROM subscriptions WHERE payment_reference ~ ('^' || prefix || '[0-9]+$');
  NEW.payment_reference := prefix || lpad(n::text, greatest(4, length(n::text)), '0');
  RETURN NEW;
END;
$$;

-- ── 2. Prices ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.subscription_prices (
  tier         text    NOT NULL CHECK (tier IN ('light', 'trades', 'specialists')),
  billing_plan text    NOT NULL CHECK (billing_plan IN ('monthly', 'semi', 'annual')),
  months       int     NOT NULL,
  total        numeric NOT NULL CHECK (total > 0),   -- euros for the whole period
  PRIMARY KEY (tier, billing_plan)
);
ALTER TABLE public.subscription_prices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS subscription_prices_read  ON public.subscription_prices;
DROP POLICY IF EXISTS subscription_prices_admin ON public.subscription_prices;
CREATE POLICY subscription_prices_read  ON public.subscription_prices FOR SELECT USING (true);
CREATE POLICY subscription_prices_admin ON public.subscription_prices FOR ALL USING (public.is_admin());

-- 'monthly' is the site's name for the 3-month plan
INSERT INTO public.subscription_prices (tier, billing_plan, months, total) VALUES
  ('light',       'monthly', 3, 12), ('light',       'semi', 6, 20), ('light',       'annual', 12, 33),
  ('trades',      'monthly', 3, 30), ('trades',      'semi', 6, 50), ('trades',      'annual', 12, 84),
  ('specialists', 'monthly', 3, 54), ('specialists', 'semi', 6, 90), ('specialists', 'annual', 12, 150)
ON CONFLICT DO NOTHING;

INSERT INTO public.platform_settings (key, value, description)
VALUES ('free_trial_months', '3', 'Δωρεάν μήνες για κάθε νέο επαγγελματία')
ON CONFLICT (key) DO NOTHING;

-- ── 3. New subscription row (internal) ────────────────────────
-- Not callable from the browser, see the REVOKE below
CREATE OR REPLACE FUNCTION public.add_subscription(
  p_professional_id uuid, p_billing_plan text, p_expected_total numeric,
  p_starts_at timestamptz, p_ends_at timestamptz, p_is_founding boolean)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  price  subscription_prices%ROWTYPE;
  new_id uuid;
BEGIN
  SELECT sp.* INTO price FROM subscription_prices sp
  JOIN professionals p ON p.tier::text = sp.tier
  WHERE p.id = p_professional_id AND sp.billing_plan = p_billing_plan;
  IF price.total IS NULL THEN
    RAISE EXCEPTION 'unknown_plan';
  END IF;
  IF price.total IS DISTINCT FROM p_expected_total THEN
    RAISE EXCEPTION 'price_changed';
  END IF;

  INSERT INTO subscriptions (professional_id, tier, billing_plan, account_type,
    monthly_price, total_amount, payment_status, starts_at, ends_at, is_founding)
  SELECT p.id, p.tier, price.billing_plan, p.account_type,
    round(price.total / price.months, 2), price.total, 'pending', p_starts_at, p_ends_at, p_is_founding
  FROM professionals p WHERE p.id = p_professional_id
  RETURNING id INTO new_id;

  UPDATE professionals SET billing_plan = price.billing_plan WHERE id = p_professional_id;
  RETURN new_id;
END;
$$;

-- Starts the free period; the first N professionals are founding members
CREATE OR REPLACE FUNCTION public.start_free_trial(
  p_professional_id uuid, p_billing_plan text, p_expected_total numeric)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  trial_months int := coalesce((SELECT (value #>> '{}')::int FROM platform_settings WHERE key = 'free_trial_months'), 3);
  max_founding int := coalesce((SELECT (value #>> '{}')::int FROM platform_settings WHERE key = 'founding_member_limit'), 50);
  founding     int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('founding_members'));
  SELECT count(DISTINCT professional_id) INTO founding FROM subscriptions WHERE is_founding;
  RETURN add_subscription(p_professional_id, p_billing_plan, p_expected_total,
                          now(), now() + make_interval(months => trial_months), founding < max_founding);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.add_subscription(uuid, text, numeric, timestamptz, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.start_free_trial(uuid, text, numeric) FROM PUBLIC, anon, authenticated;

-- ── 4. Registration ───────────────────────────────────────────
-- Profile, subscription and referral together: all are saved or none,
-- so a failure never leaves a half-made account behind.
CREATE OR REPLACE FUNCTION public.register_professional(
  p_first_name text, p_last_name text, p_phone text, p_email text,
  p_category_id text, p_booking_mode text, p_billing_plan text, p_expected_total numeric,
  p_city text, p_lat numeric DEFAULT NULL, p_lng numeric DEFAULT NULL,
  p_bio text DEFAULT NULL, p_price_text text DEFAULT NULL, p_ref_slug text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid      uuid := auth.uid();
  cat_tier text;
  new_id   uuid;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM professionals WHERE user_id = uid AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'already_registered' USING ERRCODE = '23505';
  END IF;
  IF coalesce(trim(p_first_name), '') = '' OR coalesce(trim(p_last_name), '') = ''
     OR coalesce(trim(p_phone), '') = '' OR coalesce(trim(p_email), '') = ''
     OR coalesce(trim(p_city), '') = ''
     OR p_booking_mode IS NULL OR p_booking_mode NOT IN ('contact', 'date', 'full') THEN
    RAISE EXCEPTION 'missing_fields';
  END IF;

  SELECT tier INTO cat_tier FROM categories WHERE id = p_category_id AND active;
  IF cat_tier IS NULL THEN
    RAISE EXCEPTION 'unknown_category';
  END IF;

  INSERT INTO professionals (user_id, first_name, last_name, phone, email, category_id, tier,
    booking_mode, booking_enabled, bio, price_text, city, lat, lng, account_type,
    profile_complete, status)
  SELECT uid, trim(p_first_name), trim(p_last_name), trim(p_phone), trim(p_email), c.id, c.tier,
    p_booking_mode, true, nullif(trim(p_bio), ''), nullif(trim(p_price_text), ''), trim(p_city),
    p_lat, p_lng, 'solo',
    true,  -- name, phone and city are required above, the same rule as the profile editor
    'pending'
  FROM categories c WHERE c.id = p_category_id
  RETURNING id INTO new_id;

  -- Admin setting "auto_activate_without_payment" (on by default):
  -- the profile is public at once. Off: it waits for the admin.
  IF coalesce((SELECT (value #>> '{}')::boolean FROM platform_settings
               WHERE key = 'auto_activate_without_payment'), true) THEN
    UPDATE professionals SET status = 'active' WHERE id = new_id;
  END IF;

  PERFORM start_free_trial(new_id, p_billing_plan, p_expected_total);

  IF p_ref_slug IS NOT NULL THEN
    PERFORM claim_referral(p_ref_slug, new_id);
  END IF;
  RETURN new_id;
END;
$$;

-- ── 5. Choose, change or renew a plan ─────────────────────────
-- Returns the subscription to pay for.
CREATE OR REPLACE FUNCTION public.choose_subscription_plan(p_billing_plan text, p_expected_total numeric)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pro_id  uuid;
  sub     subscriptions%ROWTYPE;
  price   subscription_prices%ROWTYPE;
BEGIN
  SELECT id INTO pro_id FROM professionals
  WHERE user_id = auth.uid() AND deleted_at IS NULL FOR UPDATE;
  IF pro_id IS NULL THEN
    RAISE EXCEPTION 'not_a_professional' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO sub FROM subscriptions
  WHERE professional_id = pro_id AND deleted_at IS NULL
  ORDER BY created_at DESC LIMIT 1;

  -- Accounts older than this migration have no subscription yet
  IF sub.id IS NULL THEN
    RETURN start_free_trial(pro_id, p_billing_plan, p_expected_total);
  END IF;

  -- Not paid yet: only the plan changes, the free period stays
  IF sub.payment_status::text IN ('pending', 'failed') THEN
    SELECT * INTO price FROM subscription_prices
    WHERE tier = sub.tier::text AND billing_plan = p_billing_plan;
    IF price.total IS NULL THEN
      RAISE EXCEPTION 'unknown_plan';
    END IF;
    IF price.total IS DISTINCT FROM p_expected_total THEN
      RAISE EXCEPTION 'price_changed';
    END IF;
    UPDATE subscriptions s
    SET billing_plan = p.billing_plan, total_amount = price.total,
        monthly_price = round(price.total / price.months, 2), payment_status = 'pending'
    FROM (SELECT p_billing_plan AS billing_plan) p
    WHERE s.id = sub.id;
    RETURN sub.id;
  END IF;

  -- Paid: renewal opens 30 days before the end
  IF sub.ends_at > now() + interval '30 days' THEN
    RAISE EXCEPTION 'too_early_to_renew';
  END IF;
  -- An empty period at the old end date: it gets its months when it is
  -- paid, and pressing "renew" without paying gives no extra days
  RETURN add_subscription(pro_id, p_billing_plan, p_expected_total,
                          sub.ends_at, sub.ends_at, coalesce(sub.is_founding, false));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.register_professional(text, text, text, text, text, text, text, numeric, text, numeric, numeric, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.choose_subscription_plan(text, numeric) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.register_professional(text, text, text, text, text, text, text, numeric, text, numeric, numeric, text, text, text) TO authenticated;
GRANT  EXECUTE ON FUNCTION public.choose_subscription_plan(text, numeric) TO authenticated;

-- ── 6. A payment is confirmed (by card or by the admin) ───────
CREATE OR REPLACE FUNCTION public.apply_verified_payment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  base   timestamptz;
  months int;
BEGIN
  -- The paid months start when the free or previous period ends
  SELECT greatest(now(), max(ends_at)) INTO base FROM subscriptions
  WHERE professional_id = NEW.professional_id AND deleted_at IS NULL
    AND payment_status::text IN ('pending', 'verified');
  SELECT sp.months INTO months FROM subscription_prices sp
  WHERE sp.tier = NEW.tier::text AND sp.billing_plan = NEW.billing_plan::text;

  IF NEW.ends_at = NEW.starts_at THEN   -- a renewal: its own period begins now
    NEW.starts_at := base;
  END IF;
  NEW.ends_at             := base + make_interval(months => months);
  NEW.payment_verified_at := coalesce(NEW.payment_verified_at, now());
  NEW.payment_verified_by := coalesce(NEW.payment_verified_by, auth.uid());  -- empty for card payments

  UPDATE professionals SET status = 'active'
  WHERE id = NEW.professional_id AND status::text = 'pending';
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_apply_verified_payment ON public.subscriptions;
CREATE TRIGGER trg_apply_verified_payment BEFORE UPDATE OF payment_status ON public.subscriptions
  FOR EACH ROW WHEN (NEW.payment_status = 'verified' AND OLD.payment_status IS DISTINCT FROM NEW.payment_status)
  EXECUTE FUNCTION public.apply_verified_payment();
