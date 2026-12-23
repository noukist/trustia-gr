-- =============================================================
-- 106_reviewer_name.sql: "Μαρία Π." instead of "Ανώνυμος"
-- =============================================================
-- The site may not read the customers table of other people (022), so every
-- review was signed "Ανώνυμος". Now the review itself carries a short
-- name: the first name and an initial. The full name is never public.
--
-- FROM    the name in the account, at the moment of writing. The browser
--         cannot choose another one.
-- OLD     reviews written before this file stay as they are: those people
--         were not told that their name would show.
-- UNTIL   the customer deletes their account; then the name goes too.
-- =============================================================

ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS author_name text;
GRANT SELECT (author_name) ON public.reviews TO anon, authenticated;  -- see 033

-- NULL (shown as "Ανώνυμος") when it does not look like a name: an email,
-- a phone number, a web address
CREATE OR REPLACE FUNCTION private.short_name(p_name text)
RETURNS text
LANGUAGE plpgsql IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  words text[] := regexp_split_to_array(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), ' ');
BEGIN
  IF words[1] = '' OR p_name ~ '[@0-9/<>]' OR p_name ~ '\w\.\w' OR length(words[1]) > 20 THEN RETURN NULL; END IF;
  IF cardinality(words) = 1 THEN RETURN words[1]; END IF;
  RETURN words[1] || ' ' || upper(left(words[cardinality(words)], 1)) || '.';
END;
$$;
REVOKE EXECUTE ON FUNCTION private.short_name(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.sign_review()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.author_name := (SELECT private.short_name(c.display_name) FROM public.customers c WHERE c.id = NEW.customer_id);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_sign_review ON public.reviews;
CREATE TRIGGER trg_sign_review BEFORE INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.sign_review();

-- What the review window shows before the review is sent
CREATE OR REPLACE FUNCTION public.my_review_name()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.short_name(c.display_name) FROM public.customers c WHERE c.user_id = auth.uid();
$$;

-- The account is deleted: the review may stay, the name not
CREATE OR REPLACE FUNCTION public.unsign_reviews()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.reviews SET author_name = NULL WHERE customer_id = NEW.id AND author_name IS NOT NULL;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_unsign_reviews ON public.customers;
CREATE TRIGGER trg_unsign_reviews AFTER UPDATE OF deleted_at ON public.customers
  FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION public.unsign_reviews();

REVOKE EXECUTE ON FUNCTION public.sign_review(), public.unsign_reviews() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.my_review_name() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_review_name() TO authenticated;
