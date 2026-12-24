-- =============================================================
-- 165_phone_before_confirming.sql
-- =============================================================
-- A new customer sees a phone number right after signing up, before
-- pressing the link in the confirmation email.
--
-- Why: on a phone, a new customer needed about nine screens and a trip to
-- the mailbox to reach one number. The person with a burst pipe leaves at
-- "check your email".
--
-- How it stays safe: nothing about sign-in changes. An account whose email
-- is not confirmed still has NO session, so it cannot book, review, save a
-- favourite or read anything a visitor cannot. The only thing it gets is
-- this one function, which answers with one phone number when it is given
-- the id of an account that
--   - exists, was made in the last 24 hours and is not confirmed yet,
--   - has opened fewer than 3 different phones (the same one again is free),
-- and while fewer than 200 phones were opened this way by everybody in the
-- last 24 hours (a brake, should somebody make accounts by the hundred:
-- then new people simply confirm first, as before).
--
-- The id is the one Supabase returns to the browser that signed up. For an
-- address that already has an account Supabase returns a made-up id, which
-- matches no row here, so signing up with a known address opens nothing.
--
-- A confirmed or signed-in person keeps using reveal_phone() (032), with
-- its own limit of 50 a day.
--
-- Adds one table and one function. Deletes nothing of what exists; its own
-- rows are removed after 7 days. Safe to run again.
-- =============================================================

-- ── 1. Which phones an unconfirmed account opened ─────────────
-- No rights and no policy: only the function below uses it.
CREATE TABLE IF NOT EXISTS public.pending_phone_reveals (
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  professional_id uuid NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
  revealed_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, professional_id)
);
ALTER TABLE public.pending_phone_reveals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pending_phone_reveals FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS pending_phone_reveals_when ON public.pending_phone_reveals (revealed_at);

-- ── 2. One phone for an account that has not confirmed yet ────
-- Answers {"phone": "...", "left": n}, {"limited": true} when the account
-- has used its three, {"confirm": true} when the account cannot use this
-- (unknown, confirmed, older than a day, or the brake is on), or {} when
-- there is no such public profile.
CREATE OR REPLACE FUNCTION public.reveal_phone_before_confirming(p_account uuid, p_professional_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  per_account CONSTANT int := 3;     -- different professionals for one unconfirmed account
  for_all     CONSTANT int := 200;   -- all unconfirmed accounts together, in 24 hours
  found_phone text;
  opened      int;
BEGIN
  IF p_account IS NULL OR p_professional_id IS NULL THEN
    RETURN jsonb_build_object('confirm', true);
  END IF;

  -- Only an account that waits for its confirmation, and only on its first day
  IF NOT EXISTS (
    SELECT 1 FROM auth.users u
    WHERE u.id = p_account
      AND u.email_confirmed_at IS NULL
      AND u.created_at > now() - interval '24 hours'
  ) THEN
    RETURN jsonb_build_object('confirm', true);
  END IF;

  -- Same visibility as the public profile page and reveal_phone()
  SELECT p.phone INTO found_phone
  FROM professionals p
  WHERE p.id = p_professional_id AND p.status = 'active'
    AND p.deleted_at IS NULL AND p.profile_complete;
  IF found_phone IS NULL OR found_phone = '' THEN
    RETURN '{}'::jsonb;
  END IF;

  -- One request at a time for everybody who comes this way, or many at
  -- once would pass both counts together. It is a rare path, so the wait
  -- is not felt.
  PERFORM pg_advisory_xact_lock(hashtextextended('reveal_phone_before_confirming', 0));
  DELETE FROM pending_phone_reveals WHERE revealed_at < now() - interval '7 days';

  SELECT count(*) INTO opened FROM pending_phone_reveals WHERE user_id = p_account;

  -- Opening the same phone again is free
  IF NOT EXISTS (SELECT 1 FROM pending_phone_reveals WHERE user_id = p_account AND professional_id = p_professional_id) THEN
    IF opened >= per_account THEN
      RETURN jsonb_build_object('limited', true);
    END IF;
    IF (SELECT count(*) FROM pending_phone_reveals WHERE revealed_at > now() - interval '24 hours') >= for_all THEN
      RETURN jsonb_build_object('confirm', true);
    END IF;
    INSERT INTO pending_phone_reveals (user_id, professional_id) VALUES (p_account, p_professional_id);
    opened := opened + 1;
    -- The professional's own count of "opened the phone", as for a signed-in person (007)
    UPDATE professionals SET phone_reveals = phone_reveals + 1 WHERE id = p_professional_id;
  END IF;

  RETURN jsonb_build_object('phone', found_phone, 'left', per_account - opened);
END;
$$;
-- A person without a session calls it, so it is given to anon. It is useless
-- without the id of a fresh unconfirmed account, which only signing up gives.
REVOKE EXECUTE ON FUNCTION public.reveal_phone_before_confirming(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.reveal_phone_before_confirming(uuid, uuid) TO anon, authenticated;
