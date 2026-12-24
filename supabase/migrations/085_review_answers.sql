-- =============================================================
-- 085_review_answers.sql: four one-tap questions in a review
-- =============================================================
-- "Were they on time? Did they keep the price? Did they leave the place
-- clean? Would you call them again?" Yes, no, or skipped (NULL).
--
-- WHO ANSWERS  whoever may write the review, and only when we know that
--              there was a job: verified, or by invitation. For the rest
--              the database drops the answers.
-- WHO SEES     the totals: everyone, from 3 answers up.
--              Who said what: only the person who said it. The four
--              columns are NOT granted to the site (see 033), so nobody
--              learns from us which customer said no.
-- COUNTED      from the reviews themselves, every time one changes. One
--              customer has one review per professional, so one voice.
-- =============================================================

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS on_time    boolean,
  ADD COLUMN IF NOT EXISTS kept_price boolean,
  ADD COLUMN IF NOT EXISTS left_clean boolean,
  ADD COLUMN IF NOT EXISTS call_again boolean;

-- ── 1. As in 022, plus the four answers ───────────────────────
CREATE OR REPLACE FUNCTION public.guard_review_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  kept reviews%ROWTYPE;
BEGIN
  IF NOT public.is_direct_user_write() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Only the stars, the text and the answers of a review can be edited
    kept := OLD;
    kept.rating     := NEW.rating;
    kept.text       := NEW.text;
    kept.edited_at  := now();
    kept.updated_at := NEW.updated_at;
    IF OLD.type IN ('verified', 'invitation') THEN
      kept.on_time    := NEW.on_time;
      kept.kept_price := NEW.kept_price;
      kept.left_clean := NEW.left_clean;
      kept.call_again := NEW.call_again;
    END IF;
    RETURN kept;
  END IF;

  IF EXISTS (SELECT 1 FROM professionals p
             WHERE p.id = NEW.professional_id AND p.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'professionals cannot review themselves' USING ERRCODE = '42501';
  END IF;

  NEW.status        := 'active';
  NEW.removed_by    := NULL;
  NEW.deleted_at    := NULL;
  NEW.created_at    := now();

  -- The customer can see their own bookings, so this check works as the caller
  IF NEW.booking_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM bookings b
    WHERE b.id = NEW.booking_id
      AND b.customer_id     = NEW.customer_id
      AND b.professional_id = NEW.professional_id
      AND b.status = 'completed'
  ) THEN
    NEW.type := 'verified';   NEW.weight := 2.0; NEW.invitation_id := NULL;
  ELSIF NEW.invitation_id IS NOT NULL
        AND public.is_open_invitation(NEW.invitation_id, NEW.professional_id) THEN
    NEW.type := 'invitation'; NEW.weight := 1.0; NEW.booking_id := NULL;
  ELSE
    NEW.type := 'user';       NEW.weight := 0.5; NEW.booking_id := NULL; NEW.invitation_id := NULL;
    -- We do not know of a job, so there is nothing to be on time for
    NEW.on_time := NULL; NEW.kept_price := NULL; NEW.left_clean := NULL; NEW.call_again := NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- ── 2. The totals ─────────────────────────────────────────────
-- _yes of _all. Both are NULL below 3 answers: with one or two, a total
-- would tell the professional what a certain customer said.
CREATE TABLE IF NOT EXISTS public.review_facts (
  professional_id uuid PRIMARY KEY REFERENCES public.professionals(id) ON DELETE CASCADE,
  on_time_yes    integer, on_time_all    integer,
  kept_price_yes integer, kept_price_all integer,
  left_clean_yes integer, left_clean_all integer,
  call_again_yes integer, call_again_all integer
);
ALTER TABLE public.review_facts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS review_facts_read ON public.review_facts;
CREATE POLICY review_facts_read ON public.review_facts FOR SELECT USING (true);
REVOKE ALL ON public.review_facts FROM anon, authenticated;
GRANT SELECT ON public.review_facts TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.recount_review_facts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pro uuid := coalesce(NEW.professional_id, OLD.professional_id);
BEGIN
  IF pro IS NULL THEN RETURN NULL; END IF;
  -- Two reviews at the same moment: the second waits, and then sees the first
  PERFORM pg_advisory_xact_lock(hashtextextended('review_facts' || pro, 0));

  INSERT INTO review_facts AS f
  SELECT pro,
    CASE WHEN ta >= 3 THEN ty END, CASE WHEN ta >= 3 THEN ta END,
    CASE WHEN pa >= 3 THEN py END, CASE WHEN pa >= 3 THEN pa END,
    CASE WHEN ca >= 3 THEN cy END, CASE WHEN ca >= 3 THEN ca END,
    CASE WHEN aa >= 3 THEN ay END, CASE WHEN aa >= 3 THEN aa END
  FROM (SELECT
      count(*) FILTER (WHERE on_time)    AS ty, count(on_time)    AS ta,
      count(*) FILTER (WHERE kept_price) AS py, count(kept_price) AS pa,
      count(*) FILTER (WHERE left_clean) AS cy, count(left_clean) AS ca,
      count(*) FILTER (WHERE call_again) AS ay, count(call_again) AS aa
    FROM reviews
    WHERE professional_id = pro AND status = 'active' AND deleted_at IS NULL
      AND type IN ('verified', 'invitation')) n
  WHERE EXISTS (SELECT 1 FROM professionals WHERE id = pro)  -- not while the profile itself is being deleted
  ON CONFLICT (professional_id) DO UPDATE SET
    on_time_yes    = excluded.on_time_yes,    on_time_all    = excluded.on_time_all,
    kept_price_yes = excluded.kept_price_yes, kept_price_all = excluded.kept_price_all,
    left_clean_yes = excluded.left_clean_yes, left_clean_all = excluded.left_clean_all,
    call_again_yes = excluded.call_again_yes, call_again_all = excluded.call_again_all;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.recount_review_facts() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_recount_review_facts ON public.reviews;
CREATE TRIGGER trg_recount_review_facts
  AFTER INSERT OR DELETE OR UPDATE OF on_time, kept_price, left_clean, call_again, status, deleted_at, type ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.recount_review_facts();

-- ── 3. What I answered, to change it later ────────────────────
CREATE OR REPLACE FUNCTION public.my_review_answers(p_review_id uuid)
RETURNS TABLE (on_time boolean, kept_price boolean, left_clean boolean, call_again boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.on_time, r.kept_price, r.left_clean, r.call_again
  FROM reviews r JOIN customers c ON c.id = r.customer_id AND c.user_id = auth.uid()
  WHERE r.id = p_review_id;
$$;
REVOKE EXECUTE ON FUNCTION public.my_review_answers(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_review_answers(uuid) TO authenticated;
