-- =============================================================
-- 125_member_prices.sql
-- =============================================================
-- A price of one's own. The rules, in words: docs/member-prices.md
--
--   1. the first 100 who PAY keep their price (until now: the first 50
--      who registered)
--   2. personal deals, given by staff: free, or a percentage off
--   3. a late renewal PAUSES a kept price or a discount. A person of the
--      staff decides; no rule takes it away for good
--
-- Everything is in the schema `private`, which the API does not publish:
-- a professional cannot read or change it, only ask my_membership().
-- Safe to run again. Needs 023, 026, 028, 031, 042.
-- =============================================================

-- ── 1. Settings and rights ────────────────────────────────────
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('locked_price_places', '100', 'Πόσοι πρώτοι που πληρώνουν κρατούν την τιμή τους όσο ανανεώνουν'),
  ('helper_forgive_days', '30',  'Έως πόσες μέρες καθυστέρηση συγχωρεί ένας βοηθός χωρίς να ρωτήσει')
ON CONFLICT (key) DO NOTHING;
-- Replaced by locked_price_places. It would be a setting that does nothing.
DELETE FROM public.platform_settings WHERE key = 'founding_member_limit';

INSERT INTO private.permissions (id, scoped, by_category) VALUES
  ('deals.give', false, false), ('deals.forgive', false, false) ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION private.setting_int(p_key text, p_default int)
RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  -- A value that is not a number must not stop a payment
  SELECT coalesce((SELECT (value #>> '{}')::int FROM public.platform_settings WHERE key = p_key AND value #>> '{}' ~ '^\d{1,6}$'), p_default);
$$;

-- ── 2. Tables ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS private.member_deals (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
  kind            text NOT NULL CHECK (kind IN ('free', 'percent')),
  percent         int,
  ends_at         timestamptz,             -- empty: no end
  reason          text NOT NULL,           -- for the staff only
  given_by        uuid,
  given_at        timestamptz NOT NULL DEFAULT now(),
  ended_at        timestamptz,             -- stopped or replaced; in the future while a free place runs out
  CHECK ((kind = 'free' AND percent IS NULL) OR (kind = 'percent' AND percent IS NOT NULL AND percent BETWEEN 1 AND 99))
);
CREATE UNIQUE INDEX IF NOT EXISTS member_deals_one ON private.member_deals (professional_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS member_deals_member ON private.member_deals (professional_id);

-- At most one row per member, only for those with something to remember
CREATE TABLE IF NOT EXISTS private.member_terms (
  professional_id uuid PRIMARY KEY REFERENCES public.professionals(id) ON DELETE CASCADE,
  locked_day      timestamptz,             -- they keep the prices of this day
  locked_at       timestamptz,             -- when the place was taken
  paused_at       timestamptz,             -- late: kept price and discount wait for a decision
  late_since      timestamptz,             -- the end they missed
  asked_at        timestamptz,             -- the member asked to keep the price
  decision        text CHECK (decision IN ('keep', 'let_go')),
  decided_at      timestamptz,
  on_time_until   timestamptz              -- "did not miss it": counts as on time until then
);
ALTER TABLE private.member_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.member_terms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.member_deals, private.member_terms FROM PUBLIC, anon, authenticated;

-- ── 3. Questions about one member ─────────────────────────────
CREATE OR REPLACE FUNCTION private.is_made_up(p public.professionals)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$ SELECT p.user_id IS NULL OR p.id::text LIKE 'd0000000-%'; $$;

-- The end of the free places they were given; null without any
CREATE OR REPLACE FUNCTION private.free_until(p_professional_id uuid)
RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT max(least(coalesce(d.ends_at, 'infinity'), coalesce(d.ended_at, 'infinity')))
  FROM private.member_deals d WHERE d.professional_id = p_professional_id AND d.kind = 'free';
$$;

-- Until when everything is settled: free start, paid months or free place
CREATE OR REPLACE FUNCTION private.covered_until(p_professional_id uuid)
RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT greatest(private.free_until(p_professional_id), (
    SELECT max(s.ends_at) FROM public.subscriptions s
    WHERE s.professional_id = p_professional_id AND s.deleted_at IS NULL));
$$;

CREATE OR REPLACE FUNCTION private.on_time_until(p_professional_id uuid)
RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT greatest(private.covered_until(p_professional_id) + make_interval(days => private.setting_int('grace_period_days', 7)),
                  (SELECT t.on_time_until FROM private.member_terms t WHERE t.professional_id = p_professional_id));
$$;

CREATE OR REPLACE FUNCTION private.is_late(p_professional_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$ SELECT coalesce(now() > private.on_time_until(p_professional_id), false); $$;

-- The discount for the period that they would pay now. 0 without one.
CREATE OR REPLACE FUNCTION private.discount_of(p_professional_id uuid)
RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce((SELECT d.percent FROM private.member_deals d
    WHERE d.professional_id = p_professional_id AND d.kind = 'percent' AND d.ended_at IS NULL
      AND (d.ends_at IS NULL OR greatest(now(), private.covered_until(p_professional_id)) < d.ends_at)), 0);
$$;

-- What this member pays for a plan. p_chosen: the day they chose it, if
-- they did and have not paid; the price they saw then still counts.
-- 0 while a free place has more than 30 days left: nothing to pay yet.
CREATE OR REPLACE FUNCTION private.member_price(p_professional_id uuid, p_tier text, p_plan text, p_chosen timestamptz)
RETURNS numeric
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  terms private.member_terms%ROWTYPE;
  late  boolean := private.is_late(p_professional_id);
  day   timestamptz;
  off   int := 0;
BEGIN
  IF private.free_until(p_professional_id) > now() + interval '30 days' THEN
    RETURN 0;
  END IF;
  SELECT * INTO terms FROM private.member_terms WHERE professional_id = p_professional_id;
  day := CASE WHEN late THEN NULL WHEN terms.paused_at IS NOT NULL THEN p_chosen ELSE coalesce(terms.locked_day, p_chosen) END;
  IF NOT late AND terms.paused_at IS NULL THEN
    off := private.discount_of(p_professional_id);
  END IF;
  RETURN round(private.price_for(p_tier, p_plan, day) * (100 - off) / 100, 2);
END;
$$;

-- What waits to be paid, worked out anew
CREATE OR REPLACE FUNCTION private.reprice(p_professional_id uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.subscriptions s
  SET total_amount = x.total, monthly_price = round(x.total / x.months, 2)
  FROM (SELECT o.id, sp.months, private.member_price(o.professional_id, sp.tier, sp.billing_plan, o.created_at) AS total
        FROM public.subscriptions o JOIN public.subscription_prices sp ON sp.tier = o.tier::text AND sp.billing_plan = o.billing_plan::text
        WHERE o.professional_id = p_professional_id AND o.payment_status::text IN ('pending', 'failed') AND o.deleted_at IS NULL) x
  WHERE s.id = x.id AND s.total_amount IS DISTINCT FROM x.total;
$$;

-- ── 4. Messages ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.tell_member(p_professional_id uuid, p_kind text, p_title_el text, p_title_en text, p_body_el text, p_body_en text)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.notifications (user_id, title, body, link, channel, kind)
  SELECT p.user_id, CASE WHEN x.en THEN p_title_en ELSE p_title_el END, CASE WHEN x.en THEN p_body_en ELSE p_body_el END,
         '/dashboard?tab=subscription', 'inbox'::public.notification_channel, p_kind
  FROM public.professionals p
  CROSS JOIN LATERAL (SELECT coalesce((SELECT c.language::text FROM public.customers c WHERE c.user_id = p.user_id), 'el') = 'en' AS en) x
  WHERE p.id = p_professional_id AND p.deleted_at IS NULL AND NOT private.is_made_up(p);
$$;

-- To everybody who can decide, except the member themselves
CREATE OR REPLACE FUNCTION private.tell_deciders(p_professional_id uuid, p_title text, p_body text)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.notifications (user_id, title, body, link, channel, kind)
  SELECT DISTINCT ur.user_id, p_title, p_body, '/admin?tab=deals&pro=' || p_professional_id, 'inbox'::public.notification_channel, 'deal_decision'
  FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
  WHERE (r.is_system OR EXISTS (SELECT 1 FROM public.role_permissions rp WHERE rp.role_id = r.id AND rp.permission IN ('deals.give', 'deals.forgive')))
    AND ur.user_id IS DISTINCT FROM (SELECT p.user_id FROM public.professionals p WHERE p.id = p_professional_id);
$$;

CREATE OR REPLACE FUNCTION private.day_text(p_day timestamptz)
RETURNS text
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT to_char(p_day AT TIME ZONE 'Europe/Athens', 'DD/MM/YYYY'); $$;

CREATE OR REPLACE FUNCTION private.pro_name(p_professional_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$ SELECT concat_ws(' ', p.first_name, p.last_name) FROM public.professionals p WHERE p.id = p_professional_id; $$;

-- ── 5. Late: the price waits for a person ─────────────────────
-- True when it paused just now. The amounts are not touched here,
-- because a payment that is being confirmed calls this too.
CREATE OR REPLACE FUNCTION private.pause_if_late(p_professional_id uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  terms private.member_terms%ROWTYPE;
  since timestamptz := private.covered_until(p_professional_id);
BEGIN
  IF NOT private.is_late(p_professional_id) THEN RETURN false; END IF;
  SELECT * INTO terms FROM private.member_terms WHERE professional_id = p_professional_id FOR UPDATE;
  IF terms.paused_at IS NOT NULL OR (terms.locked_day IS NULL AND private.discount_of(p_professional_id) = 0) THEN
    RETURN false;
  END IF;
  INSERT INTO private.member_terms (professional_id, paused_at, late_since) VALUES (p_professional_id, now(), since)
  ON CONFLICT (professional_id) DO UPDATE SET paused_at = now(), late_since = since,
    asked_at = NULL, decision = NULL, decided_at = NULL, on_time_until = NULL;

  PERFORM private.write_audit('deal.pause', 'deal', p_professional_id, private.pro_name(p_professional_id), NULL, jsonb_build_object('late_since', since));
  PERFORM private.tell_member(p_professional_id, 'price_paused',
    'Η δική σου τιμή περιμένει', 'Your own price is on hold',
    'Η συνδρομή σου έληξε στις ' || private.day_text(since) || '. Συμβαίνει. Αν θέλεις να κρατήσεις την τιμή σου, πες το μας με ένα πάτημα.',
    'Your subscription ended on ' || private.day_text(since) || '. It happens. If you want to keep your price, tell us with one press.');
  PERFORM private.tell_deciders(p_professional_id, 'Δεν ανανέωσε εγκαίρως: ' || private.pro_name(p_professional_id),
    'Η τιμή του προφίλ είναι σε παύση. Δες τι έχει κάνει για το Trustia και αποφάσισε.');
  RETURN true;
END;
$$;

-- ── 6. Payments use the member's own price ────────────────────
CREATE OR REPLACE FUNCTION public.my_subscription_prices()
RETURNS TABLE (tier text, billing_plan text, months int, total numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH me AS (
    SELECT p.id, (SELECT CASE WHEN s.payment_status::text IN ('pending', 'failed') THEN s.created_at END
      FROM public.subscriptions s WHERE s.professional_id = p.id AND s.deleted_at IS NULL ORDER BY s.created_at DESC LIMIT 1) AS chosen
    FROM public.professionals p WHERE p.user_id = auth.uid() AND p.deleted_at IS NULL LIMIT 1)
  SELECT sp.tier, sp.billing_plan, sp.months,
         CASE WHEN me.id IS NULL THEN sp.total ELSE private.member_price(me.id, sp.tier, sp.billing_plan, me.chosen) END
  FROM public.subscription_prices sp LEFT JOIN me ON true;
$$;

-- As in 042; only the price comes from member_price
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
  price.total := private.member_price(p_professional_id, price.tier, price.billing_plan, NULL);
  IF price.total = 0 THEN
    RAISE EXCEPTION 'nothing_to_pay';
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

-- As in 026, without the first 50: a price is kept from the first payment.
-- The column is_founding stays for the rows that have it; nothing reads it.
CREATE OR REPLACE FUNCTION public.start_free_trial(
  p_professional_id uuid, p_billing_plan text, p_expected_total numeric)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  trial_months int := private.setting_int('free_trial_months', 6);
  started      int;
BEGIN
  -- One at a time, so that two people cannot both take the last place
  PERFORM pg_advisory_xact_lock(hashtext('founding_members'));
  -- Demo professionals (id d0000000-…) never take a place
  SELECT count(DISTINCT professional_id) INTO started FROM subscriptions
  WHERE professional_id::text NOT LIKE 'd0000000-%' AND professional_id <> p_professional_id;

  IF started < private.setting_int('early_free_trial_limit', 150) THEN
    trial_months := greatest(trial_months, private.setting_int('early_free_trial_months', 12));
  END IF;
  RETURN add_subscription(p_professional_id, p_billing_plan, p_expected_total,
                          now(), now() + make_interval(months => trial_months), false);
END;
$$;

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
  covered timestamptz;
BEGIN
  SELECT id INTO pro_id FROM professionals
  WHERE user_id = auth.uid() AND deleted_at IS NULL FOR UPDATE;
  IF pro_id IS NULL THEN
    RAISE EXCEPTION 'not_a_professional' USING ERRCODE = '42501';
  END IF;
  -- In case the clock has not come round yet
  IF private.pause_if_late(pro_id) THEN
    PERFORM private.reprice(pro_id);
  END IF;

  SELECT * INTO sub FROM subscriptions
  WHERE professional_id = pro_id AND deleted_at IS NULL
  ORDER BY created_at DESC LIMIT 1;

  -- Accounts older than migration 023 have no subscription yet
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
    price.total := private.member_price(pro_id, price.tier, price.billing_plan, sub.created_at);
    IF price.total = 0 THEN
      RAISE EXCEPTION 'nothing_to_pay';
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

  -- Paid: renewal opens 30 days before the end of what they have
  covered := private.covered_until(pro_id);
  IF covered > now() + interval '30 days' THEN
    RAISE EXCEPTION 'too_early_to_renew';
  END IF;
  covered := coalesce(covered, sub.ends_at);
  -- An empty period at the old end date: it gets its months when it is
  -- paid, and pressing "renew" without paying gives no extra days
  RETURN add_subscription(pro_id, p_billing_plan, p_expected_total, covered, covered, coalesce(sub.is_founding, false));
END;
$$;

-- As in 023, plus: a free place cannot be "paid", the months go after a
-- free place too, and the first 100 who pay take their place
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
  IF NEW.total_amount = 0 THEN
    RAISE EXCEPTION 'nothing_to_pay' USING ERRCODE = 'P0002';
  END IF;
  PERFORM private.pause_if_late(NEW.professional_id);

  -- The paid months start when the free or previous period ends
  base := greatest(now(), private.covered_until(NEW.professional_id));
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

  -- One payment at a time, so that two people cannot both take the last place
  PERFORM pg_advisory_xact_lock(hashtext('locked_price_places'));
  IF EXISTS (SELECT 1 FROM professionals p WHERE p.id = NEW.professional_id AND NOT private.is_made_up(p))
     AND NOT EXISTS (SELECT 1 FROM private.member_terms t WHERE t.professional_id = NEW.professional_id AND t.locked_day IS NOT NULL)
     AND (SELECT count(*) FROM private.member_terms t WHERE t.locked_day IS NOT NULL) < private.setting_int('locked_price_places', 100) THEN
    INSERT INTO private.member_terms (professional_id, locked_day, locked_at) VALUES (NEW.professional_id, NEW.created_at, now())
    ON CONFLICT (professional_id) DO UPDATE SET locked_day = excluded.locked_day, locked_at = excluded.locked_at;
  END IF;
  RETURN NEW;
END;
$$;

-- The only payment was given back: so is the place
-- A payment that is taken back takes its months back too: ends_at always
-- says what they really have, whatever the state of the payment.
CREATE OR REPLACE FUNCTION private.take_months_back()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- An end that somebody sets by hand in the same step stays
  IF NEW.ends_at IS NOT DISTINCT FROM OLD.ends_at THEN
    NEW.ends_at := OLD.ends_at - make_interval(months => coalesce((SELECT sp.months FROM public.subscription_prices sp
      WHERE sp.tier = OLD.tier::text AND sp.billing_plan = OLD.billing_plan::text), 0));
    NEW.starts_at := least(NEW.starts_at, NEW.ends_at);
  END IF;
  NEW.payment_verified_at := NULL;
  NEW.payment_verified_by := NULL;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_take_months_back ON public.subscriptions;
CREATE TRIGGER trg_take_months_back BEFORE UPDATE OF payment_status ON public.subscriptions
  FOR EACH ROW WHEN (OLD.payment_status = 'verified' AND NEW.payment_status IS DISTINCT FROM 'verified')
  EXECUTE FUNCTION private.take_months_back();

CREATE OR REPLACE FUNCTION private.payment_undone()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  later public.subscriptions%ROWTYPE;
  till  timestamptz := NEW.ends_at;
  start timestamptz;
BEGIN
  UPDATE private.member_terms t SET locked_day = NULL, locked_at = NULL
  WHERE t.professional_id = NEW.professional_id AND t.locked_day = NEW.created_at
    AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.professional_id = NEW.professional_id AND s.payment_status::text = 'verified');

  -- Renewals that were waiting behind these months move forward. Paid ones
  -- keep their full length; an unpaid one (start = end) gives nothing.
  FOR later IN
    SELECT * FROM public.subscriptions s
    WHERE s.professional_id = NEW.professional_id AND s.id <> NEW.id AND s.deleted_at IS NULL AND s.starts_at >= OLD.ends_at
    ORDER BY s.starts_at, s.created_at
    FOR UPDATE   -- two refunds at the same moment: wait, then read the dates the other one left
  LOOP
    start := least(later.starts_at, CASE WHEN later.ends_at = later.starts_at THEN till
                                         ELSE greatest(till, now(), private.free_until(NEW.professional_id)) END);
    UPDATE public.subscriptions SET starts_at = start, ends_at = start + (later.ends_at - later.starts_at) WHERE id = later.id;
    till := greatest(till, start + (later.ends_at - later.starts_at));
  END LOOP;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_payment_undone ON public.subscriptions;
CREATE TRIGGER trg_payment_undone AFTER UPDATE OF payment_status ON public.subscriptions
  FOR EACH ROW WHEN (OLD.payment_status = 'verified' AND NEW.payment_status IS DISTINCT FROM 'verified')
  EXECUTE FUNCTION private.payment_undone();
-- Payments taken back before this migration. Afterwards payment_verified_at is
-- empty on such rows, so a second run finds none.
UPDATE public.subscriptions s
SET ends_at = s.ends_at - make_interval(months => sp.months), starts_at = least(s.starts_at, s.ends_at - make_interval(months => sp.months)),
    payment_verified_at = NULL, payment_verified_by = NULL
FROM public.subscription_prices sp
WHERE sp.tier = s.tier::text AND sp.billing_plan = s.billing_plan::text
  AND s.payment_status::text IN ('failed', 'refunded') AND s.payment_verified_at IS NOT NULL;

-- An account that is deleted (046) leaves no name and no reason with the staff
CREATE OR REPLACE FUNCTION private.forget_deals()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM private.member_deals WHERE professional_id = NEW.id;
  UPDATE public.audit_log SET details = (details - 'label') #- '{after,note}' WHERE target_type = 'deal' AND target_id = NEW.id;
  DELETE FROM public.notifications WHERE kind = 'deal_decision' AND link = '/admin?tab=deals&pro=' || NEW.id;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_forget_deals ON public.professionals;
CREATE TRIGGER trg_forget_deals AFTER UPDATE OF deleted_at ON public.professionals
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
  EXECUTE FUNCTION private.forget_deals();

-- As in 042, with everybody's own price
CREATE OR REPLACE FUNCTION private.price_changed()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO private.price_history (tier, billing_plan, total, valid_from) VALUES (NEW.tier, NEW.billing_plan, NEW.total, now())
  ON CONFLICT (tier, billing_plan, valid_from) DO UPDATE SET total = excluded.total;

  PERFORM private.reprice(o.professional_id) FROM public.subscriptions o
  WHERE o.tier::text = NEW.tier AND o.billing_plan::text = NEW.billing_plan
    AND o.payment_status::text IN ('pending', 'failed') AND o.deleted_at IS NULL;
  RETURN NULL;
END;
$$;

-- Who leaves the search: as in 022, plus free places and "did not miss it"
CREATE OR REPLACE FUNCTION public.expired_professional_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  WITH over AS (
    SELECT s.professional_id AS id FROM subscriptions s
    WHERE s.deleted_at IS NULL AND s.professional_id IS NOT NULL
    GROUP BY s.professional_id
    HAVING max(s.ends_at) < now() - make_interval(days => private.setting_int('grace_period_days', 7)))
  SELECT o.id FROM over o
  WHERE NOT EXISTS (SELECT 1 FROM private.member_deals d WHERE d.professional_id = o.id AND d.kind = 'free'
          AND least(coalesce(d.ends_at, 'infinity'), coalesce(d.ended_at, 'infinity')) >= now() - make_interval(days => private.setting_int('grace_period_days', 7)))
    AND NOT EXISTS (SELECT 1 FROM private.member_terms t WHERE t.professional_id = o.id AND t.on_time_until > now());
$$;

-- ── 7. What the member sees ───────────────────────────────────
-- Never the reason, and never that a person decided against them
CREATE OR REPLACE FUNCTION public.my_membership()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    -- "infinity" is no date in JavaScript: no end is said in a word of its own
    'coveredUntil', nullif(x.covered, 'infinity'), 'noEnd', x.covered = 'infinity',
    'free',     coalesce(x.free_until > now(), false),
    'percent',  CASE WHEN d.kind = 'percent' AND private.discount_of(p.id) > 0 THEN d.percent END,
    'percentUntil', CASE WHEN d.kind = 'percent' THEN d.ends_at END,
    'locked',   t.locked_day IS NOT NULL,
    'paused',   t.paused_at IS NOT NULL,
    'canAsk',   t.paused_at IS NOT NULL AND t.asked_at IS NULL AND t.decision IS NULL,
    'asked',    t.asked_at IS NOT NULL AND t.decision IS NULL,
    'nothingToPay', coalesce(x.free_until > now() + interval '30 days', false),
    'onTimeUntil', nullif(private.on_time_until(p.id), 'infinity'))
  FROM public.professionals p
  CROSS JOIN LATERAL (SELECT private.covered_until(p.id) AS covered, private.free_until(p.id) AS free_until) x
  LEFT JOIN private.member_terms t ON t.professional_id = p.id
  LEFT JOIN private.member_deals d ON d.professional_id = p.id AND d.ended_at IS NULL
  WHERE p.user_id = auth.uid() AND p.deleted_at IS NULL LIMIT 1;
$$;

-- The one press of somebody who was late
CREATE OR REPLACE FUNCTION public.ask_to_keep_price()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro uuid;
BEGIN
  UPDATE private.member_terms t SET asked_at = now()
  FROM public.professionals p
  WHERE p.id = t.professional_id AND p.user_id = auth.uid() AND p.deleted_at IS NULL
    AND t.paused_at IS NOT NULL AND t.asked_at IS NULL AND t.decision IS NULL
  RETURNING p.id INTO pro;
  IF pro IS NULL THEN
    RAISE EXCEPTION 'nothing_to_ask' USING ERRCODE = 'P0002';
  END IF;
  PERFORM private.tell_deciders(pro, 'Ζητά να κρατήσει την τιμή: ' || private.pro_name(pro), 'Περιμένει την απόφασή σου.');
END;
$$;

-- ── 8. What staff can do ──────────────────────────────────────
-- Whole days between the end they missed and their next payment, or today
CREATE OR REPLACE FUNCTION private.late_days(p_professional_id uuid)
RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT ceil(extract(epoch FROM coalesce(
      (SELECT min(s.payment_verified_at) FROM public.subscriptions s
       WHERE s.professional_id = t.professional_id AND s.payment_status::text = 'verified' AND s.payment_verified_at > t.late_since), now())
    - t.late_since) / 86400)::int
  FROM private.member_terms t WHERE t.professional_id = p_professional_id;
$$;

-- Locks the profile and says who they are, or refuses
CREATE OR REPLACE FUNCTION private.deal_member(p_professional_id uuid, p_small boolean)
RETURNS public.professionals
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro public.professionals%ROWTYPE;
BEGIN
  IF NOT (private.staff_can('deals.give') OR (p_small AND private.staff_can('deals.forgive'))) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO pro FROM public.professionals WHERE id = p_professional_id AND deleted_at IS NULL FOR UPDATE;
  IF pro.id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  -- Unlike elsewhere, not even a Global admin: it is about money
  IF pro.user_id = auth.uid() THEN
    RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501';
  END IF;
  RETURN pro;
END;
$$;

CREATE OR REPLACE FUNCTION private.clean_reason(p_reason text)
RETURNS text
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  clean text := btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g'));
BEGIN
  IF length(clean) < 3 OR length(clean) > 300 THEN
    RAISE EXCEPTION 'bad_reason' USING ERRCODE = '22023';
  END IF;
  RETURN clean;
END;
$$;

CREATE OR REPLACE FUNCTION private.deal_facts(d private.member_deals)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT CASE WHEN d.id IS NOT NULL THEN jsonb_build_object('deal', coalesce(d.percent || '%', 'free'), 'until', coalesce(private.day_text(d.ends_at), 'none')) END; $$;

-- A free place that is stopped or replaced leaves 30 days to choose a plan
CREATE OR REPLACE FUNCTION private.end_deal(p_id uuid)
RETURNS timestamptz
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE private.member_deals SET ended_at = CASE kind WHEN 'free' THEN now() + interval '30 days' ELSE now() END
  WHERE id = p_id RETURNING ended_at;
$$;

-- p_percent: null for a free place. p_months: null for no end.
-- p_seen: the deal that was on the screen, so that a second press, or a
-- colleague at the same moment, does not give two.
CREATE OR REPLACE FUNCTION public.staff_give_deal(p_professional_id uuid, p_percent int, p_months int, p_reason text, p_seen uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro    public.professionals%ROWTYPE := private.deal_member(p_professional_id, false);
  why    text := private.clean_reason(p_reason);
  old    private.member_deals%ROWTYPE;
  given  private.member_deals%ROWTYPE;
  until_ text;
BEGIN
  IF p_percent NOT BETWEEN 1 AND 99 OR p_months NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'bad_deal' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO old FROM private.member_deals WHERE professional_id = pro.id AND ended_at IS NULL;
  IF old.id IS DISTINCT FROM p_seen THEN
    RAISE EXCEPTION 'changed_meanwhile' USING ERRCODE = 'P0002';
  END IF;
  PERFORM private.end_deal(old.id);

  INSERT INTO private.member_deals (professional_id, kind, percent, ends_at, reason, given_by)
  VALUES (pro.id, CASE WHEN p_percent IS NULL THEN 'free' ELSE 'percent' END, p_percent,
    -- After the free start or the months they have paid, so that a year is a year
    greatest(now(), (SELECT max(s.ends_at) FROM public.subscriptions s WHERE s.professional_id = pro.id AND s.deleted_at IS NULL
                     AND s.payment_status::text IN ('pending', 'verified'))) + make_interval(months => p_months),
    why, auth.uid())
  RETURNING * INTO given;
  -- Whoever gives a deal has also decided that an old delay is forgiven
  UPDATE private.member_terms SET paused_at = NULL, decision = 'keep', decided_at = now(), on_time_until = now() + interval '30 days'
  WHERE professional_id = pro.id AND paused_at IS NOT NULL;
  PERFORM private.reprice(pro.id);

  PERFORM private.write_audit('deal.give', 'deal', pro.id, private.pro_name(pro.id), private.deal_facts(old),
    private.deal_facts(given) || jsonb_build_object('note', why));
  until_ := private.day_text(given.ends_at);
  PERFORM private.tell_member(pro.id, 'deal_given', 'Ευχαριστούμε. Αυτό είναι δικό σου.', 'Thank you. This is yours.',
    CASE WHEN p_percent IS NULL THEN 'Η θέση σου στο Trustia είναι δωρεάν' ELSE 'Έχεις έκπτωση ' || p_percent || '% στη συνδρομή σου' END
      || coalesce(' έως ' || until_, CASE WHEN p_percent IS NULL THEN ', όσο υπάρχει το Trustia' ELSE ', όσο υπάρχει το Trustia και ανανεώνεις' END) || '.',
    CASE WHEN p_percent IS NULL THEN 'Your place on Trustia is free' ELSE 'You have ' || p_percent || '% off your subscription' END
      || coalesce(' until ' || until_, CASE WHEN p_percent IS NULL THEN ' for as long as Trustia runs' ELSE ' for as long as Trustia runs and you renew' END) || '.');
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_stop_deal(p_professional_id uuid, p_reason text, p_seen uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro   public.professionals%ROWTYPE := private.deal_member(p_professional_id, false);
  why   text := private.clean_reason(p_reason);
  old   private.member_deals%ROWTYPE;
  until_ timestamptz;
BEGIN
  SELECT * INTO old FROM private.member_deals WHERE professional_id = pro.id AND ended_at IS NULL;
  IF old.id IS NULL OR old.id IS DISTINCT FROM p_seen THEN
    RAISE EXCEPTION 'changed_meanwhile' USING ERRCODE = 'P0002';
  END IF;
  PERFORM private.end_deal(old.id);
  PERFORM private.reprice(pro.id);
  until_ := private.covered_until(pro.id);
  PERFORM private.write_audit('deal.stop', 'deal', pro.id, private.pro_name(pro.id), private.deal_facts(old), jsonb_build_object('note', why));
  IF old.kind = 'free' THEN
    PERFORM private.tell_member(pro.id, 'deal_stopped', 'Αλλάζει η συνδρομή σου', 'Your subscription is changing',
      'Δεν πληρώνεις τίποτα έως ' || private.day_text(until_) || '. Για μετά, διάλεξε ένα πλάνο.',
      'You pay nothing until ' || private.day_text(until_) || '. After that, choose a plan.');
  ELSE
    PERFORM private.tell_member(pro.id, 'deal_stopped', 'Αλλάζει η συνδρομή σου', 'Your subscription is changing',
      'Η έκπτωσή σου σταματά από την επόμενη πληρωμή. Ό,τι έχεις πληρώσει ισχύει κανονικά.',
      'Your discount stops from the next payment. What you have paid for stays as it is.');
  END IF;
END;
$$;

-- "This person did not miss it", or "not this time". Both can be changed
-- later: the second at any time, the first until they renew.
CREATE OR REPLACE FUNCTION public.staff_decide_late(p_professional_id uuid, p_keep boolean, p_reason text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro   public.professionals%ROWTYPE := private.deal_member(p_professional_id, true);
  why   text := private.clean_reason(p_reason);
  terms private.member_terms%ROWTYPE;
BEGIN
  SELECT * INTO terms FROM private.member_terms WHERE professional_id = pro.id FOR UPDATE;
  IF p_keep IS NULL OR terms.late_since IS NULL
     OR (p_keep AND terms.paused_at IS NULL)
     OR (NOT p_keep AND terms.decision IS NOT DISTINCT FROM 'let_go')
     OR (NOT p_keep AND terms.paused_at IS NULL AND private.covered_until(pro.id) IS DISTINCT FROM terms.late_since) THEN
    RAISE EXCEPTION 'changed_meanwhile' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.staff_can('deals.give') AND private.late_days(pro.id) > private.setting_int('helper_forgive_days', 30) THEN
    RAISE EXCEPTION 'too_late_for_helper' USING ERRCODE = '42501';
  END IF;

  UPDATE private.member_terms SET decision = CASE WHEN p_keep THEN 'keep' ELSE 'let_go' END, decided_at = now(),
    paused_at     = CASE WHEN p_keep THEN NULL ELSE coalesce(paused_at, now()) END,
    on_time_until = CASE WHEN p_keep THEN now() + interval '30 days' END
  WHERE professional_id = pro.id;
  PERFORM private.reprice(pro.id);

  PERFORM private.write_audit(CASE WHEN p_keep THEN 'deal.keep' ELSE 'deal.let_go' END, 'deal', pro.id, private.pro_name(pro.id), NULL,
    jsonb_build_object('late_days', private.late_days(pro.id), 'note', why));
  IF p_keep THEN
    IF private.covered_until(pro.id) > now() THEN   -- paid today's price in the meantime
      PERFORM private.tell_member(pro.id, 'price_kept', 'Κρατάς την τιμή σου', 'You keep your price',
        'Όλα εντάξει. Στην επόμενη ανανέωση πληρώνεις πάλι τη δική σου τιμή.', 'All good. From your next renewal you pay your own price again.');
    ELSE
      PERFORM private.tell_member(pro.id, 'price_kept', 'Κρατάς την τιμή σου', 'You keep your price',
        'Όλα εντάξει, συμβαίνει. Ανανέωσε έως ' || private.day_text(now() + interval '30 days') || ' με την ίδια τιμή.',
        'All good, it happens. Renew by ' || private.day_text(now() + interval '30 days') || ' at the same price.');
    END IF;
  ELSIF terms.asked_at IS NOT NULL OR terms.decision = 'keep' THEN   -- they expect an answer
    PERFORM private.tell_member(pro.id, 'price_let_go', 'Για την τιμή της συνδρομής σου', 'About the price of your subscription',
      'Αυτή τη φορά δεν μπορούμε να κρατήσουμε την παλιά τιμή. Συνεχίζεις όποτε θέλεις με τη σημερινή.',
      'This time we cannot keep the old price. You can continue whenever you like at today''s price.');
  END IF;
END;
$$;

-- What somebody did for Trustia. Only registrations through their own
-- link count (claim_referral, 022), and never made-up profiles.
CREATE OR REPLACE FUNCTION private.brought_by(p_professional_id uuid)
RETURNS TABLE (people bigint, active bigint, paying bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT count(DISTINCT p.id),
         count(DISTINCT p.id) FILTER (WHERE p.status::text = 'active' AND p.profile_complete),
         count(DISTINCT p.id) FILTER (WHERE EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.professional_id = p.id AND s.payment_status::text = 'verified'))
  FROM public.referrals r JOIN public.professionals p ON p.id = r.referred_id AND p.deleted_at IS NULL AND NOT private.is_made_up(p)
  WHERE r.referrer_id = p_professional_id;
$$;

CREATE OR REPLACE FUNCTION private.require_deals()
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT (private.staff_can('deals.give') OR private.staff_can('deals.forgive')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- First page of the tab: who waits for a decision, who has a deal
CREATE OR REPLACE FUNCTION public.staff_deals()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_deals();
  RETURN jsonb_build_object(
    'places', private.setting_int('locked_price_places', 100),
    'taken',  (SELECT count(*) FROM private.member_terms WHERE locked_day IS NOT NULL),
    'grace',  private.setting_int('grace_period_days', 7),
    'helperDays', private.setting_int('helper_forgive_days', 30),
    'waiting', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', private.pro_name(p.id), 'lateDays', private.late_days(p.id),
                  'since', t.paused_at, 'asked', t.asked_at IS NOT NULL, 'brought', (SELECT b.people FROM private.brought_by(p.id) b))
                  ORDER BY t.asked_at IS NULL, t.asked_at, t.paused_at), '[]')
                FROM private.member_terms t JOIN public.professionals p ON p.id = t.professional_id AND p.deleted_at IS NULL
                WHERE t.paused_at IS NOT NULL AND t.decision IS NULL),
    'deals', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', private.pro_name(p.id), 'percent', d.percent, 'until', d.ends_at,
                  'over', coalesce(d.ends_at <= now(), false)) ORDER BY d.given_at DESC), '[]')
              FROM private.member_deals d JOIN public.professionals p ON p.id = d.professional_id AND p.deleted_at IS NULL
              WHERE d.ended_at IS NULL));
END;
$$;

-- By name, with or without accents
CREATE OR REPLACE FUNCTION public.staff_find_member(p_text text)
RETURNS TABLE (id uuid, name text, category_id text, city text, made_up boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  from_  constant text := 'άέήίόύώϊϋΐΰς';
  to_    constant text := 'αεηιουωιυιυσ';
  wanted text := translate(lower(btrim(coalesce(p_text, ''))), from_, to_);
BEGIN
  PERFORM private.require_deals();
  IF length(wanted) < 2 THEN RETURN; END IF;
  RETURN QUERY
    SELECT p.id, concat_ws(' ', p.first_name, p.last_name), p.category_id::text, p.city::text, private.is_made_up(p)
    FROM public.professionals p
    WHERE p.deleted_at IS NULL
      -- strpos and not LIKE: a % that somebody types is only a character
      AND strpos(translate(lower(concat_ws(' ', p.first_name, p.last_name, p.first_name)), from_, to_), wanted) > 0
    ORDER BY private.is_made_up(p), p.first_name, p.last_name, p.id LIMIT 12;
END;
$$;

-- Everything needed to decide about one member
CREATE OR REPLACE FUNCTION public.staff_member(p_professional_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_deals();
  RETURN (
    SELECT jsonb_build_object(
      'id', p.id, 'name', private.pro_name(p.id), 'slug', p.slug, 'categoryId', p.category_id, 'city', p.city, 'joined', p.created_at,
      'madeUp', private.is_made_up(p), 'own', coalesce(p.user_id = auth.uid(), false),
      'coveredUntil', nullif(x.covered, 'infinity'), 'noEnd', coalesce(x.covered = 'infinity', false),
      -- Where a new deal starts counting
      'subscriptionUntil', (SELECT max(s.ends_at) FROM public.subscriptions s WHERE s.professional_id = p.id AND s.deleted_at IS NULL),
      'paid', (SELECT jsonb_build_object('times', count(*), 'total', coalesce(sum(s.total_amount), 0)) FROM public.subscriptions s
               WHERE s.professional_id = p.id AND s.payment_status::text = 'verified' AND s.deleted_at IS NULL),
      'brought', (SELECT to_jsonb(b) FROM private.brought_by(p.id) b),
      'reviews', p.review_count, 'rating', p.rating,
      'price', (SELECT jsonb_build_object('list', sp.total, 'own', private.member_price(p.id, sp.tier, sp.billing_plan, x.chosen))
                FROM public.subscription_prices sp WHERE sp.tier = p.tier::text AND sp.billing_plan = 'annual'),
      'deal', CASE WHEN d.id IS NOT NULL THEN jsonb_build_object('id', d.id, 'percent', d.percent, 'until', d.ends_at, 'reason', d.reason,
                'over', coalesce(d.ends_at <= now(), false)) END,
      'locked', t.locked_at,
      'late', CASE WHEN t.late_since IS NOT NULL THEN jsonb_build_object('since', t.late_since, 'days', private.late_days(p.id),
                'paused', t.paused_at IS NOT NULL, 'askedAt', t.asked_at, 'decision', t.decision, 'keepUntil', t.on_time_until,
                'canUndo', t.decision = 'keep' AND t.paused_at IS NULL AND x.covered = t.late_since) END,
      'log', (SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.at DESC), '[]') FROM (
                SELECT a.created_at AS at, a.action, u.email AS actor, a.details FROM public.audit_log a LEFT JOIN auth.users u ON u.id = a.user_id
                WHERE a.target_type = 'deal' AND a.target_id = p.id ORDER BY a.created_at DESC LIMIT 20) l))
    FROM public.professionals p
    CROSS JOIN LATERAL (SELECT private.covered_until(p.id) AS covered,
      (SELECT CASE WHEN s.payment_status::text IN ('pending', 'failed') THEN s.created_at END FROM public.subscriptions s
       WHERE s.professional_id = p.id AND s.deleted_at IS NULL ORDER BY s.created_at DESC LIMIT 1) AS chosen) x
    LEFT JOIN private.member_terms t ON t.professional_id = p.id
    LEFT JOIN private.member_deals d ON d.professional_id = p.id AND d.ended_at IS NULL
    WHERE p.id = p_professional_id AND p.deleted_at IS NULL);
END;
$$;

-- ── 9. The promise of the old rule is kept ────────────────────
INSERT INTO private.member_terms (professional_id, locked_day, locked_at)
SELECT p.id, min(s.created_at), min(s.created_at) FROM public.professionals p JOIN public.subscriptions s ON s.professional_id = p.id AND s.is_founding
WHERE p.deleted_at IS NULL AND NOT private.is_made_up(p) GROUP BY p.id
ON CONFLICT (professional_id) DO NOTHING;
DROP FUNCTION IF EXISTS private.founding_day(uuid);

-- ── 10. Who may call what ─────────────────────────────────────
-- Functions are open to everyone unless told otherwise
REVOKE EXECUTE ON FUNCTION
  private.setting_int(text, int), private.is_made_up(public.professionals), private.free_until(uuid), private.covered_until(uuid),
  private.on_time_until(uuid), private.is_late(uuid), private.discount_of(uuid), private.member_price(uuid, text, text, timestamptz),
  private.reprice(uuid), private.tell_member(uuid, text, text, text, text, text), private.tell_deciders(uuid, text, text),
  private.day_text(timestamptz), private.pro_name(uuid), private.pause_if_late(uuid), private.payment_undone(), private.take_months_back(), private.forget_deals(), private.price_changed(),
  private.late_days(uuid), private.deal_member(uuid, boolean), private.clean_reason(text), private.deal_facts(private.member_deals),
  private.end_deal(uuid), private.brought_by(uuid), private.require_deals()
FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION
  public.my_membership(), public.ask_to_keep_price(), public.staff_give_deal(uuid, int, int, text, uuid), public.staff_stop_deal(uuid, text, uuid),
  public.staff_decide_late(uuid, boolean, text), public.staff_deals(), public.staff_find_member(text), public.staff_member(uuid)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.my_membership(), public.ask_to_keep_price(), public.staff_give_deal(uuid, int, int, text, uuid), public.staff_stop_deal(uuid, text, uuid),
  public.staff_decide_late(uuid, boolean, text), public.staff_deals(), public.staff_find_member(text), public.staff_member(uuid)
TO authenticated;
