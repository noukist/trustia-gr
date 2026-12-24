-- =============================================================
-- 163_price_of_several_trades.sql
-- =============================================================
-- Stathi's decision (24 December 2026): trades in different price groups are
-- paid for each, trades in the same group once. A cleaner who is a plumber
-- too pays 33 + 84 = 117 euros a year, whichever of the two is the main one.
--
--   private.price_for_trades()  the sum for one person, before any deal
--   private.member_price()      THE amount one person pays: everything that
--                               charges or shows a price asks this one. From
--                               125 (deals, kept prices), or made here
--   public.my_price_with()      "what if I add this trade?", for the dashboard
--
-- When the trades change
--   waiting to be paid (also the free months)   the new sum, at once
--   paid already                                nothing until the renewal,
--                                               and no money back for less
--
-- A price that is kept (125) is that of the same day for every group, also
-- for one added later; a discount comes off the sum; a free place covers all.
--
-- Needs 042 and 160. AFTER 125 if both run, and once more whenever 125 runs
-- again: 125 writes member_price() without the sum. Safe to run twice.
-- =============================================================

-- ── 1. The price groups of one person ─────────────────────────
-- p_tier: the group of the main trade, as subscriptions.tier has it. Or
-- several with a "+", as in "light+trades+": exactly these, to ask before saving.
CREATE OR REPLACE FUNCTION private.price_groups(p_professional_id uuid, p_tier text)
RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT unnest(string_to_array(rtrim(p_tier, '+'), '+'))
  UNION
  SELECT c.tier::text FROM public.professionals p JOIN public.categories c ON c.id = ANY (p.category_ids)
  WHERE p.id = p_professional_id AND c.id <> p.category_id AND position('+' IN p_tier) = 0;
$$;

CREATE OR REPLACE FUNCTION private.price_for_trades(p_professional_id uuid, p_tier text, p_plan text, p_day timestamptz)
RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$ SELECT sum(private.price_for(g, p_plan, p_day)) FROM private.price_groups(p_professional_id, p_tier) g; $$;

-- ── 2. Everything that charges asks for the sum ───────────────
DO $$
DECLARE
  t   record;
  def text;
