-- =============================================================
-- 041_price_page.sql
-- =============================================================
-- Prices change from the admin (tab "Τιμές"), with a right of their own,
-- and the promise "the first 50 keep today's price for ever" becomes true:
-- until now a renewal charged founding members the price of that day.
--
-- WHO PAYS WHAT after a change
--   new registrations, renewals   the new price
--   chose a plan, has not paid    the price of the day they chose
--   founding members              the price of the day they joined, for ever
--   everybody                     the new one, when it is lower
--
-- So the old prices have to be remembered: private.price_history.
-- Safe to run again. Needs 023, 026, 028.
-- =============================================================

-- ── 1. Every price there has been ─────────────────────────────
CREATE TABLE IF NOT EXISTS private.price_history (
  tier         text        NOT NULL,
  billing_plan text        NOT NULL,
  total        numeric     NOT NULL,
  valid_from   timestamptz NOT NULL,
  PRIMARY KEY (tier, billing_plan, valid_from)
);
-- Today's prices have been the same since the beginning
INSERT INTO private.price_history (tier, billing_plan, total, valid_from)
SELECT sp.tier, sp.billing_plan, sp.total, '-infinity' FROM public.subscription_prices sp
WHERE NOT EXISTS (SELECT 1 FROM private.price_history h WHERE h.tier = sp.tier AND h.billing_plan = sp.billing_plan);

-- ── 2. The price for one person ───────────────────────────────
-- p_day: whose price they keep, or null for today's
CREATE OR REPLACE FUNCTION private.price_for(p_tier text, p_plan text, p_day timestamptz)
RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT least(sp.total, (
    SELECT h.total FROM private.price_history h
    WHERE h.tier = sp.tier AND h.billing_plan = sp.billing_plan AND h.valid_from <= p_day
    ORDER BY h.valid_from DESC LIMIT 1))   -- least() ignores a null
  FROM public.subscription_prices sp WHERE sp.tier = p_tier AND sp.billing_plan = p_plan;
$$;

-- The day a founding member joined
CREATE OR REPLACE FUNCTION private.founding_day(p_professional_id uuid)
RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT min(s.created_at) FROM public.subscriptions s WHERE s.professional_id = p_professional_id AND s.is_founding;
$$;

