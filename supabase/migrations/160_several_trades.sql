-- =============================================================
-- 160_several_trades.sql
-- =============================================================
-- One profile, as many trades as the person does.
--
--   professionals.category_id    the main trade, as before: it decides the
--                                price and which staff group looks after them
--   professionals.category_ids   every trade, the main one first. Searches
--                                read this one. Only set_my_trades() adds to it.
--   bookings.category_id         which trade the job was for, when we know it
--   reviews.category_id          the same, copied from the booking
--
-- "When we know it": the customer came from the search of one trade, or the
-- professional has only one. Otherwise it stays empty; nobody is asked.
--
-- One price for all trades today. Should each price group be charged one
-- day, the groups of a person are: SELECT DISTINCT c.tier FROM categories c
-- WHERE c.id = ANY (category_ids). Nothing here has to change for that.
--
-- Needs 028, 041, 046, 065, 071, 130. If similar_professionals() is defined
-- again later (120), run this file once more after it. Safe to run twice.
-- =============================================================

-- ── 1. The trades of a professional ───────────────────────────
ALTER TABLE public.professionals ADD COLUMN IF NOT EXISTS category_ids text[] NOT NULL DEFAULT '{}';

-- Runs after trg_guard_columns (alphabetical order), so category_id is
-- already the one that is really going to be saved
CREATE OR REPLACE FUNCTION private.keep_trades()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  wanted text[] := coalesce(NEW.category_ids, '{}');
BEGIN
  -- From the browser: never, see set_my_trades()
  IF public.is_direct_user_write() THEN
    wanted := CASE WHEN TG_OP = 'UPDATE' THEN OLD.category_ids ELSE '{}' END;
  END IF;
  -- Another main trade takes the place of the old one, unless the person
  -- already had it: then the two change places
  IF TG_OP = 'UPDATE' AND NEW.category_id <> OLD.category_id AND NOT NEW.category_id = ANY (wanted) THEN
    wanted := array_remove(wanted, OLD.category_id);
  END IF;
  NEW.category_ids := NEW.category_id || ARRAY(
    SELECT w.id FROM unnest(wanted) WITH ORDINALITY w(id, place)
    WHERE w.id <> NEW.category_id GROUP BY w.id ORDER BY min(w.place));
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.keep_trades() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_keep_trades ON public.professionals;
CREATE TRIGGER trg_keep_trades BEFORE INSERT OR UPDATE ON public.professionals
  FOR EACH ROW EXECUTE FUNCTION private.keep_trades();

-- Everybody has one trade until they say otherwise. Without the triggers:
-- nobody edited their profile today
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.professionals WHERE category_ids = '{}') THEN
    ALTER TABLE public.professionals DISABLE TRIGGER USER;
    UPDATE public.professionals SET category_ids = ARRAY[category_id] WHERE category_ids = '{}';
    ALTER TABLE public.professionals ENABLE TRIGGER USER;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_professionals_trades ON public.professionals USING gin (category_ids) WHERE deleted_at IS NULL;
GRANT SELECT (category_ids) ON public.professionals TO anon, authenticated;