BEGIN
  -- Without 125 there is no member_price() yet: only founding members are special
  IF to_regprocedure('private.member_price(uuid, text, text, timestamptz)') IS NULL THEN
    CREATE FUNCTION private.member_price(p_professional_id uuid, p_tier text, p_plan text, p_chosen timestamptz)
    RETURNS numeric
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = ''
    AS $f$ SELECT private.price_for_trades(p_professional_id, p_tier, p_plan, coalesce(private.founding_day(p_professional_id), p_chosen)); $f$;
  END IF;

  -- One of the old words is there (from 042 or from 125), or the work is done
  FOR t IN SELECT * FROM (VALUES
    ('private.member_price(uuid, text, text, timestamptz)',
     'private.price_for(p_tier, p_plan, day)', 'private.price_for_trades(p_professional_id, p_tier, p_plan, day)', 'price_for_trades'),
    ('public.my_subscription_prices()',
     'private.price_for(sp.tier, sp.billing_plan, (SELECT day FROM me))',
     'private.member_price((SELECT id FROM me), sp.tier, sp.billing_plan, (SELECT day FROM me))', 'member_price'),
    ('public.add_subscription(uuid, text, numeric, timestamptz, timestamptz, boolean)',
     'private.price_for(price.tier, price.billing_plan, private.founding_day(p_professional_id))',
     'private.member_price(p_professional_id, price.tier, price.billing_plan, NULL)', 'member_price'),
    ('public.choose_subscription_plan(text, numeric)',
     'private.price_for(price.tier, price.billing_plan, coalesce(private.founding_day(pro_id), sub.created_at))',
     'private.member_price(pro_id, price.tier, price.billing_plan, sub.created_at)', 'member_price'),
    -- The deals page of the admin: "list price" is a sum too
    ('public.staff_member(uuid)',
     '''list'', sp.total,', '''list'', private.price_for_trades(p.id, sp.tier, sp.billing_plan, NULL),', 'price_for_trades')
  ) v(fn, old_words, new_words, done) LOOP
    CONTINUE WHEN t.fn = 'public.staff_member(uuid)' AND to_regprocedure(t.fn) IS NULL; -- comes with 125
    def := pg_get_functiondef(t.fn::regprocedure);
    IF position(t.old_words IN def) > 0 THEN
      EXECUTE replace(def, t.old_words, t.new_words);
    ELSIF position(t.done IN def) = 0 THEN
      RAISE EXCEPTION '163: "%" was not found in %', t.old_words, t.fn;
    END IF;
  END LOOP;
END $$;

-- What waits to be paid, worked out anew. The same words as in 125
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

-- As in 042 and 125, but a price also concerns those who have it as a second one
CREATE OR REPLACE FUNCTION private.price_changed()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO private.price_history (tier, billing_plan, total, valid_from) VALUES (NEW.tier, NEW.billing_plan, NEW.total, now())
  ON CONFLICT (tier, billing_plan, valid_from) DO UPDATE SET total = excluded.total;

  PERFORM private.reprice(o.professional_id) FROM public.subscriptions o
  WHERE o.billing_plan::text = NEW.billing_plan AND o.payment_status::text IN ('pending', 'failed') AND o.deleted_at IS NULL
    AND NEW.tier IN (SELECT private.price_groups(o.professional_id, o.tier::text));
  RETURN NULL;
END;
$$;

-- ── 3. The trades change ──────────────────────────────────────
CREATE OR REPLACE FUNCTION private.trades_changed()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'professionals' THEN
    PERFORM private.reprice(NEW.id);
  ELSE -- a service moved to another price group; whoever has it as the main one keeps theirs, as before
    PERFORM private.reprice(p.id) FROM public.professionals p
    WHERE p.category_ids @> ARRAY[NEW.id::text] AND p.category_id <> NEW.id AND p.deleted_at IS NULL;
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_trades_changed ON public.professionals;
CREATE TRIGGER trg_trades_changed AFTER UPDATE ON public.professionals
  FOR EACH ROW WHEN (OLD.category_ids IS DISTINCT FROM NEW.category_ids) EXECUTE FUNCTION private.trades_changed();
DROP TRIGGER IF EXISTS trg_trades_changed ON public.categories;
CREATE TRIGGER trg_trades_changed AFTER UPDATE ON public.categories
  FOR EACH ROW WHEN (OLD.tier IS DISTINCT FROM NEW.tier) EXECUTE FUNCTION private.trades_changed();

-- Anybody who had several trades before this file
SELECT private.reprice(p.id) FROM public.professionals p WHERE cardinality(p.category_ids) > 1 AND p.deleted_at IS NULL;

-- ── 4. "What if I add this one?" ──────────────────────────────
-- For the plan they have. now_total and new_total are the same when the
-- change costs nothing. paid_until: the end of what is paid; empty before the
-- first payment. A renewal that waits starts and ends on that day (023).
CREATE OR REPLACE FUNCTION public.my_price_with(p_extra text[])
RETURNS TABLE (now_total numeric, new_total numeric, months int, paid_until timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.member_price(p.id, sp.tier, sp.billing_plan, x.chosen),
         private.member_price(p.id, g.tiers, sp.billing_plan, x.chosen),
         sp.months, CASE WHEN x.chosen IS NULL OR s.starts_at = s.ends_at THEN s.ends_at END
  FROM public.professionals p
  CROSS JOIN LATERAL (SELECT * FROM public.subscriptions o WHERE o.professional_id = p.id AND o.deleted_at IS NULL
                      ORDER BY o.created_at DESC LIMIT 1) s
  CROSS JOIN LATERAL (SELECT CASE WHEN s.payment_status::text IN ('pending', 'failed') THEN s.created_at END AS chosen) x
  JOIN public.subscription_prices sp ON sp.tier = p.tier::text AND sp.billing_plan = s.billing_plan::text
  -- The "+" at the end: exactly these groups, also when it is only one
  CROSS JOIN LATERAL (SELECT string_agg(t.tier, '+') || '+' AS tiers FROM (
    SELECT p.tier::text AS tier UNION
    SELECT c.tier::text FROM public.categories c WHERE c.id = ANY (p_extra) AND c.id <> p.category_id) t) g
  WHERE p.user_id = auth.uid() AND p.deleted_at IS NULL;
$$;

REVOKE EXECUTE ON FUNCTION private.price_groups(uuid, text), private.price_for_trades(uuid, text, text, timestamptz),
  private.member_price(uuid, text, text, timestamptz), private.reprice(uuid), private.trades_changed(), private.price_changed() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.my_price_with(text[]) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_price_with(text[]) TO authenticated;
