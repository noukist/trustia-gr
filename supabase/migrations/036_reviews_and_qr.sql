-- =============================================================
-- 036_reviews_and_qr.sql
-- =============================================================
-- Asking for a review after a job, and answering a review in public.
--
--   1. An invitation is for ONE customer, for 30 days. Before, one link
--      allowed 50 reviews with no end, so one person with many accounts
--      could fill a profile.
--   2. The professional answers a review; they can never hide or edit it.
--   3. Both sides are told: a new review, an answer to it.
--
-- Safe to run again.
-- =============================================================

-- ── 1. Invitations ────────────────────────────────────────────
-- For whom it is, only for the professional's own list ("Κα Μαρία, βρύση")
ALTER TABLE public.review_invitations ADD COLUMN IF NOT EXISTS note text;

-- Whatever the browser sends, these are the terms.
-- Errors the site knows: invite_limit, too_long, bad_code
CREATE OR REPLACE FUNCTION public.check_new_invitation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF length(NEW.note) > 80 THEN RAISE EXCEPTION 'too_long'; END IF;
  -- The code is the only thing that protects the invitation
  IF NEW.code !~ '^[A-Za-z0-9]{10,40}$' THEN RAISE EXCEPTION 'bad_code'; END IF;
  -- One at a time per professional, or many at once would pass the count
  PERFORM pg_advisory_xact_lock(hashtextextended('invite:' || NEW.professional_id::text, 0));
  IF (SELECT count(*) FROM review_invitations
      WHERE professional_id = NEW.professional_id AND created_at > now() - interval '30 days') >= 30 THEN
    RAISE EXCEPTION 'invite_limit';
  END IF;
  NEW.max_uses   := 1;
  NEW.used_count := 0;
  NEW.created_at := now();
  NEW.expires_at := now() + interval '30 days';
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.check_new_invitation() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_check_new_invitation ON public.review_invitations;
CREATE TRIGGER trg_check_new_invitation BEFORE INSERT ON public.review_invitations
  FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated'))
  EXECUTE FUNCTION public.check_new_invitation();

-- A used invitation could be opened again by an UPDATE, and the monthly
-- limit avoided by a DELETE. So neither; an unused one can be cancelled.
REVOKE UPDATE, DELETE ON public.review_invitations FROM anon, authenticated;
CREATE OR REPLACE FUNCTION public.cancel_invitation(p_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE review_invitations i SET expires_at = now()
  FROM professionals p
  WHERE i.id = p_id AND p.id = i.professional_id AND p.user_id = auth.uid() AND i.used_count = 0;
$$;
REVOKE EXECUTE ON FUNCTION public.cancel_invitation(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.cancel_invitation(uuid) TO authenticated;

-- Two people with the same link in the same second: only one gets it
CREATE OR REPLACE FUNCTION public.count_invitation_use()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE review_invitations SET used_count = used_count + 1
  WHERE id = NEW.invitation_id AND used_count < max_uses;
  IF NOT FOUND THEN RAISE EXCEPTION 'invitation_used'; END IF;
  RETURN NULL;
END;
$$;

-- The old links for 50 people become links for one more, for 30 days
UPDATE public.review_invitations
SET max_uses = used_count + 1, expires_at = least(expires_at, now() + interval '30 days')
WHERE max_uses > 1 AND used_count < max_uses;

-- ── 2. The public answer of the professional ──────────────────
CREATE TABLE IF NOT EXISTS public.review_replies (
  review_id  uuid PRIMARY KEY REFERENCES public.reviews(id) ON DELETE CASCADE,
  text       text NOT NULL CHECK (length(text) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.review_replies ENABLE ROW LEVEL SECURITY;
-- Seen wherever the review itself is seen (the rule of reviews applies inside)
DROP POLICY IF EXISTS replies_read ON public.review_replies;
CREATE POLICY replies_read ON public.review_replies FOR SELECT
  USING (EXISTS (SELECT 1 FROM reviews r WHERE r.id = review_id));
REVOKE ALL ON public.review_replies FROM anon, authenticated;
GRANT SELECT ON public.review_replies TO anon, authenticated;

-- Writes, changes, or with an empty text removes the answer
CREATE OR REPLACE FUNCTION public.reply_to_review(p_review_id uuid, p_text text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  clean    text := btrim(coalesce(p_text, ''), E' \t\r\n');
  customer record;
  pro      record;
BEGIN
  SELECT p.first_name, p.last_name, p.slug, r.customer_id INTO pro
  FROM reviews r JOIN professionals p ON p.id = r.professional_id AND p.user_id = auth.uid()
  WHERE r.id = p_review_id AND r.status = 'active' AND r.deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;
  IF length(clean) > 1000 THEN RAISE EXCEPTION 'too_long'; END IF;

  IF clean = '' THEN
    DELETE FROM review_replies WHERE review_id = p_review_id;
    RETURN;
  END IF;

  INSERT INTO review_replies (review_id, text) VALUES (p_review_id, clean)
  ON CONFLICT (review_id) DO UPDATE SET text = excluded.text, updated_at = now();

  -- Told once per review, not at every correction
  SELECT c.user_id, c.language = 'en' AS en INTO customer FROM customers c WHERE c.id = pro.customer_id;
  IF customer.user_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM notifications WHERE user_id = customer.user_id AND kind = 'review_reply' AND link LIKE '%#review-' || p_review_id) THEN
    INSERT INTO notifications (user_id, title, body, link, channel, kind)
    VALUES (customer.user_id,
      CASE WHEN customer.en THEN 'Your review got an answer' ELSE 'Απάντησαν στην κριτική σου' END,
      concat_ws(' ', pro.first_name, pro.last_name),
      '/professional/' || pro.slug || '#review-' || p_review_id, 'inbox', 'review_reply');
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.reply_to_review(uuid, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.reply_to_review(uuid, text) TO authenticated;

-- ── 3. "You have a new review" ────────────────────────────────
CREATE OR REPLACE FUNCTION public.notify_on_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO notifications (user_id, title, body, link, channel, kind)
  SELECT p.user_id,
    CASE WHEN c.language = 'en' THEN 'New review: ' || NEW.rating || ' out of 5' ELSE 'Νέα κριτική: ' || NEW.rating || ' στα 5' END,
    CASE WHEN c.language = 'en' THEN 'Read it and answer in public, whether good or bad.' ELSE 'Διάβασέ την και απάντησε δημόσια, καλή ή κακή.' END,
    '/dashboard?tab=reviews', 'inbox', 'new_review'
  FROM professionals p LEFT JOIN customers c ON c.user_id = p.user_id
  WHERE p.id = NEW.professional_id AND p.user_id IS NOT NULL;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.notify_on_review() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_notify_on_review ON public.reviews;
CREATE TRIGGER trg_notify_on_review AFTER INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_review();