-- What the professional who is signed in would pay for each plan
CREATE OR REPLACE FUNCTION public.my_subscription_prices()
RETURNS TABLE (tier text, billing_plan text, months int, total numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH me AS (
    SELECT p.id, coalesce(private.founding_day(p.id), (
      SELECT CASE WHEN s.payment_status::text IN ('pending', 'failed') THEN s.created_at END
      FROM public.subscriptions s WHERE s.professional_id = p.id AND s.deleted_at IS NULL ORDER BY s.created_at DESC LIMIT 1)) AS day
    FROM public.professionals p WHERE p.user_id = auth.uid() AND p.deleted_at IS NULL LIMIT 1)
  SELECT sp.tier, sp.billing_plan, sp.months, private.price_for(sp.tier, sp.billing_plan, (SELECT day FROM me))
  FROM public.subscription_prices sp;
$$;

-- ── 3. Subscriptions use it ───────────────────────────────────
-- Both as in 023; only where the price comes from is new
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
  price.total := private.price_for(price.tier, price.billing_plan, private.founding_day(p_professional_id));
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
    price.total := private.price_for(price.tier, price.billing_plan, coalesce(private.founding_day(pro_id), sub.created_at));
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

-- ── 4. A price changes ────────────────────────────────────────
-- Remembers it, whoever and however changed it, and lowers what the
-- unpaid ones owe when the new price is lower. A mistake that is corrected
-- later is corrected for them too: the amount is always worked out anew.
CREATE OR REPLACE FUNCTION private.price_changed()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO private.price_history (tier, billing_plan, total, valid_from) VALUES (NEW.tier, NEW.billing_plan, NEW.total, now())
  ON CONFLICT (tier, billing_plan, valid_from) DO UPDATE SET total = excluded.total;

  UPDATE public.subscriptions s
  SET total_amount = x.total, monthly_price = round(x.total / NEW.months, 2)
  FROM (SELECT o.id, private.price_for(NEW.tier, NEW.billing_plan, coalesce(private.founding_day(o.professional_id), o.created_at)) AS total
        FROM public.subscriptions o
        WHERE o.tier::text = NEW.tier AND o.billing_plan::text = NEW.billing_plan
          AND o.payment_status::text IN ('pending', 'failed') AND o.deleted_at IS NULL) x
  WHERE s.id = x.id AND s.total_amount IS DISTINCT FROM x.total;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_price_changed ON public.subscription_prices;
CREATE TRIGGER trg_price_changed AFTER INSERT OR UPDATE OF total ON public.subscription_prices
  FOR EACH ROW EXECUTE FUNCTION private.price_changed();

-- ── 5. The right ──────────────────────────────────────────────
-- A price belongs to a whole price group, so this right can be limited to
-- price groups but not to single categories
ALTER TABLE private.permissions ADD COLUMN IF NOT EXISTS by_category boolean NOT NULL DEFAULT true;
INSERT INTO private.permissions (id, scoped, by_category) VALUES ('prices.edit', true, false) ON CONFLICT (id) DO NOTHING;

-- All three prices of a group together. p_seen: what was on the screen,
-- so that nobody writes over a colleague's change without knowing.
CREATE OR REPLACE FUNCTION public.staff_set_prices(p_tier text, p_totals jsonb, p_seen jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  now_is jsonb;
  amount numeric;   -- for the whole period
  before numeric;   -- per month, of the shorter plan
  p      record;
BEGIN
  IF NOT (public.is_admin() OR EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    WHERE ur.user_id = auth.uid() AND rp.permission = 'prices.edit'
      AND (rp.scope_type = 'all' OR (rp.scope_type = 'tier' AND rp.scope_id = p_tier)))) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  PERFORM 1 FROM public.subscription_prices sp WHERE sp.tier = p_tier FOR UPDATE;
  SELECT jsonb_object_agg(sp.billing_plan, sp.total) INTO now_is FROM public.subscription_prices sp WHERE sp.tier = p_tier;
  IF now_is IS NULL OR now_is IS DISTINCT FROM p_seen THEN
    RAISE EXCEPTION 'changed_meanwhile' USING ERRCODE = 'P0002';
  END IF;

  FOR p IN SELECT sp.billing_plan, sp.months FROM public.subscription_prices sp WHERE sp.tier = p_tier ORDER BY sp.months LOOP
    IF jsonb_typeof(p_totals -> p.billing_plan) IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'bad_price' USING ERRCODE = '22023';
    END IF;
    amount := (p_totals ->> p.billing_plan)::numeric;
    IF amount < 1 OR amount > 2000 OR amount <> round(amount, 2) THEN
      RAISE EXCEPTION 'bad_price' USING ERRCODE = '22023';
    END IF;
    -- A longer plan that costs more per month is a slip of the keyboard
    IF amount / p.months > before THEN
      RAISE EXCEPTION 'longer_costs_more' USING ERRCODE = '22023';
    END IF;
    before := amount / p.months;
    UPDATE public.subscription_prices sp SET total = amount
    WHERE sp.tier = p_tier AND sp.billing_plan = p.billing_plan AND sp.total <> amount;
  END LOOP;
END;
$$;

-- Written only through the function above, like everything of the staff
DROP POLICY IF EXISTS subscription_prices_admin ON public.subscription_prices;
REVOKE INSERT, UPDATE, DELETE ON public.subscription_prices FROM anon, authenticated;

-- As in 028, plus by_category
CREATE OR REPLACE FUNCTION public.save_staff_group(p_id uuid, p_name text, p_description text, p_grants jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  clean    text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  group_id uuid := p_id;
  was      jsonb;
  g        record;
BEGIN
  PERFORM private.require_global_admin();
  IF clean = '' OR length(clean) > 40 THEN
    RAISE EXCEPTION 'bad_name' USING ERRCODE = '22023';
  END IF;
  -- "Global admin" is what the site calls the group "admin"
  IF lower(clean) IN ('admin', 'global admin')
     OR EXISTS (SELECT 1 FROM public.roles r WHERE lower(r.name) = lower(clean) AND r.id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'name_taken' USING ERRCODE = '23505';
  END IF;

  IF group_id IS NULL THEN
    INSERT INTO public.roles (name, description, created_by)
    VALUES (clean, left(btrim(coalesce(p_description, '')), 200), auth.uid()) RETURNING id INTO group_id;
  ELSE
    SELECT jsonb_build_object('name', r.name, 'grants', private.group_grants(r.id)) INTO was
    FROM public.roles r WHERE r.id = group_id AND NOT r.is_system FOR UPDATE;
    IF was IS NULL THEN
      RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
    END IF;
    UPDATE public.roles SET name = clean, description = left(btrim(coalesce(p_description, '')), 200) WHERE id = group_id;
    DELETE FROM public.role_permissions WHERE role_id = group_id;
  END IF;

  FOR g IN SELECT * FROM jsonb_to_recordset(coalesce(p_grants, '[]')) AS x("permission" text, "scopeType" text, "scopeId" text) LOOP
    IF NOT EXISTS (SELECT 1 FROM private.permissions p WHERE p.id = g.permission AND (p.scoped OR g."scopeType" = 'all')
                   AND (p.by_category OR g."scopeType" <> 'category'))
       OR (g."scopeType" = 'category' AND NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id::text = g."scopeId")) THEN
      RAISE EXCEPTION 'bad_grant' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.role_permissions (role_id, permission, scope_type, scope_id)
    VALUES (group_id, g.permission, g."scopeType", coalesce(g."scopeId", '')) ON CONFLICT DO NOTHING;
  END LOOP;

  PERFORM private.write_audit(CASE WHEN p_id IS NULL THEN 'group.insert' ELSE 'group.update' END, 'group', group_id, clean,
    was, jsonb_build_object('name', clean, 'grants', private.group_grants(group_id)));
  RETURN group_id;
END;
$$;

-- Functions are open to everyone unless told otherwise
REVOKE EXECUTE ON FUNCTION private.price_for(text, text, timestamptz), private.founding_day(uuid), private.price_changed() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.my_subscription_prices(), public.staff_set_prices(text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_subscription_prices(), public.staff_set_prices(text, jsonb, jsonb) TO authenticated;