-- The professional says what else they do. The whole list each time.
CREATE OR REPLACE FUNCTION public.set_my_trades(p_extra text[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro    public.professionals%ROWTYPE;
  extra  text[];
  result text[];
BEGIN
  SELECT * INTO pro FROM public.professionals WHERE user_id = auth.uid() AND deleted_at IS NULL FOR UPDATE;
  IF pro.id IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;

  SELECT coalesce(array_agg(DISTINCT x), '{}') INTO extra FROM unnest(p_extra) x WHERE x IS NOT NULL AND x <> pro.category_id;
  -- Only services that are open now. One that closed meanwhile may stay, not come
  IF EXISTS (SELECT 1 FROM unnest(extra) x WHERE NOT x = ANY (pro.category_ids) AND NOT EXISTS (
               SELECT 1 FROM public.categories c WHERE c.id = x AND c.active AND c.deleted_at IS NULL)) THEN
    RAISE EXCEPTION 'unknown_category';
  END IF;

  IF extra <@ pro.category_ids AND pro.category_ids <@ (extra || pro.category_id) THEN RETURN; END IF; -- the same as before
  -- Every change is a line in the history: not without end
  IF (SELECT count(*) FROM public.audit_log
      WHERE target_type = 'professional' AND target_id = pro.id AND action = 'professional.trades'
        AND created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'too_many';
  END IF;

  UPDATE public.professionals SET category_ids = category_id || extra WHERE id = pro.id RETURNING category_ids INTO result;
  -- The staff sees it in the history. No name: see 046, part 3
  PERFORM private.write_audit('professional.trades', 'professional', pro.id, NULL,
    jsonb_build_object('trades', pro.category_ids), jsonb_build_object('trades', result));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_my_trades(text[]) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.set_my_trades(text[]) TO authenticated;

-- ── 2. Which trade a job was for ──────────────────────────────
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS category_id text REFERENCES public.categories(id);
ALTER TABLE public.reviews  ADD COLUMN IF NOT EXISTS category_id text REFERENCES public.categories(id);
GRANT SELECT (category_id) ON public.reviews TO anon, authenticated;

-- Later changes of it by the browser are undone by trg_guard_columns (022)
CREATE OR REPLACE FUNCTION private.booking_trade()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  trades text[] := (SELECT category_ids FROM public.professionals WHERE id = NEW.professional_id);
BEGIN
  -- The same job, sent to another professional (send_to_another, 041)
  IF NEW.category_id IS NULL AND NEW.repeat_of IS NOT NULL THEN
    NEW.category_id := (SELECT coalesce(b.category_id, p.category_id) FROM public.bookings b
                        JOIN public.professionals p ON p.id = b.professional_id
                        WHERE b.id = NEW.repeat_of AND b.customer_id = NEW.customer_id);
  END IF;
  IF cardinality(trades) = 1 THEN
    NEW.category_id := trades[1];
  ELSIF NOT coalesce(NEW.category_id = ANY (trades), false) THEN
    NEW.category_id := NULL; -- not a trade of theirs: better nothing than something wrong
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.booking_trade() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_trade ON public.bookings;
CREATE TRIGGER trg_trade BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION private.booking_trade();

-- A review takes it from its booking, whatever the browser sent
CREATE OR REPLACE FUNCTION private.review_trade()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.category_id := (SELECT b.category_id FROM public.bookings b
                      WHERE b.id = NEW.booking_id AND b.professional_id = NEW.professional_id
                        AND b.customer_id = NEW.customer_id);
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.review_trade() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_trade ON public.reviews;
CREATE TRIGGER trg_trade BEFORE INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION private.review_trade();

-- Until today everybody had one trade, and could not change it once there
-- was a job or a review (046): so for these we know. Without the triggers:
-- no emails, no new dates
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.bookings b JOIN public.professionals p ON p.id = b.professional_id
             WHERE b.category_id IS NULL AND cardinality(p.category_ids) = 1) THEN
    ALTER TABLE public.bookings DISABLE TRIGGER USER;
    UPDATE public.bookings b SET category_id = p.category_id FROM public.professionals p
    WHERE p.id = b.professional_id AND b.category_id IS NULL AND cardinality(p.category_ids) = 1;
    ALTER TABLE public.bookings ENABLE TRIGGER USER;
  END IF;
  IF EXISTS (SELECT 1 FROM public.reviews r JOIN public.bookings b ON b.id = r.booking_id
             WHERE r.category_id IS NULL AND b.category_id IS NOT NULL) THEN
    ALTER TABLE public.reviews DISABLE TRIGGER USER;
    UPDATE public.reviews r SET category_id = b.category_id FROM public.bookings b
    WHERE b.id = r.booking_id AND r.category_id IS NULL AND b.category_id IS NOT NULL;
    ALTER TABLE public.reviews ENABLE TRIGGER USER;
  END IF;
END $$;

-- ── 3. Functions that asked for the one trade ─────────────────
-- Only the words that change are replaced, in whatever version the database
-- has now, so that nothing another migration added to them is lost.
-- If the words are not found, the whole file stops and nothing is saved.
DO $$
DECLARE
  t   record;
  def text;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    -- Others for the same job: whoever does that trade, also as a second one
    ('public.similar_professionals(uuid)',
     'p.id AS pro_id, p.category_id, p.city', 'p.id AS pro_id, coalesce(b.category_id, p.category_id) AS category_id, p.city'),
    ('public.similar_professionals(uuid)',
     'ON p.category_id = a.category_id AND', 'ON a.category_id = ANY (p.category_ids) AND'),
    -- "Tell me when a painter comes"
    ('public.matched_requests()',
     'p.category_id = r.category_id', 'r.category_id = ANY (p.category_ids)'),
    -- The yearly reminder follows the job, not the main trade
    ('public.next_service_date(uuid, text)',
     'AND p.category_id = p_category_id', 'AND coalesce(b.category_id, p.category_id) = p_category_id'),
    ('public.set_service_reminder(text, boolean, uuid)',
     'AND p.category_id = p_category_id', 'AND coalesce(b.category_id, p.category_id) = p_category_id'),
    ('public.run_service_reminders()',
     'AND p.category_id = r.category_id', 'AND coalesce(b.category_id, p.category_id) = r.category_id'),
    -- Coverage of the cities: an electrician who also paints covers both
    ('public.coverage_gaps(integer, integer, boolean, text, integer)',
     'SELECT p.id, p.category_id::text AS category_id,', 'SELECT p.id, p.category_ids,'),
    ('public.coverage_gaps(integer, integer, boolean, text, integer)',
     'SELECT c.id AS city_id, s.category_id, count(*)', 'SELECT c.id AS city_id, s.trade AS category_id, count(*)'),
    ('public.coverage_gaps(integer, integer, boolean, text, integer)',
     'FROM city c JOIN shown s ON', 'FROM city c JOIN (SELECT x.*, k.trade FROM shown x, unnest(x.category_ids) k(trade)) s ON')
  ) v(fn, old_words, new_words) LOOP
    def := pg_get_functiondef(t.fn::regprocedure);
    CONTINUE WHEN position(t.new_words IN def) > 0;
    IF position(t.old_words IN def) = 0 THEN
      RAISE EXCEPTION '160: "%" was not found in %', t.old_words, t.fn;
    END IF;
    EXECUTE replace(def, t.old_words, t.new_words);
  END LOOP;
END $$;

-- A category closes only when nobody works in it, as a second trade either.
-- Which categories somebody sees here still depends on their own group.
CREATE OR REPLACE FUNCTION public.staff_category_counts()
RETURNS TABLE (category_id text, professionals bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT k.trade, count(*) FROM public.professionals p, unnest(p.category_ids) k(trade)
  WHERE p.deleted_at IS NULL AND k.trade IN (SELECT private.staff_categories('categories.edit'))
  GROUP BY 1;
$$;
