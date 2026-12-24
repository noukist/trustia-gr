-- =============================================================
-- 152_list_score.sql: one fair order for every list of professionals
-- =============================================================
-- UNTIL NOW the search ordered by the NUMBER of reviews, so 60 reviews
-- with 3.1 stars came before 40 with 4.9. The pages of a place ordered by
-- stars, so two reviews with 5.0 came before everybody. Now both order by
--
--   professionals.list_score = fair stars + a small push
--
--   Fair stars  the average, as if five more people had given 4 stars.
--               With few reviews it stays near 4, with many it is their own.
--               Without reviews: 0, so they follow those who have some.
--               (Every fifth place goes to a new member: 150, lib/new-members.ts)
--   Push        0.05 for each of four signs, at most three of them count:
--                 answers    in 90 days at least 3 different customers asked, and
--                            8 of 10 requests were answered within 24 hours
--                 reviews    in 90 days a review after a booking, an opened phone number
--                            or an older invitation
--                 profile    photo, description, price and a picture of a job
--                 customers  in 30 days at least 3 different people with an
--                            account came through the professional's own link or QR
--
-- At most 0.15, so it never lifts anybody above someone clearly better.
-- Stars that customers gave do not matter for the push, and nobody can buy it.
--
-- THE RULE FOR EVERY LIST, also for a search inside the database:
--   ORDER BY list_score DESC, review_count DESC, id
--
-- WHAT EACH KIND OF REVIEW WEIGHS stands in one place, private.review_weight().
-- After a change there: SELECT private.refresh_list_scores();
--
-- NEEDS 030, 042, 105. When 140 (first reviews) is released too, 140 runs
-- first; if it ran later, run this file again. Before the merge. Safe to run again.
-- =============================================================

-- ── 1. What a review weighs ──────────────────────────────────
CREATE OR REPLACE FUNCTION private.review_weight(p_type text)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_type WHEN 'verified' THEN 2.0 WHEN 'invitation' THEN 1.0 WHEN 'founding' THEN 1.0
    WHEN 'phone' THEN 1.0 -- they opened the phone number here: half of a booking (140)
    ELSE 0.5 END;          -- older ones, with nothing behind them
$$;
REVOKE EXECUTE ON FUNCTION private.review_weight(text) FROM PUBLIC, anon, authenticated;

-- 140 decides WHICH reviews count: a first review only at the start.
-- Until 140 has run, all of them count, as before
DO $$
BEGIN
  IF to_regprocedure('private.review_counts(text, uuid)') IS NULL THEN
    CREATE FUNCTION private.review_counts(p_type text, p_professional_id uuid)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS 'SELECT true';
    REVOKE EXECUTE ON FUNCTION private.review_counts(text, uuid) FROM PUBLIC, anon, authenticated;
  END IF;
END $$;

-- ── 2. Who came through the professional's own link ──────────
CREATE TABLE IF NOT EXISTS public.link_customers (
  professional_id uuid NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  came_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (professional_id, user_id)
);
ALTER TABLE public.link_customers ENABLE ROW LEVEL SECURITY; -- no policy: only the functions below read and write it
REVOKE ALL ON public.link_customers FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS idx_link_customers_user ON public.link_customers (user_id);

