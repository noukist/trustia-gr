-- =============================================================
-- 172_two_plans.sql
-- =============================================================
-- Stathi's decision (24 December 2026): a subscription is for 6 or 12 months.
-- Nobody new can choose the plan of 3 months ('monthly' in the database).
--
-- Whoever has it keeps it: their price and their months stay, and they can
-- pay it. That is why its rows in subscription_prices stay too. When they
-- renew or change plan, they choose 6 or 12 months.
--
-- AFTER 125, and once more whenever 125 runs again: 125 writes these two
-- functions anew. Before or after 163 makes no difference. Safe to run twice.
-- =============================================================
DO $$
DECLARE
  fn  text;
  def text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.add_subscription(uuid, text, numeric, timestamptz, timestamptz, boolean)', -- registration and renewal
    'public.choose_subscription_plan(text, numeric)'                                   -- another plan before paying
  ] LOOP
    def := pg_get_functiondef(fn::regprocedure);
    CONTINUE WHEN position('price.billing_plan = ''monthly''' IN def) > 0; -- done already
    IF position('IF price.total IS NULL THEN' IN def) = 0 THEN
      RAISE EXCEPTION '172: the check of the plan was not found in %', fn;
    END IF;
    EXECUTE replace(def, 'IF price.total IS NULL THEN', 'IF price.total IS NULL OR price.billing_plan = ''monthly'' THEN');
  END LOOP;
END $$;
