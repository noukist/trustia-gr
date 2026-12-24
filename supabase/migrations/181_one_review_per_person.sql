-- =============================================================
-- 181_one_review_per_person.sql
-- =============================================================
-- Stathi, 24 December 2026: one person, one review of each professional.
-- It replaces the rule of 141, where every month could bring a new one and
-- an angry customer could fill a profile.
--
--   The first 30 days (review_edit_days)   corrected as often as they like
--   After that                             changed once, 6 months or more
--                                          (review_change_months) after they
--                                          last wrote. The new words replace the old
--   Deleted                                a new one waits the same 6 months,
--                                          or deleting would go around the rule
--
-- ONE PERSON is one mailbox: maria+2@gmail.com and m.aria@gmail.com are
-- maria@gmail.com (private.person_key). Two real addresses are still two people.
-- The same rule stops a professional from reviewing their own profile that way.
--
--   reviews.favourite   the one review the professional put first. It hides
--                       nothing and changes no stars. When its author changes
--                       the stars or the words, it is no longer the favourite.
--
-- Reviews of the past stay, also where one person has several: only the
-- latest counts, as since 141.
--
-- Needs 140, 141 and 152. Before the merge. Safe to run again.
-- BACK: run 141 again, and guard_review_columns, limit_reviews and
-- my_review_until of 140. The column may stay.
-- =============================================================

