-- =============================================================
-- 162_found_as.sql
-- =============================================================
-- Stathi's idea (24 December 2026): whoever searched for a plumber and then
-- opened a phone number called a plumber. So the trade of the search goes
-- along to the number, and a review written later knows what it is about
-- without a question.
--
--   person_events.details.trade   the trade, in the line "phone_revealed"
--                                 that existed already (030): one per person,
--                                 professional and day, deleted after a year
--   my_trade_with()               for the review form: the booking's trade, else
--                                 the only trade, else the last contact
--   reviews.category_id           what the form showed and the customer left or
--                                 changed. Anyone can read it, so a review that
--                                 comes without a trade stays without one
--   my_trade_finds()              for the professional: how many people found
--                                 them as what. Never who, and no number under
--                                 5, because one visitor could be recognised
--
-- Without a search (a QR code, a link, a name in Google) it stays empty.
-- Seeing a number is not a job: this never makes a review "verified".
--
-- Needs 022, 030 and 160. Safe to run twice.
-- =============================================================

-- ── 1. The number was opened ──────────────────────────────────
-- As in 030, plus the trade. The older site leaves the new argument out
DROP FUNCTION IF EXISTS public.increment_phone_reveal(uuid);
CREATE OR REPLACE FUNCTION public.increment_phone_reveal(prof_id uuid, p_trade text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  trade   jsonb := '{}';
  earlier bigint;
BEGIN
  UPDATE professionals SET phone_reveals = phone_reveals + 1
  WHERE id = prof_id AND deleted_at IS NULL;
  IF NOT FOUND OR auth.uid() IS NULL
     OR EXISTS (SELECT 1 FROM professionals WHERE id = prof_id AND user_id = auth.uid()) THEN
    RETURN;
  END IF;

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

-- ── 2. What a review of this person would be about ────────────
CREATE OR REPLACE FUNCTION private.trade_between(p_user_id uuid, p_professional_id uuid, p_booking_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN cardinality(p.category_ids) = 1 THEN p.category_id
    -- A booking is about one job: if its trade is unknown, so is the answer
    WHEN p_booking_id IS NOT NULL THEN
      (SELECT b.category_id FROM public.bookings b JOIN public.customers c ON c.id = b.customer_id
       WHERE b.id = p_booking_id AND b.professional_id = p.id AND c.user_id = p_user_id)
    ELSE
      (SELECT e.details ->> 'trade' FROM public.person_events e
       WHERE e.user_id = p_user_id AND e.professional_id = p.id AND e.type = 'phone_revealed'
         AND e.details ->> 'trade' = ANY (p.category_ids)
       ORDER BY e.created_at DESC LIMIT 1)
    END
  FROM public.professionals p WHERE p.id = p_professional_id;
$$;
REVOKE EXECUTE ON FUNCTION private.trade_between(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.my_trade_with(p_professional_id uuid, p_booking_id uuid DEFAULT NULL)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN auth.uid() IS NOT NULL THEN private.trade_between(auth.uid(), p_professional_id, p_booking_id) END;
$$;
REVOKE EXECUTE ON FUNCTION public.my_trade_with(uuid, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_trade_with(uuid, uuid) TO authenticated;

-- ── 3. The review ─────────────────────────────────────────────
-- Later changes by the browser are undone by trg_guard_columns
CREATE OR REPLACE FUNCTION private.review_trade()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Only a trade of this professional. We never fill in what somebody searched
  -- for: they may have chosen not to show it. With one trade there is no secret
  SELECT CASE WHEN cardinality(p.category_ids) = 1 THEN p.category_id
              WHEN NEW.category_id = ANY (p.category_ids) THEN NEW.category_id END
  INTO NEW.category_id FROM public.professionals p WHERE p.id = NEW.professional_id;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.review_trade() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_trade ON public.reviews;
CREATE TRIGGER trg_trade BEFORE INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION private.review_trade();

-- Reviews of professionals with one trade: see the same step in 160
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.reviews r JOIN public.professionals p ON p.id = r.professional_id
             WHERE r.category_id IS NULL AND cardinality(p.category_ids) = 1) THEN
    ALTER TABLE public.reviews DISABLE TRIGGER USER;
    UPDATE public.reviews r SET category_id = p.category_id FROM public.professionals p
    WHERE p.id = r.professional_id AND r.category_id IS NULL AND cardinality(p.category_ids) = 1;
    ALTER TABLE public.reviews ENABLE TRIGGER USER;
  END IF;
END $$;

-- ── 4. For the professional: found as what ────────────────────
-- People of the last 12 months who opened the number or sent a request.
-- An empty trade: they did not come from a search. Every trade has its line
-- from the start, and people is empty under 5: otherwise a line that appears
-- would tell what the visitor of that day was looking for.
CREATE OR REPLACE FUNCTION public.my_trade_finds()
RETURNS TABLE (category_id text, people bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH me AS (SELECT p.id, p.category_ids FROM public.professionals p WHERE p.user_id = auth.uid() AND p.deleted_at IS NULL),
  contact AS (
    SELECT e.user_id, e.details ->> 'trade' AS trade FROM public.person_events e JOIN me ON me.id = e.professional_id
    WHERE e.type = 'phone_revealed' AND e.created_at > now() - interval '12 months'
    UNION
    SELECT c.user_id, b.category_id FROM public.bookings b JOIN me ON me.id = b.professional_id
    JOIN public.customers c ON c.id = b.customer_id
    WHERE b.deleted_at IS NULL AND b.created_at > now() - interval '12 months'
  )
  SELECT line.trade, CASE WHEN count(DISTINCT x.user_id) >= 5 THEN count(DISTINCT x.user_id) END
  FROM me
  CROSS JOIN LATERAL unnest(me.category_ids || NULL::text) AS line(trade)
  LEFT JOIN contact x ON line.trade IS NOT DISTINCT FROM CASE WHEN x.trade = ANY (me.category_ids) THEN x.trade END
  GROUP BY 1;
$$;
REVOKE EXECUTE ON FUNCTION public.my_trade_finds() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_trade_finds() TO authenticated;
