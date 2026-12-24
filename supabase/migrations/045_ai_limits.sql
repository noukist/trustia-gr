-- =============================================================
-- 045_ai_limits.sql: how often the AI features may call a model
-- =============================================================
-- Every call to a model costs money, so a call needs a slot first:
--   per person   20 in 24 hours
--   everybody   100 in 24 hours, 1,000 in 30 days
-- 1,000 request triages are estimated at about $0.55 (three times
-- that if the estimate is wrong). The hard stop is the prepaid
-- credit at the provider; this is the brake before it.
--
-- Nothing of what people write is kept here: only which feature,
-- who and when.
--
-- Until this has run, take_ai_call() does not exist, no slot is given
-- and no model is called: the site answers with its free word rules.
-- =============================================================

CREATE TABLE IF NOT EXISTS public.ai_calls (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  feature   text        NOT NULL CHECK (feature IN ('triage')),
  -- SET NULL: deleting an account must not give the slots back to everybody
  user_id   uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  called_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_calls_time_idx ON public.ai_calls (feature, called_at);

-- No rights and no policy: only the functions below touch it
ALTER TABLE public.ai_calls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_calls FROM anon, authenticated;

-- ── Asking for one call ───────────────────────────────────────
-- Answers {"ok": true}, or {"ok": false, "reason": "off" | "person" | "day" | "month"}
CREATE OR REPLACE FUNCTION public.take_ai_call(p_feature text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  per_person CONSTANT int := 20;
  per_day    CONSTANT int := 100;
  per_month  CONSTANT int := 1000;
  me uuid := auth.uid();
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;

  -- The switch is checked here too, not only on the page. Off means off for
  -- everybody except those who may turn it on: they try it before the public does.
  IF NOT private.staff_can('settings.edit') AND NOT EXISTS (
    SELECT 1 FROM platform_settings s
    WHERE s.key = 'ai_' || p_feature AND s.value -> 'enabled' = 'true'::jsonb
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'off');
  END IF;

  -- One request at a time, or many at once would all pass the same count
  PERFORM pg_advisory_xact_lock(hashtextextended('take_ai_call:' || p_feature, 0));
  DELETE FROM ai_calls WHERE called_at < now() - interval '30 days';

  IF (SELECT count(*) FROM ai_calls WHERE feature = p_feature AND user_id = me
        AND called_at > now() - interval '24 hours') >= per_person THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'person');
  END IF;
  IF (SELECT count(*) FROM ai_calls WHERE feature = p_feature
        AND called_at > now() - interval '24 hours') >= per_day THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'day');
  END IF;
  IF (SELECT count(*) FROM ai_calls WHERE feature = p_feature) >= per_month THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'month');
  END IF;

  -- Written before the call: one that fails or times out may still be charged
  INSERT INTO ai_calls (feature, user_id) VALUES (p_feature, me);
  RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.take_ai_call(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.take_ai_call(text) TO authenticated;

-- ── How many were used, for the admin panel ───────────────────
CREATE OR REPLACE FUNCTION public.ai_usage(p_feature text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT private.staff_can('settings.edit') THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'day',   count(*) FILTER (WHERE called_at > now() - interval '24 hours'),
      'month', count(*) FILTER (WHERE called_at > now() - interval '30 days'))
    FROM ai_calls WHERE feature = p_feature);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.ai_usage(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.ai_usage(text) TO authenticated;