-- ── 1. One mailbox, one person ────────────────────────────────
CREATE OR REPLACE FUNCTION private.person_key(p_email text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN x.host IN ('gmail.com', 'googlemail.com') THEN replace(x.box, '.', '') || '@gmail.com'
              ELSE x.box || '@' || x.host END
  FROM (SELECT coalesce(nullif(split_part(split_part(e.address, '@', 1), '+', 1), ''), split_part(e.address, '@', 1)) AS box,
               split_part(e.address, '@', 2) AS host
        FROM (SELECT lower(btrim(p_email)) AS address) e) x
  WHERE x.host <> '';  -- no address: NULL, which is like nobody
$$;

CREATE OR REPLACE FUNCTION private.key_of_customer(p_customer_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.person_key(u.email) FROM public.customers c JOIN auth.users u ON u.id = c.user_id WHERE c.id = p_customer_id;
$$;

-- Is this the profile of the person who is signed in, also under another address of the same mailbox?
CREATE OR REPLACE FUNCTION public.my_own_profile(p_professional_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.professionals p
    JOIN auth.users owner ON owner.id = p.user_id
    JOIN auth.users me    ON me.id = auth.uid()
    WHERE p.id = p_professional_id AND (owner.id = me.id OR private.person_key(owner.email) = private.person_key(me.email)));
$$;
REVOKE EXECUTE ON FUNCTION private.person_key(text), private.key_of_customer(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.my_own_profile(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_own_profile(uuid) TO authenticated;

-- ── 2. Has this person written already? ───────────────────────
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('review_change_months', '6'::jsonb, 'After the days for corrections, the author may change a review once every so many months; after deleting one, a new one waits as long')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.review_change_months()
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$ SELECT greatest(private.whole_setting('review_change_months', 6), 1) $$;

-- From when a review may change again, once the first days are over
CREATE OR REPLACE FUNCTION public.review_change_from(p_created timestamptz, p_edited timestamptz)
RETURNS timestamptz
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT coalesce(p_edited, p_created) + make_interval(months => public.review_change_months()) $$;
REVOKE EXECUTE ON FUNCTION public.review_change_months(), public.review_change_from(timestamptz, timestamptz) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.review_change_months(), public.review_change_from(timestamptz, timestamptz) TO anon, authenticated, service_role;

-- The name is of 141, where a month opened the way. Now any review of this
-- person is enough, also one that staff took down, and from any of their addresses
CREATE OR REPLACE FUNCTION private.too_soon(p_customer_id uuid, p_professional_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.reviews r
    LEFT JOIN public.customers c ON c.id = r.customer_id
    LEFT JOIN auth.users u       ON u.id = c.user_id
    WHERE r.professional_id = p_professional_id AND r.deleted_at IS NULL
      AND (r.customer_id = p_customer_id OR private.person_key(u.email) = (SELECT private.key_of_customer(p_customer_id))));
$$;

-- They deleted one: from when a new one. NULL: nothing to wait for
CREATE OR REPLACE FUNCTION private.deleted_wait(p_customer_id uuid, p_professional_id uuid)
RETURNS timestamptz
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT max(d.wait_until) FROM private.deleted_reviews d
  LEFT JOIN public.customers c ON c.id = d.customer_id
  LEFT JOIN auth.users u       ON u.id = c.user_id
  WHERE d.professional_id = p_professional_id AND d.wait_until > now()
    AND (d.customer_id = p_customer_id OR private.person_key(u.email) = (SELECT private.key_of_customer(p_customer_id)));
$$;
REVOKE EXECUTE ON FUNCTION private.too_soon(uuid, uuid), private.deleted_wait(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- ── 3. The favourite ──────────────────────────────────────────
ALTER TABLE public.reviews ADD COLUMN IF NOT EXISTS favourite boolean NOT NULL DEFAULT false;
GRANT SELECT (favourite) ON public.reviews TO anon, authenticated;  -- see 033
CREATE UNIQUE INDEX IF NOT EXISTS reviews_one_favourite ON public.reviews (professional_id) WHERE favourite;

-- NULL: none any more. Only the professional, only a review of theirs that is on the page
CREATE OR REPLACE FUNCTION public.pick_favourite_review(p_review_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro uuid;
BEGIN
  SELECT p.id INTO pro FROM public.professionals p WHERE p.user_id = auth.uid() AND p.deleted_at IS NULL FOR UPDATE;
  IF pro IS NULL OR (p_review_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.reviews r WHERE r.id = p_review_id AND r.professional_id = pro AND r.status = 'active' AND r.deleted_at IS NULL)) THEN
    RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501';
  END IF;
  UPDATE public.reviews SET favourite = false WHERE professional_id = pro AND favourite AND id IS DISTINCT FROM p_review_id;
  UPDATE public.reviews SET favourite = true  WHERE id = p_review_id AND NOT favourite;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.pick_favourite_review(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.pick_favourite_review(uuid) TO authenticated;

-- ── 4. What a new review is, and what may change ──────────────
-- As in 140, plus: one change every six months, the favourite, the other address of a professional
CREATE OR REPLACE FUNCTION public.guard_review_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  kept  reviews%ROWTYPE;
  state text;
  free  boolean;  -- the first days, when it can be corrected as often as they like
BEGIN
  IF NOT public.is_direct_user_write() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    free := OLD.created_at >= now() - make_interval(days => public.review_edit_days());
    IF NOT free AND public.review_change_from(OLD.created_at, OLD.edited_at) > now() THEN
      RAISE EXCEPTION 'review_locked' USING ERRCODE = '42501';
    END IF;
    -- Only the stars, the text and the answers of a review can be edited
    kept := OLD;
    kept.rating     := NEW.rating;
    kept.text       := NEW.text;
    -- What readers see: "corrected", with the date. The answers are never shown one by one
    IF (NEW.rating, NEW.text) IS DISTINCT FROM (OLD.rating, OLD.text) THEN
      kept.edited_at := now();
      kept.favourite := false;  -- the professional chose other words, or other stars
    END IF;
    -- Later there is one change, whatever it was
    IF NOT free THEN kept.edited_at := now(); END IF;
    kept.updated_at := NEW.updated_at;
    IF OLD.type IN ('verified', 'invitation') THEN
      kept.on_time    := NEW.on_time;
      kept.kept_price := NEW.kept_price;
      kept.left_clean := NEW.left_clean;
      kept.call_again := NEW.call_again;
    END IF;
    -- Written before we knew anything, and changed after a booking or a call: now it has something behind it
    IF OLD.type IN ('user', 'phone') THEN
      kept.booking_id := public.my_booking_to_review(OLD.professional_id);
      IF kept.booking_id IS NOT NULL THEN
        kept.type := 'verified'; kept.weight := 2.0;
      ELSIF public.i_saw_phone(OLD.professional_id) THEN
        kept.type := 'phone'; kept.weight := 1.0;
      END IF;
    END IF;
    RETURN kept;
  END IF;

  -- With another address of the same mailbox neither
  IF EXISTS (SELECT 1 FROM professionals p
             WHERE p.id = NEW.professional_id AND p.user_id = auth.uid())
     OR public.my_own_profile(NEW.professional_id) THEN
    RAISE EXCEPTION 'professionals cannot review themselves' USING ERRCODE = '42501';
  END IF;

  NEW.status        := 'active';
  NEW.removed_by    := NULL;
  NEW.deleted_at    := NULL;
  NEW.created_at    := now();
  NEW.declared_at   := NULL;
  NEW.edited_at     := NULL;
  NEW.favourite     := false;

  -- Whatever the browser sends: the database looks for what is behind it
  NEW.booking_id := public.my_booking_to_review(NEW.professional_id, NEW.booking_id);
  IF NEW.booking_id IS NOT NULL THEN
    NEW.type := 'verified';   NEW.weight := 2.0; NEW.invitation_id := NULL;
  ELSIF NEW.invitation_id IS NOT NULL
        AND public.is_open_invitation(NEW.invitation_id, NEW.professional_id)
        AND public.invitation_state(NEW.invitation_id) <> 'normal' THEN
    state := public.invitation_state(NEW.invitation_id);
    IF state = 'first' THEN
      IF NEW.declared_text IS DISTINCT FROM 'first-review-customer-1' THEN RAISE EXCEPTION 'say_yes'; END IF;
      NEW.type := 'founding';   NEW.weight := 1.0; NEW.declared_at := now();
    ELSE
      RAISE EXCEPTION 'other_email';
    END IF;
  ELSE
    IF NOT public.i_saw_phone(NEW.professional_id) THEN
      RAISE EXCEPTION 'need_contact' USING ERRCODE = '42501';
    END IF;
    -- They looked at the number here. Whether there was a job, we do not know
    NEW.type := 'phone'; NEW.weight := 1.0; NEW.invitation_id := NULL;
  END IF;

  IF NEW.type <> 'founding' THEN NEW.declared_text := NULL; END IF;
  IF NEW.type <> 'verified' THEN
    -- The four questions are for jobs, not for old times or a phone number
    NEW.on_time := NULL; NEW.kept_price := NULL; NEW.left_clean := NULL; NEW.call_again := NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- As in 141, plus: two windows of one person wait for each other also under two addresses
CREATE OR REPLACE FUNCTION private.guard_second_review()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('review:' || coalesce(private.key_of_customer(NEW.customer_id), NEW.customer_id::text) || NEW.professional_id::text, 0));
    IF private.too_soon(NEW.customer_id, NEW.professional_id) THEN
      RAISE EXCEPTION 'review_too_soon' USING ERRCODE = '42501';
    END IF;
    NEW.counts := true;
  ELSE
    NEW.counts := OLD.counts;
  END IF;
  -- Only older reviews can say "booked again"
  NEW.again := NEW.type = 'verified' AND EXISTS (
    SELECT 1 FROM public.reviews r WHERE r.customer_id = NEW.customer_id AND r.professional_id = NEW.professional_id
      AND r.id <> NEW.id AND r.type = 'verified' AND r.deleted_at IS NULL AND r.created_at < NEW.created_at);
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.guard_second_review() FROM PUBLIC, anon, authenticated;

-- ── 5. Deleted, and written again ─────────────────────────────
-- As in 140, with the months instead of the days
CREATE OR REPLACE FUNCTION private.limit_reviews()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM private.deleted_reviews WHERE wait_until IS NULL OR wait_until < now();  -- nothing older is kept
    INSERT INTO private.deleted_reviews (customer_id, professional_id, wait_until)
    VALUES (OLD.customer_id, OLD.professional_id, now() + make_interval(months => public.review_change_months()));
    RETURN NULL;
  END IF;
  IF private.deleted_wait(NEW.customer_id, NEW.professional_id) IS NOT NULL THEN
    RAISE EXCEPTION 'wait_after_delete' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.limit_reviews() FROM PUBLIC, anon, authenticated;

-- ── 6. What the page says to the author ───────────────────────
--   edit_until    the first days: corrected as often as they like, until then
--   change_from   after them: one change, from then. can_change: that day has come
--   wait_until    they deleted one, and a new one waits
--   elsewhere     they wrote with another address of the same mailbox
--   months        how long is long (review_change_months)
-- New columns, so the function is made again. The older site reads the ones it knows
DROP FUNCTION IF EXISTS public.my_review_state(uuid);
CREATE FUNCTION public.my_review_state(p_professional_id uuid)
RETURNS TABLE (edit_until timestamptz, change_from timestamptz, can_change boolean, wait_until timestamptz, elsewhere boolean, months integer)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN x.free_until > now() THEN x.free_until END,
         CASE WHEN x.free_until <= now() THEN public.review_change_from(x.created_at, x.edited_at) END,
         x.free_until <= now() AND public.review_change_from(x.created_at, x.edited_at) <= now(),
         private.deleted_wait(c.id, p_professional_id),
         x.id IS NULL AND private.too_soon(c.id, p_professional_id),
         public.review_change_months()
  FROM public.customers c
  LEFT JOIN LATERAL (
    SELECT r.id, r.created_at, r.edited_at, r.created_at + make_interval(days => public.review_edit_days()) AS free_until
    FROM public.reviews r
    WHERE r.customer_id = c.id AND r.professional_id = p_professional_id AND r.deleted_at IS NULL
    ORDER BY r.created_at DESC LIMIT 1) x ON true
  WHERE c.user_id = auth.uid();
$$;
REVOKE EXECUTE ON FUNCTION public.my_review_state(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.my_review_state(uuid) TO authenticated;

-- ── 7. The message a few days after a phone number ────────────
-- As in 141, for people who have not written yet, and only once
CREATE OR REPLACE FUNCTION public.run_review_requests(p_hour numeric DEFAULT extract(hour FROM now() AT TIME ZONE 'Europe/Athens'))
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  days integer := private.whole_setting('phone_review_days', 3);
  r    record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('review_requests', 0));
  UPDATE review_invitations SET for_email = NULL WHERE for_email IS NOT NULL AND expires_at <= now();

  IF days <= 0 OR p_hour NOT BETWEEN 10 AND 19 THEN RETURN; END IF;
  FOR r IN
    SELECT DISTINCT ON (e.user_id, p.category_id)
      e.user_id, p.id, p.slug, concat_ws(' ', p.first_name, p.last_name) AS name, c.language = 'en' AS en
    FROM (SELECT user_id, professional_id, max(created_at) AS seen FROM person_events
          WHERE type = 'phone_revealed' AND professional_id IS NOT NULL GROUP BY 1, 2) e
    JOIN customers c     ON c.user_id = e.user_id AND c.deleted_at IS NULL
    JOIN professionals p ON p.id = e.professional_id AND p.deleted_at IS NULL AND p.status = 'active'
    WHERE e.seen BETWEEN now() - make_interval(days => days + 7) AND now() - make_interval(days => days)
      -- Made-up people and profiles
      AND e.user_id::text NOT LIKE 'd0000000-%' AND NOT is_demo_professional(p.id)
      AND NOT private.same_trade(e.user_id, p.id)
      -- One review for each person: whoever wrote, or deleted it lately, is not asked again
      AND NOT private.too_soon(c.id, p.id) AND private.deleted_wait(c.id, p.id) IS NULL
      -- A booking has its own messages
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id = c.id AND b.professional_id = p.id
                      AND b.deleted_at IS NULL AND b.status IN ('pending', 'confirmed', 'completed'))
      AND NOT EXISTS (SELECT 1 FROM person_events a LEFT JOIN professionals o ON o.id = a.professional_id
                      WHERE a.user_id = e.user_id AND a.type = 'review_asked'
                        AND (a.professional_id = p.id -- asked once
                             OR (o.category_id = p.category_id AND a.created_at > now() - interval '7 days')))
    ORDER BY e.user_id, p.category_id, e.seen DESC
  LOOP
    INSERT INTO person_events (user_id, type, professional_id) VALUES (r.user_id, 'review_asked', r.id);
    INSERT INTO notifications (user_id, title, body, link, channel, kind)
    VALUES (r.user_id,
      CASE WHEN r.en THEN 'If they came, you can leave a review' ELSE 'Αν ήρθε, μπορείς να αφήσεις κριτική' END,
      CASE WHEN r.en
        THEN 'You looked at a phone number: ' || r.name || '. Good or bad, your opinion helps the next person. If there was no job, you do not need to do anything.'
        ELSE 'Είδες το τηλέφωνο: ' || r.name || '. Καλή ή κακή, η γνώμη σου βοηθάει τον επόμενο. Αν δεν έγινε δουλειά, δεν χρειάζεται να κάνεις τίποτα.' END,
      '/professional/' || r.slug || '?review=1', 'inbox', 'phone_review');
  END LOOP;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.run_review_requests(numeric) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.run_review_requests(numeric) TO service_role;