/* Called by the profile page when a signed-in person opens it from the link or the QR */
CREATE OR REPLACE FUNCTION public.came_by_link(p_professional_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR private.account_gone() THEN RETURN; END IF;
  INSERT INTO public.link_customers (professional_id, user_id)
  SELECT p.id, auth.uid() FROM public.professionals p
  WHERE p.id = p_professional_id AND p.status = 'active' AND p.deleted_at IS NULL AND p.user_id IS DISTINCT FROM auth.uid()
  ON CONFLICT (professional_id, user_id) DO UPDATE SET came_at = now();
END;
$$;
REVOKE EXECUTE ON FUNCTION public.came_by_link(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.came_by_link(uuid) TO authenticated;

-- ── 3. The four signs ────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_person_events_booking ON public.person_events (booking_id) WHERE booking_id IS NOT NULL;

/* One professional, or all of them with NULL */
CREATE OR REPLACE FUNCTION private.list_signs(p_id uuid DEFAULT NULL)
RETURNS TABLE (professional_id uuid, answers boolean, reviews boolean, profile boolean, customers boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH asked AS (
    SELECT b.professional_id, b.customer_id, b.status, b.created_at,
           -- A yes from the customer means that the professional had proposed another time
           EXISTS (SELECT 1 FROM public.person_events e WHERE e.booking_id = b.id AND e.created_at <= b.created_at + interval '24 hours'
                   AND (e.type = 'booking_confirmed' OR (e.type = 'booking_declined' AND e.details ->> 'by' = 'professional')))
           OR (b.proposed_by = 'professional' AND b.asked_at <= b.created_at + interval '24 hours') AS answered
    FROM public.bookings b
    WHERE b.created_at > now() - interval '90 days' AND b.customer_id IS NOT NULL AND b.deleted_at IS NULL
      AND (p_id IS NULL OR b.professional_id = p_id)
  ), answers AS (
    SELECT a.professional_id AS pro FROM asked a
    WHERE a.answered OR (a.status <> 'cancelled' AND a.created_at < now() - interval '24 hours') -- taken back or still fresh: not held against them
    GROUP BY 1 HAVING count(DISTINCT a.customer_id) >= 3 AND count(*) FILTER (WHERE a.answered) >= 0.8 * count(*)
  ), came AS (
    SELECT l.professional_id AS pro FROM public.link_customers l
    WHERE l.came_at > now() - interval '30 days' AND (p_id IS NULL OR l.professional_id = p_id)
    GROUP BY 1 HAVING count(*) >= 3
  )
  SELECT p.id,
    EXISTS (SELECT 1 FROM answers a WHERE a.pro = p.id),
    EXISTS (SELECT 1 FROM public.reviews r WHERE r.professional_id = p.id AND r.status = 'active' AND r.deleted_at IS NULL
            AND r.type IN ('verified', 'phone', 'invitation') AND r.created_at > now() - interval '90 days'),
    p.profile_complete AND p.avatar_url IS NOT NULL AND length(btrim(coalesce(p.bio, ''))) > 5
      AND (coalesce(p.price_text, '') <> '' OR EXISTS (SELECT 1 FROM public.professional_services s WHERE s.professional_id = p.id AND s.active AND s.price > 0))
      AND EXISTS (SELECT 1 FROM public.portfolio_photos f WHERE f.professional_id = p.id AND f.deleted_at IS NULL),
    EXISTS (SELECT 1 FROM came c WHERE c.pro = p.id)
  FROM public.professionals p WHERE p_id IS NULL OR p.id = p_id;
$$;
REVOKE EXECUTE ON FUNCTION private.list_signs(uuid) FROM PUBLIC, anon, authenticated;

/* For the dashboard: which of the four the signed-in professional has now */
CREATE OR REPLACE FUNCTION public.my_list_signs()
RETURNS TABLE (answers boolean, reviews boolean, profile boolean, customers boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.answers, s.reviews, s.profile, s.customers
  FROM public.professionals p, private.list_signs(p.id) s
  WHERE p.user_id = auth.uid() AND p.deleted_at IS NULL LIMIT 1;
$$;
REVOKE EXECUTE ON FUNCTION public.my_list_signs() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_list_signs() TO authenticated;

-- ── 4. The number that orders the lists ──────────────────────
INSERT INTO public.platform_settings (key, value, description)
VALUES ('list_push', '5', 'Πόσα εκατοστά του αστεριού προσθέτει στη σειρά κάθε σημάδι ενεργού επαγγελματία, έως τρία σημάδια (0: τίποτα)')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.professionals ADD COLUMN IF NOT EXISTS list_score numeric(5,3) NOT NULL DEFAULT 0;
GRANT SELECT (list_score) ON public.professionals TO anon, authenticated;
-- The rule itself, for lists of everybody (map, search without a trade): with 5,000
-- people 0.5 ms instead of 5. Starting with the trade would not help: a search by
-- trade reads category_ids, which has its own index (160)
CREATE INDEX IF NOT EXISTS idx_professionals_list_score ON public.professionals (list_score DESC, review_count DESC, id)
  WHERE status = 'active' AND profile_complete AND deleted_at IS NULL;

CREATE OR REPLACE FUNCTION private.refresh_list_scores(p_id uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  -- Hundredths of a star. Never more than 0.1 each, whatever is typed in the admin
  step    numeric := least(10, greatest(0, coalesce((SELECT (value #>> '{}')::numeric FROM public.platform_settings WHERE key = 'list_push'), 5))) / 100;
  changed integer;
BEGIN
  WITH stars AS (
    SELECT r.professional_id AS pro, sum(r.rating * private.review_weight(r.type::text)) AS total, sum(private.review_weight(r.type::text)) AS weight
    FROM public.reviews r WHERE r.status = 'active' AND r.deleted_at IS NULL AND (p_id IS NULL OR r.professional_id = p_id)
      AND r.counts AND private.review_counts(r.type::text, r.professional_id)
    GROUP BY 1
  ), fresh AS (
    SELECT g.professional_id AS pro, round(
      CASE WHEN s.weight > 0 THEN (s.total + 4 * 5) / (s.weight + 5) ELSE 0 END
      + step * least(3, g.answers::int + g.reviews::int + g.profile::int + g.customers::int), 3) AS score
    FROM private.list_signs(p_id) g LEFT JOIN stars s ON s.pro = g.professional_id
  )
  UPDATE public.professionals p SET list_score = f.score FROM fresh f WHERE p.id = f.pro AND p.list_score <> f.score;
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.refresh_list_scores(uuid) FROM PUBLIC, anon, authenticated;

-- Nobody writes their own place
CREATE OR REPLACE FUNCTION private.guard_list_score()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.list_score := CASE WHEN TG_OP = 'UPDATE' THEN OLD.list_score ELSE 0 END;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_list_score ON public.professionals;
CREATE TRIGGER trg_guard_list_score BEFORE INSERT OR UPDATE ON public.professionals
  FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated')) EXECUTE FUNCTION private.guard_list_score();

-- The stars and the place change together, and count the same reviews.
-- As in 140, plus the weights in one place and the last line
CREATE OR REPLACE FUNCTION private.recount_rating(p_professional_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.professionals p SET rating = n.rating, review_count = n.reviews
  FROM (SELECT coalesce(round(sum(r.rating * private.review_weight(r.type::text)) / nullif(sum(private.review_weight(r.type::text)), 0), 2), 0) AS rating,
               count(*) AS reviews
        FROM public.reviews r
        WHERE r.professional_id = p_professional_id AND r.deleted_at IS NULL AND r.status = 'active'
          AND r.counts AND private.review_counts(r.type::text, r.professional_id)) n
  WHERE p.id = p_professional_id;
  PERFORM private.refresh_list_scores(p_professional_id);
END;
$$;
REVOKE EXECUTE ON FUNCTION private.recount_rating(uuid) FROM PUBLIC, anon, authenticated;

-- Word for word as in 140, so that it also works before 140
CREATE OR REPLACE FUNCTION public.recalculate_professional_rating()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM private.recount_rating(coalesce(NEW.professional_id, OLD.professional_id));
  RETURN coalesce(NEW, OLD);
END;
$$;

SELECT private.refresh_list_scores();
-- Signs come and go with the days. Names of visitors through a link are kept for 30 days, as long as they count
SELECT cron.schedule('list-scores', '37 * * * *', $$DELETE FROM public.link_customers WHERE came_at < now() - interval '30 days'; SELECT private.refresh_list_scores()$$);
