-- =============================================================
-- 026_free_period_and_consent.sql
-- =============================================================
-- 1. Free period: 6 months for every new professional, 12 for the
--    first 150. All three numbers are settings, so changing the offer
--    needs no code; the texts of the site must be changed with them.
-- 2. contact_messages (020): the admin rule uses is_admin(), like every
--    other table. Run 020 before this file.
-- 3. The "news and offers" box at sign-up is now saved. The page tried to
--    save it itself, but the customer row already existed by then.
--
-- The 50 founding members who keep their price for ever are a separate
-- offer and stay as they were (setting founding_member_limit).
--
-- Free periods that have already started are not changed.
-- Safe to run again.
-- =============================================================

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('free_trial_months',       '6',   'Δωρεάν μήνες για κάθε νέο επαγγελματία'),
  ('early_free_trial_months', '12',  'Δωρεάν μήνες για τους πρώτους επαγγελματίες'),
  ('early_free_trial_limit',  '150', 'Πόσοι πρώτοι επαγγελματίες παίρνουν τους περισσότερους δωρεάν μήνες')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, description = EXCLUDED.description;

CREATE OR REPLACE FUNCTION public.start_free_trial(
  p_professional_id uuid, p_billing_plan text, p_expected_total numeric)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  trial_months int := coalesce((SELECT (value #>> '{}')::int FROM platform_settings WHERE key = 'free_trial_months'), 6);
  early_months int := coalesce((SELECT (value #>> '{}')::int FROM platform_settings WHERE key = 'early_free_trial_months'), 12);
  early_limit  int := coalesce((SELECT (value #>> '{}')::int FROM platform_settings WHERE key = 'early_free_trial_limit'), 150);
  max_founding int := coalesce((SELECT (value #>> '{}')::int FROM platform_settings WHERE key = 'founding_member_limit'), 50);
  founding     int;
  started      int;
BEGIN
  -- One at a time, so that two people cannot both take the last place
  PERFORM pg_advisory_xact_lock(hashtext('founding_members'));
  SELECT count(DISTINCT professional_id) INTO founding FROM subscriptions WHERE is_founding;
  -- Demo professionals (id d0000000-…) never take a place
  SELECT count(DISTINCT professional_id) INTO started FROM subscriptions
  WHERE professional_id::text NOT LIKE 'd0000000-%' AND professional_id <> p_professional_id;

  IF started < early_limit THEN
    trial_months := greatest(trial_months, early_months);
  END IF;
  RETURN add_subscription(p_professional_id, p_billing_plan, p_expected_total,
                          now(), now() + make_interval(months => trial_months), founding < max_founding);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.start_free_trial(uuid, text, numeric) FROM PUBLIC, anon, authenticated;

-- As in 015, plus marketing_consent; only a plain "true" counts as a yes
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.customers (user_id, display_name, email, avatar_url, marketing_consent)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', ''),
    COALESCE(NEW.raw_user_meta_data->>'marketing_consent', '') = 'true'
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Never block the new account because of the customer row
    RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS contact_messages_admin ON public.contact_messages;
CREATE POLICY contact_messages_admin ON public.contact_messages
  FOR ALL TO authenticated USING (public.is_admin());
GRANT INSERT ON public.contact_messages TO anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.contact_messages TO authenticated;
