-- =============================================================
-- 032_contact_functions.sql
-- =============================================================
-- Phones, emails and invitation codes: the functions through which
-- the site reads them from now on. Nothing is taken away here, so this
-- can go live before the code. 033 closes the direct way afterwards.
--
--   professional_contacts()  the owner's own row; every row for an admin
--   reveal_phone(id)         one phone, for any signed-in user
--   open_invitation(code)    checks the code of an invitation link
-- =============================================================

-- ── 1. Own contact details, or everybody's for an admin ───────
-- Migration 034 (staff groups) replaces the body, so keep name and columns.
CREATE OR REPLACE FUNCTION public.professional_contacts()
RETURNS TABLE (id uuid, phone text, email text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.phone::text, p.email::text
  FROM professionals p
  WHERE p.user_id = auth.uid() OR (SELECT is_admin())
  ORDER BY p.id;   -- the admin page reads it in batches of 1000
$$;
REVOKE EXECUTE ON FUNCTION public.professional_contacts() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.professional_contacts() TO authenticated;

-- ── 2. One phone at a time ────────────────────────────────────
-- Whose phone somebody opened in the last 24 hours, only to stop an
-- account from collecting the whole list. Older rows are deleted at the
-- person's next request. No rights and no policy: only reveal_phone() uses it.
CREATE TABLE IF NOT EXISTS public.phone_reveal_limits (
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  professional_id uuid NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
  revealed_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, professional_id)
);
ALTER TABLE public.phone_reveal_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phone_reveal_limits FROM anon, authenticated;

-- Answers {"phone": "..."}, {"limited": true}, or {} when there is no
-- such public profile
CREATE OR REPLACE FUNCTION public.reveal_phone(p_professional_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  per_day CONSTANT int := 50;   -- different professionals; far above what a customer needs
  me      uuid := auth.uid();
  found_phone text;
  owner_id    uuid;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501';
  END IF;

  -- Same visibility as the public profile page
  SELECT p.phone, p.user_id INTO found_phone, owner_id
  FROM professionals p
  WHERE p.id = p_professional_id AND p.status = 'active'
    AND p.deleted_at IS NULL AND p.profile_complete;
  IF found_phone IS NULL OR found_phone = '' THEN
    RETURN '{}'::jsonb;
  END IF;

  IF owner_id IS DISTINCT FROM me AND NOT is_admin() THEN
    -- One request per person at a time, or many at once would pass the count
    PERFORM pg_advisory_xact_lock(hashtextextended('reveal_phone:' || me::text, 0));
    DELETE FROM phone_reveal_limits WHERE user_id = me AND revealed_at < now() - interval '24 hours';

    -- Opening the same phone again is free
    IF NOT EXISTS (SELECT 1 FROM phone_reveal_limits WHERE user_id = me AND professional_id = p_professional_id) THEN
      IF (SELECT count(*) FROM phone_reveal_limits WHERE user_id = me) >= per_day THEN
        RETURN jsonb_build_object('limited', true);
      END IF;
      INSERT INTO phone_reveal_limits (user_id, professional_id) VALUES (me, p_professional_id);
    END IF;
  END IF;

  RETURN jsonb_build_object('phone', found_phone);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.reveal_phone(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.reveal_phone(uuid) TO authenticated;

-- ── 3. Invitation links ───────────────────────────────────────
-- Whoever has the code may use it; nobody can list the codes.
-- No row: unknown, used up or expired.
CREATE OR REPLACE FUNCTION public.open_invitation(p_code text)
RETURNS TABLE (id uuid, professional_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT i.id, i.professional_id
  FROM review_invitations i
  WHERE i.code = p_code
    AND i.used_count < i.max_uses
    AND (i.expires_at IS NULL OR i.expires_at > now());
$$;
REVOKE EXECUTE ON FUNCTION public.open_invitation(text) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.open_invitation(text) TO anon, authenticated;
