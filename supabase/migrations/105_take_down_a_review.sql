-- =============================================================
-- 105_take_down_a_review.sql: staff take a review down, and put it back
-- =============================================================
-- Until now a report about a review could only be marked as read.
--
-- WHO     whoever handles the reports of that category, and a Global
--         admin. Never for their own profile, and never for a review they
--         wrote themselves, not even a Global admin.
-- WHY     one of the four reasons of the reviews policy. "It is a bad
--         review" is not among them, so it cannot be chosen.
-- WHAT    the review stays in the database, out of sight, and out of the
--         stars and the totals. Nothing is deleted, so it can come back.
-- TOLD    the person who wrote it, with the reason. They cannot get around
--         it with a new review for the same professional.
-- HISTORY who, when, which reason, and an optional note for the staff.
-- =============================================================

-- ── 1. Only through the functions below ───────────────────────
-- The rules let a Global admin change every row directly, which would
-- leave no history. And a review that is down must not be deleted by its
-- author, because a new one could then take its place.
CREATE OR REPLACE FUNCTION public.guard_review_standing()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'DELETE' THEN
      IF OLD.status <> 'active' THEN RAISE EXCEPTION 'review_is_down' USING ERRCODE = '42501'; END IF;
    ELSIF (NEW.status, NEW.removed_by, NEW.removed_reason) IS DISTINCT FROM (OLD.status, OLD.removed_by, OLD.removed_reason) THEN
      RAISE EXCEPTION 'use_staff_take_down_review' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_standing ON public.reviews; -- after trg_guard_columns, in the order of the names
CREATE TRIGGER trg_guard_standing BEFORE UPDATE OR DELETE ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_review_standing();

-- ── 2. May the signed-in person decide about this review? ─────
CREATE OR REPLACE FUNCTION private.review_for_staff(p_review_id uuid)
RETURNS public.reviews
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  review public.reviews%ROWTYPE;
  pro    public.professionals%ROWTYPE;
BEGIN
  -- Two people deciding at the same moment: the second waits
  SELECT * INTO review FROM public.reviews WHERE id = p_review_id AND deleted_at IS NULL FOR UPDATE;
  SELECT * INTO pro FROM public.professionals WHERE id = review.professional_id;
  -- The same answer for "does not exist" and "not yours to decide"
  IF pro.id IS NULL OR NOT (public.is_admin() OR pro.category_id IN (SELECT private.staff_categories('reports.handle'))) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF pro.user_id = auth.uid() THEN
    RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.customers c WHERE c.id = review.customer_id AND c.user_id = auth.uid()) THEN
    RAISE EXCEPTION 'own_review' USING ERRCODE = '42501';
  END IF;
  RETURN review;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.review_for_staff(uuid) FROM PUBLIC;

