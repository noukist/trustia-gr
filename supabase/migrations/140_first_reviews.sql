-- =============================================================
-- 140_first_reviews.sql: the first reviews of a new professional,
-- and one message after somebody looked at a phone number
-- =============================================================
-- Trustia is not the middleman: nobody is asked whether a job took place,
-- and nobody here decides who is right. The badge of a review says only
-- where it came from.
--
--   1. FIRST REVIEWS  A new professional may ask a few old customers
--      (setting first_review_links, 5). Each link is for one email and
--      opens only for the account that has confirmed that email. We never
--      write to that address: the professional sends the link.
--      Both sides see one sentence beside the button; which text and when is kept.
--      In the table these reviews have type 'founding', which the first
--      version of the database already allowed. They count once, like an
--      invitation, until the professional has enough reviews from bookings
--      (setting first_reviews_until, 10). Then they stay, but do not count.
--   2. AFTER A PHONE NUMBER  A signed-in customer who looked at a number
--      gets ONE message some days later (setting phone_review_days, 3):
--      "If they came, you can leave a review." Their review says that they
--      saw the number here, which is all we know. Type 'phone', and it
--      counts once: half of a review from a booking.
--   3. TRUST IS NOT FOR SALE (Stathi, 24 December 2026)  A review needs
--      something behind it: a booking that took place, a link from the
--      professional, or their number opened here while signed in. Without one
--      the database refuses it ('need_contact'). Older reviews stay.
--   4. MANY AT ONCE  When a professional gets many reviews in a day (setting
--      many_reviews_day, 6) staff find one report about it. Nothing is hidden.
--
-- Safe to run again. The site that is live now works with it unchanged.
-- =============================================================

-- ── 0. Settings, texts, columns ───────────────────────────────
INSERT INTO public.platform_settings (key, value, description) VALUES
  ('first_review_links',  '5'::jsonb,  'How many old customers a professional may ask for a first review'),
  ('many_reviews_day', '6'::jsonb, 'Staff get a report when a professional gets so many reviews in 24 hours (0 = never)'),
  ('first_reviews_until', '10'::jsonb, 'From so many reviews from bookings on, the first reviews no longer count'),
  ('phone_review_days',   '3'::jsonb,  'Days after looking at a phone number until the one message about a review; 0 = never')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION private.whole_setting(p_key text, p_otherwise integer)
RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce((SELECT (value #>> '{}')::numeric::integer FROM public.platform_settings WHERE key = p_key), p_otherwise);
$$;
REVOKE EXECUTE ON FUNCTION private.whole_setting(text, integer) FROM PUBLIC, anon, authenticated;

-- Word for word as in lib/first-reviews.ts. Never edit a text: add a new one
INSERT INTO public.consent_texts (id, kind, text_el, text_en) VALUES
  ('first-review-professional-1', 'first_review',
   'Με το κουμπί λες ότι ήταν πελάτης σου και ότι δεν του έδωσες τίποτα για την κριτική.',
   'By pressing the button you say that they were your customer and that you gave them nothing for the review.'),
  ('first-review-customer-1', 'first_review',
   'Με τη δημοσίευση λες ότι σου έκανε δουλειά και ότι δεν πήρες τίποτα για την κριτική.',
   'By publishing you say that they did a job for you and that you got nothing for the review.')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.review_invitations
  ADD COLUMN IF NOT EXISTS kind          text NOT NULL DEFAULT 'normal' CHECK (kind IN ('normal', 'first')),
  ADD COLUMN IF NOT EXISTS for_email     text,         -- only while the link is open
  ADD COLUMN IF NOT EXISTS declared_text text REFERENCES public.consent_texts(id),
  ADD COLUMN IF NOT EXISTS declared_at   timestamptz;

-- Not granted to the site (see 033): only for us, if it is ever asked
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS declared_text text REFERENCES public.consent_texts(id),
  ADD COLUMN IF NOT EXISTS declared_at   timestamptz;
ALTER TABLE public.reviews DROP CONSTRAINT IF EXISTS reviews_type_check;
ALTER TABLE public.reviews ADD CONSTRAINT reviews_type_check
  CHECK (type IN ('verified', 'invitation', 'user', 'founding', 'phone'));

-- ── 1. The links ──────────────────────────────────────────────
-- As in 036, but whoever writes to the table directly gets a normal one,
-- and the first ones are not part of the 30 a month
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
      WHERE professional_id = NEW.professional_id AND kind = 'normal' AND created_at > now() - interval '30 days') >= 30 THEN
    RAISE EXCEPTION 'invite_limit';
  END IF;
  NEW.kind          := 'normal';
  NEW.for_email     := NULL;
  NEW.declared_text := NULL;
  NEW.declared_at   := NULL;
  NEW.max_uses   := 1;
  NEW.used_count := 0;
  NEW.created_at := now();
  NEW.expires_at := now() + interval '30 days';
  RETURN NEW;
END;
$$;

-- One mailbox has many spellings: maria+1@… is maria@… (public.mailbox, 071)
-- Errors the site knows: not_yours, say_yes, bad_email, own_email,
-- too_long, already_asked, first_limit
CREATE OR REPLACE FUNCTION public.ask_first_review(p_email text, p_note text, p_yes text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  mail text := lower(btrim(coalesce(p_email, '')));
  pro  uuid := (SELECT p.id FROM public.professionals p WHERE p.user_id = auth.uid() AND p.deleted_at IS NULL);
  made uuid;
BEGIN
  IF pro IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;
  IF p_yes IS DISTINCT FROM 'first-review-professional-1' THEN RAISE EXCEPTION 'say_yes'; END IF;
  IF mail !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' OR length(mail) > 254 THEN RAISE EXCEPTION 'bad_email'; END IF;
  IF length(p_note) > 80 THEN RAISE EXCEPTION 'too_long'; END IF;
  IF EXISTS (SELECT 1 FROM auth.users u WHERE u.id = auth.uid() AND public.mailbox(u.email) = public.mailbox(mail)) THEN RAISE EXCEPTION 'own_email'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('invite:' || pro::text, 0));
  IF EXISTS (SELECT 1 FROM public.review_invitations i WHERE i.professional_id = pro AND public.mailbox(i.for_email) = public.mailbox(mail) AND i.expires_at > now()) THEN
    RAISE EXCEPTION 'already_asked';
  END IF;
  -- A link that ended or was cancelled before anybody used it gives its place back
  IF (SELECT count(*) FROM public.review_invitations i
      WHERE i.professional_id = pro AND i.kind = 'first' AND (i.used_count > 0 OR i.expires_at > now()))
     >= private.whole_setting('first_review_links', 5) THEN
    RAISE EXCEPTION 'first_limit';
  END IF;

  INSERT INTO public.review_invitations (professional_id, code, note, kind, for_email, declared_text, declared_at, max_uses, expires_at)
  VALUES (pro, replace(gen_random_uuid()::text, '-', ''), nullif(btrim(coalesce(p_note, '')), ''), 'first', mail, p_yes, now(), 1, now() + interval '30 days')
  RETURNING id INTO made;
  RETURN made;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.ask_first_review(text, text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.ask_first_review(text, text, text) TO authenticated;

-- 'normal', 'first', or 'other_email': a first link, but not for this account.
-- It never says for which email it is
CREATE OR REPLACE FUNCTION public.invitation_state(p_invitation_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN i.kind = 'normal' THEN 'normal'
    WHEN EXISTS (SELECT 1 FROM auth.users u WHERE u.id = auth.uid()
                 AND lower(u.email) = i.for_email AND u.email_confirmed_at IS NOT NULL) THEN 'first'
    ELSE 'other_email' END
  FROM public.review_invitations i WHERE i.id = p_invitation_id;
$$;
REVOKE EXECUTE ON FUNCTION public.invitation_state(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.invitation_state(uuid) TO anon, authenticated;

-- As in 036, and the email goes as soon as it is not needed
CREATE OR REPLACE FUNCTION public.cancel_invitation(p_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE review_invitations i SET expires_at = now(), for_email = NULL
  FROM professionals p
  WHERE i.id = p_id AND p.id = i.professional_id AND p.user_id = auth.uid() AND i.used_count = 0;
$$;
CREATE OR REPLACE FUNCTION public.count_invitation_use()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE review_invitations SET used_count = used_count + 1, for_email = NULL
  WHERE id = NEW.invitation_id AND used_count < max_uses;
  IF NOT FOUND THEN RAISE EXCEPTION 'invitation_used'; END IF;
  RETURN NULL;
END;
$$;

-- ── 2. Who looked at a number ─────────────────────────────────
-- The browser reports the look by itself (increment_phone_reveal), so anybody
-- could report one that never was. Only a number that reveal_phone() really
-- gave this person is noted (it keeps them for 24 hours, migration 032)
CREATE OR REPLACE FUNCTION private.only_real_looks()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.phone_reveal_limits l WHERE l.user_id = NEW.user_id AND l.professional_id = NEW.professional_id) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.only_real_looks() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_only_real_looks ON public.person_events;
CREATE TRIGGER trg_only_real_looks BEFORE INSERT ON public.person_events
  FOR EACH ROW WHEN (NEW.type = 'phone_revealed') EXECUTE FUNCTION private.only_real_looks();

-- A professional of the same trade looks at numbers for other reasons.
-- category_ids (all the trades of one person) comes with migration 160; read
-- through jsonb, this works before it and after it
CREATE OR REPLACE FUNCTION private.same_trade(p_user uuid, p_professional_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.professionals mine, public.professionals other
    WHERE mine.user_id = p_user AND mine.deleted_at IS NULL AND other.id = p_professional_id
      AND (jsonb_build_array(mine.category_id) || coalesce(to_jsonb(mine) -> 'category_ids', '[]'))
          ?| ARRAY(SELECT jsonb_array_elements_text(jsonb_build_array(other.category_id) || coalesce(to_jsonb(other) -> 'category_ids', '[]'))));
$$;
REVOKE EXECUTE ON FUNCTION private.same_trade(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.i_saw_phone(p_professional_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.person_events e
                 WHERE e.user_id = auth.uid() AND e.professional_id = p_professional_id AND e.type = 'phone_revealed')
     AND NOT private.same_trade(auth.uid(), p_professional_id);
$$;
REVOKE EXECUTE ON FUNCTION public.i_saw_phone(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.i_saw_phone(uuid) TO authenticated;

-- ── 3. What a new review is. As in 085, plus the two new kinds ─
CREATE OR REPLACE FUNCTION public.guard_review_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  kept  reviews%ROWTYPE;
  state text;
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
    -- Written before we knew anything, and changed after a booking or a call: now it has something behind it
    IF OLD.type IN ('user', 'phone') THEN
      SELECT b.id INTO kept.booking_id FROM bookings b
      WHERE b.customer_id = OLD.customer_id AND b.professional_id = OLD.professional_id AND b.status = 'completed'
        AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.booking_id = b.id)
      ORDER BY b.booking_date DESC NULLS LAST LIMIT 1;
      IF kept.booking_id IS NOT NULL THEN
        kept.type := 'verified'; kept.weight := 2.0;
      ELSIF public.i_saw_phone(OLD.professional_id) THEN
        kept.type := 'phone'; kept.weight := 1.0;
      END IF;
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
  NEW.declared_at   := NULL;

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
    NEW.booking_id := NULL;
    state := public.invitation_state(NEW.invitation_id);
    IF state = 'normal' THEN
      NEW.type := 'invitation'; NEW.weight := 1.0;
    ELSIF state = 'first' THEN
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
    NEW.type := 'phone'; NEW.weight := 1.0; NEW.booking_id := NULL; NEW.invitation_id := NULL;
  END IF;

  IF NEW.type <> 'founding' THEN NEW.declared_text := NULL; END IF;
  IF NEW.type NOT IN ('verified', 'invitation') THEN
    -- The four questions are for jobs, not for old times or a phone number
    NEW.on_time := NULL; NEW.kept_price := NULL; NEW.left_clean := NULL; NEW.call_again := NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- ── 4. The stars ──────────────────────────────────────────────
-- Do the first reviews of this professional still count?
CREATE OR REPLACE FUNCTION public.first_reviews_count(p_professional_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT count(*) < private.whole_setting('first_reviews_until', 10) FROM public.reviews
  WHERE professional_id = p_professional_id AND type = 'verified' AND status = 'active' AND deleted_at IS NULL;
$$;
REVOKE EXECUTE ON FUNCTION public.first_reviews_count(uuid) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.first_reviews_count(uuid) TO anon, authenticated;

-- Does a review of this kind count for this professional? The only place that decides
CREATE OR REPLACE FUNCTION private.review_counts(p_type text, p_professional_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE p_type
    WHEN 'founding' THEN public.first_reviews_count(p_professional_id)
    ELSE true END;
$$;
REVOKE EXECUTE ON FUNCTION private.review_counts(text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.recount_rating(p_professional_id uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  -- Weights: from a booking 2, invited or first 1, a number seen here 1
  UPDATE public.professionals p SET rating = n.rating, review_count = n.reviews
  FROM (SELECT coalesce(round(sum(r.rating * r.weight) / nullif(sum(r.weight), 0), 2), 0) AS rating, count(*) AS reviews
        FROM public.reviews r
        WHERE r.professional_id = p_professional_id AND r.deleted_at IS NULL AND r.status = 'active'
          AND private.review_counts(r.type::text, r.professional_id)) n
  WHERE p.id = p_professional_id AND (p.rating, p.review_count) IS DISTINCT FROM (n.rating, n.reviews);
$$;
REVOKE EXECUTE ON FUNCTION private.recount_rating(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.recalculate_professional_rating()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM private.recount_rating(coalesce(NEW.professional_id, OLD.professional_id));
  RETURN coalesce(NEW, OLD);
END;
$$;

-- The admin changes the number: the stars follow at once
CREATE OR REPLACE FUNCTION private.recount_first_reviews()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.recount_rating(x.professional_id)
  FROM (SELECT DISTINCT professional_id FROM public.reviews WHERE type = 'founding') x;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.recount_first_reviews() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_recount_first_reviews ON public.platform_settings;
CREATE TRIGGER trg_recount_first_reviews AFTER UPDATE OF value ON public.platform_settings
  FOR EACH ROW WHEN (NEW.key = 'first_reviews_until' AND NEW.value IS DISTINCT FROM OLD.value)
  EXECUTE FUNCTION private.recount_first_reviews();

-- ── 4b. Many reviews at once ──────────────────────────────────
-- Friends, or somebody's revenge: a person looks. The report has no reporter,
-- because the one who wrote the last review did not report anything
ALTER TABLE public.reports ALTER COLUMN reporter_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION private.many_reviews()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  most  integer := private.whole_setting('many_reviews_day', 6);
  today record;
BEGIN
  IF most = 0 THEN RETURN NULL; END IF;
  -- Two at the same moment must not open two reports
  PERFORM pg_advisory_xact_lock(hashtextextended('many_reviews:' || NEW.professional_id::text, 0));
  SELECT count(*) AS reviews, count(*) FILTER (WHERE r.rating >= 4) AS good, count(*) FILTER (WHERE r.rating <= 2) AS bad,
         count(*) FILTER (WHERE r.type = 'verified') AS booked
  INTO today FROM public.reviews r
  WHERE r.professional_id = NEW.professional_id AND r.deleted_at IS NULL AND r.created_at > now() - interval '24 hours';
  IF today.reviews >= most AND NOT EXISTS (
      SELECT 1 FROM public.reports o WHERE o.target_type = 'professional' AND o.target_id = NEW.professional_id
        AND o.reason = 'many_reviews' AND (o.status = 'pending' OR o.created_at > now() - interval '24 hours')) THEN
    INSERT INTO public.reports (reporter_id, target_type, target_id, reason, details)
    VALUES (NULL, 'professional', NEW.professional_id, 'many_reviews',
            today.reviews || ' κριτικές σε 24 ώρες: ' || today.good || ' με 4 ή 5 αστέρια, ' || today.bad || ' με 1 ή 2. Από κράτηση: ' || today.booked || '. Δεν κρύφτηκε τίποτα.');
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.many_reviews() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_many_reviews ON public.reviews;
CREATE TRIGGER trg_many_reviews AFTER INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION private.many_reviews();

-- ── 5. "If they came, you can leave a review" ─────────────────
-- Once per customer and professional, noted in the history of the person.
-- Somebody who looked at five plumbers gets one message, about the last
-- one, and no other plumber for a week. No question, no second reminder.
-- The hour is an argument only so that a test can choose one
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
      AND e.user_id::text NOT LIKE 'd0000000-%' AND p.id::text NOT LIKE 'd0000000-%'
      AND NOT private.same_trade(e.user_id, p.id)
      AND NOT EXISTS (SELECT 1 FROM reviews v WHERE v.customer_id = c.id AND v.professional_id = p.id)
      -- A booking has its own messages
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id = c.id AND b.professional_id = p.id
                      AND b.deleted_at IS NULL AND b.status IN ('pending', 'confirmed', 'completed'))
      AND NOT EXISTS (SELECT 1 FROM person_events a LEFT JOIN professionals o ON o.id = a.professional_id
                      WHERE a.user_id = e.user_id AND a.type = 'review_asked'
                        AND (a.professional_id = p.id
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

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('review-requests', '11-59/15 * * * *', 'SELECT public.run_review_requests()');
  END IF;
END $$;
