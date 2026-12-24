-- =============================================================
-- 182_who_opened_the_phone.sql
-- =============================================================
-- How often a phone number was opened, and by how many people.
--
--   Times    professionals.phone_reveals, as before. The professional reads
--            only this one. New: their own looks no longer count,
--            and neither does a call of the function without an opened number
--   People   different mailboxes (private.person_key, 181) in person_events.
--            Only for staff, only the number, never who. person_events keeps
--            12 months (030), so the number is of the last 12 months
--
-- We see that a number was opened, never that somebody called.
--
-- Needs 162 and 181. Before the merge. Safe to run again.
-- BACK: increment_phone_reveal() of 162, and DROP FUNCTION staff_phone_counts(uuid[]).
-- =============================================================

-- As in 162, without the looks of the professional
CREATE OR REPLACE FUNCTION public.increment_phone_reveal(prof_id uuid, p_trade text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  trade   jsonb := '{}';
  earlier bigint;
BEGIN
  -- Their own look at their own number is nobody who found them
  IF auth.uid() IS NULL OR my_own_profile(prof_id) THEN RETURN; END IF;
  -- Only a number that really opened: reveal_phone() (032) writes this line first.
  -- person_events asks the same since 140, and now the two numbers agree
  IF NOT EXISTS (SELECT 1 FROM phone_reveal_limits l WHERE l.user_id = auth.uid() AND l.professional_id = prof_id) THEN RETURN; END IF;

  UPDATE professionals SET phone_reveals = phone_reveals + 1
  WHERE id = prof_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;

  -- Only a trade that this professional has declared
  IF EXISTS (SELECT 1 FROM professionals WHERE id = prof_id AND p_trade = ANY (category_ids)) THEN
    trade := jsonb_build_object('trade', p_trade);
  END IF;

  SELECT id INTO earlier FROM person_events
  WHERE user_id = auth.uid() AND professional_id = prof_id AND type = 'phone_revealed'
    AND created_at >= date_trunc('day', now(), 'Europe/Athens')
  ORDER BY created_at DESC LIMIT 1;
  IF earlier IS NULL THEN
    PERFORM log_person_event(auth.uid(), 'phone_revealed', prof_id, NULL, trade);
  ELSIF trade <> '{}' THEN
    -- Still one line a day; the last search counts
    UPDATE person_events SET details = details || trade WHERE id = earlier;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.increment_phone_reveal(uuid, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.increment_phone_reveal(uuid, text) TO authenticated;

-- For the list in the admin: the professionals of the trades this person may see
CREATE OR REPLACE FUNCTION public.staff_phone_counts(p_ids uuid[])
RETURNS TABLE (id uuid, times integer, people integer)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, coalesce(p.phone_reveals, 0)::integer,
         (SELECT count(DISTINCT coalesce(private.person_key(u.email), e.user_id::text))::integer
          FROM public.person_events e LEFT JOIN auth.users u ON u.id = e.user_id
          WHERE e.professional_id = p.id AND e.type = 'phone_revealed'
            AND e.created_at > now() - interval '12 months' AND e.user_id IS DISTINCT FROM p.user_id)
  FROM public.professionals p
  WHERE p.id = ANY (p_ids) AND p.category_id IN (SELECT private.staff_categories('pros.view'));
$$;
REVOKE EXECUTE ON FUNCTION public.staff_phone_counts(uuid[]) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_phone_counts(uuid[]) TO authenticated;