-- The name of the professional, for the history and the message
CREATE OR REPLACE FUNCTION private.professional_name(p_id uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT concat_ws(' ', first_name, last_name) FROM public.professionals WHERE id = p_id;
$$;
REVOKE EXECUTE ON FUNCTION private.professional_name(uuid) FROM PUBLIC;

-- Down and up again ten times is ten lines in the history, but not ten
-- emails: each message about a review goes out once a day
CREATE OR REPLACE FUNCTION private.told_today(p_user uuid, p_kind text, p_review_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.notifications n
    WHERE n.user_id = p_user AND n.kind = p_kind AND n.link LIKE '%' || p_review_id || '%' AND n.created_at > now() - interval '24 hours');
$$;
REVOKE EXECUTE ON FUNCTION private.told_today(uuid, text, uuid) FROM PUBLIC;

-- ── 3. Down ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.staff_take_down_review(p_review_id uuid, p_reason text, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  review public.reviews%ROWTYPE := private.review_for_staff(p_review_id);
  note   text := nullif(btrim(coalesce(p_note, ''), E' \t\r\n'), '');
BEGIN
  IF p_reason IS NULL OR p_reason NOT IN ('not_customer', 'inappropriate', 'personal_info', 'spam') THEN
    RAISE EXCEPTION 'bad_reason';
  END IF;
  IF length(note) > 500 THEN RAISE EXCEPTION 'too_long'; END IF;
  IF review.status = 'removed' THEN RAISE EXCEPTION 'review_changed'; END IF;

  UPDATE public.reviews SET status = 'removed', removed_by = auth.uid(), removed_reason = p_reason WHERE id = review.id;
  -- What people reported is now dealt with
  UPDATE public.reports SET status = 'resolved', resolved_by = auth.uid()
  WHERE target_type = 'review' AND target_id = review.id AND status = 'pending';

  PERFORM private.write_audit('review.take_down', 'review', review.id, private.professional_name(review.professional_id),
    NULL, jsonb_strip_nulls(jsonb_build_object('review_reason', p_reason, 'rating', review.rating, 'note', note)));

  INSERT INTO public.notifications (user_id, title, body, link, channel, kind)
  SELECT c.user_id,
    CASE WHEN c.language = 'en' THEN 'Your review was taken down' ELSE 'Κατεβάσαμε μια κριτική σου' END,
    CASE WHEN c.language = 'en'
      THEN private.professional_name(p.id) || '. Reason: ' || CASE p_reason
        WHEN 'not_customer'  THEN 'we found no sign that this job took place.'
        WHEN 'inappropriate' THEN 'insulting or inappropriate wording.'
        WHEN 'personal_info' THEN 'it shows personal details.'
        ELSE 'advertising or spam.' END || ' If you disagree, write to us.'
      ELSE private.professional_name(p.id) || '. Λόγος: ' || CASE p_reason
        WHEN 'not_customer'  THEN 'δεν βρήκαμε ότι έγινε αυτή η δουλειά.'
        WHEN 'inappropriate' THEN 'προσβλητικό ή ακατάλληλο κείμενο.'
        WHEN 'personal_info' THEN 'δείχνει προσωπικά στοιχεία.'
        ELSE 'διαφήμιση ή spam.' END || ' Αν διαφωνείς, γράψε μας.' END,
    '/professional/' || p.slug || '?down=' || review.id || '#my-review', 'inbox', 'review_down'
  FROM public.customers c, public.professionals p
  WHERE c.id = review.customer_id AND c.user_id IS NOT NULL AND c.deleted_at IS NULL AND p.id = review.professional_id
    AND NOT private.told_today(c.user_id, 'review_down', review.id);
END;
$$;

-- ── 4. Back ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.staff_restore_review(p_review_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  review public.reviews%ROWTYPE := private.review_for_staff(p_review_id);
BEGIN
  IF review.status <> 'removed' THEN RAISE EXCEPTION 'review_changed'; END IF;
  UPDATE public.reviews SET status = 'active', removed_by = NULL, removed_reason = NULL WHERE id = review.id;

  PERFORM private.write_audit('review.restore', 'review', review.id, private.professional_name(review.professional_id),
    NULL, jsonb_build_object('rating', review.rating));

  INSERT INTO public.notifications (user_id, title, body, link, channel, kind)
  SELECT c.user_id,
    CASE WHEN c.language = 'en' THEN 'Your review is back' ELSE 'Η κριτική σου φαίνεται ξανά' END,
    CASE WHEN c.language = 'en' THEN private.professional_name(p.id) || '. We looked at it again and put it back.'
         ELSE private.professional_name(p.id) || '. Την ξανακοιτάξαμε και την επαναφέραμε.' END,
    '/professional/' || p.slug || '#review-' || review.id, 'inbox', 'review_back'
  FROM public.customers c, public.professionals p
  WHERE c.id = review.customer_id AND c.user_id IS NOT NULL AND c.deleted_at IS NULL AND p.id = review.professional_id
    AND NOT private.told_today(c.user_id, 'review_back', review.id);
END;
$$;

-- ── 5. For the page of the professional ───────────────────────
-- The reason, when the signed-in customer's own review is down. Without
-- this they would see the button "Write a review" and only get an error.
CREATE OR REPLACE FUNCTION public.my_review_down(p_professional_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.removed_reason FROM public.reviews r
  JOIN public.customers c ON c.id = r.customer_id AND c.user_id = auth.uid()
  WHERE r.professional_id = p_professional_id AND r.status = 'removed' AND r.deleted_at IS NULL
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.staff_take_down_review(uuid, text, text), public.staff_restore_review(uuid),
  public.my_review_down(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.staff_take_down_review(uuid, text, text), public.staff_restore_review(uuid),
  public.my_review_down(uuid) TO authenticated;
