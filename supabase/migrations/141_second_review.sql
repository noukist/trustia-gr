-- =============================================================
-- 141_second_review.sql: the same customer writes again
-- =============================================================
-- Stathi, 24 December 2026: a customer may write a second review of the same
-- professional. When: 30 days or more after the last one (review_edit_days,
-- the same number as for corrections, for every trade), and with something new
-- behind it: a booking whose time came after the last review, or the phone
-- number opened again since then. A link for a first review works only once.
--
-- All of them stay on the page. Only the LATEST counts, in the stars, in the
-- number of reviews, in the order and in the totals of the four questions:
-- otherwise one happy customer could lift a profile alone.
--
--   reviews.counts  is this the latest one of this customer? Kept by a trigger.
--                   Which KINDS count is decided in private.review_counts (140)
--   reviews.again   from a booking, by somebody who had written from a booking
--                   before. The page says "booked again". Never after a phone
--                   number alone: there we do not know of a job
--
-- After 140 and before 152. Safe to run again. The site before it keeps working.
-- =============================================================

-- ── 1. More than one per customer and professional ────────────
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS counts boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS again  boolean NOT NULL DEFAULT false;
GRANT SELECT (counts, again) ON public.reviews TO anon, authenticated;

-- The rule lives in the trigger of number 3 now; the index only makes looking fast
DROP INDEX IF EXISTS public.reviews_one_active_per_customer_pro;
CREATE INDEX IF NOT EXISTS idx_reviews_customer_pro ON public.reviews (customer_id, professional_id, created_at DESC) WHERE deleted_at IS NULL;

-- ── 2. What is new since the last review ──────────────────────
-- When a job took place, as far as a booking tells: its hour, or the end of its day
CREATE OR REPLACE FUNCTION private.job_moment(p_date date, p_time time)
RETURNS timestamptz
LANGUAGE sql STABLE
SET search_path = ''
AS $$ SELECT (p_date + coalesce(p_time, '24:00'::time)) AT TIME ZONE 'Europe/Athens' $$;

CREATE OR REPLACE FUNCTION private.written_since(p_customer_id uuid, p_professional_id uuid, p_when timestamptz)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.reviews r WHERE r.customer_id = p_customer_id AND r.professional_id = p_professional_id
                 AND r.deleted_at IS NULL AND r.created_at > p_when);
$$;

-- Too early for another one, or the last one was taken down by staff
CREATE OR REPLACE FUNCTION private.too_soon(p_customer_id uuid, p_professional_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.reviews r WHERE r.customer_id = p_customer_id AND r.professional_id = p_professional_id
                 AND r.deleted_at IS NULL
                 AND (r.status = 'removed' OR r.created_at + make_interval(days => public.review_edit_days()) > now()));
$$;

-- A job that this customer can still write about
CREATE OR REPLACE FUNCTION private.new_job(p_customer_id uuid, p_professional_id uuid, p_date date, p_time time)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NOT private.too_soon(p_customer_id, p_professional_id)
     AND NOT private.written_since(p_customer_id, p_professional_id, private.job_moment(p_date, p_time));
$$;
REVOKE EXECUTE ON FUNCTION private.job_moment(date, time), private.written_since(uuid, uuid, timestamptz),
  private.too_soon(uuid, uuid), private.new_job(uuid, uuid, date, time) FROM PUBLIC, anon, authenticated;

-- As in 140, plus: opened after my last review
CREATE OR REPLACE FUNCTION public.i_saw_phone(p_professional_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.person_events e
                 WHERE e.user_id = auth.uid() AND e.professional_id = p_professional_id AND e.type = 'phone_revealed'
                   AND NOT EXISTS (SELECT 1 FROM public.customers c WHERE c.user_id = e.user_id
                                   AND private.written_since(c.id, p_professional_id, e.created_at)))
     AND NOT private.same_trade(auth.uid(), p_professional_id);
$$;

-- As in 140, plus the line with written_since
CREATE OR REPLACE FUNCTION public.my_booking_to_review(p_professional_id uuid, p_booking_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT b.id FROM public.bookings b
  JOIN public.customers c ON c.id = b.customer_id AND c.user_id = auth.uid()
  WHERE b.professional_id = p_professional_id AND b.deleted_at IS NULL
    AND b.status IN ('confirmed', 'completed', 'no_show')
    AND (CASE WHEN b.start_time IS NULL
              THEN b.booking_date < (now() AT TIME ZONE 'Europe/Athens')::date
              ELSE b.booking_date + b.start_time <= now() AT TIME ZONE 'Europe/Athens' END
         OR b.professional_happened
         OR (b.status = 'completed' AND b.customer_happened IS NOT TRUE))
    AND NOT EXISTS (SELECT 1 FROM public.reviews r WHERE r.booking_id = b.id)
    AND NOT private.written_since(c.id, b.professional_id, private.job_moment(b.booking_date, b.start_time))
  ORDER BY (b.id = p_booking_id) DESC NULLS LAST, b.booking_date DESC LIMIT 1;
$$;

-- For the page of a booking, for both sides: is there nothing more to write about it?
CREATE OR REPLACE FUNCTION public.booking_reviewed(p_booking_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NOT private.new_job(b.customer_id, b.professional_id, b.booking_date, b.start_time)
  FROM public.bookings b
  WHERE b.id = p_booking_id
    AND (EXISTS (SELECT 1 FROM public.customers c WHERE c.id = b.customer_id AND c.user_id = auth.uid())
      OR EXISTS (SELECT 1 FROM public.professionals p WHERE p.id = b.professional_id AND p.user_id = auth.uid()));
$$;

-- For the list of bookings: with whom is it too early to write again?
CREATE OR REPLACE FUNCTION public.my_bookings_to_review()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT b.id FROM public.bookings b JOIN public.customers c ON c.id = b.customer_id AND c.user_id = auth.uid()
  WHERE b.deleted_at IS NULL AND b.status IN ('confirmed', 'completed', 'no_show')
    AND private.new_job(b.customer_id, b.professional_id, b.booking_date, b.start_time);
$$;

-- edit_until: my latest review can still be corrected. wait_until: I deleted one, and a new one waits
CREATE OR REPLACE FUNCTION public.my_review_state(p_professional_id uuid)
RETURNS TABLE (edit_until timestamptz, wait_until timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    (SELECT max(r.created_at) + make_interval(days => public.review_edit_days()) FROM public.reviews r
     WHERE r.customer_id = c.id AND r.professional_id = p_professional_id AND r.deleted_at IS NULL
     HAVING max(r.created_at) + make_interval(days => public.review_edit_days()) > now()),
    (SELECT max(d.wait_until) FROM private.deleted_reviews d
     WHERE d.customer_id = c.id AND d.professional_id = p_professional_id AND d.wait_until > now())
  FROM public.customers c WHERE c.user_id = auth.uid();
$$;
REVOKE EXECUTE ON FUNCTION public.booking_reviewed(uuid), public.my_bookings_to_review(), public.my_review_state(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.booking_reviewed(uuid), public.my_bookings_to_review(), public.my_review_state(uuid) TO authenticated;

-- ── 3. What the database refuses, and what it notes ───────────
-- After trg_guard_columns (by name), which has already decided the kind
CREATE OR REPLACE FUNCTION private.guard_second_review()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  mine public.reviews;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Two windows at the same moment: the second waits here, and then sees the first
    PERFORM pg_advisory_xact_lock(hashtextextended('review:' || NEW.customer_id::text || NEW.professional_id::text, 0));
    IF private.too_soon(NEW.customer_id, NEW.professional_id) THEN
      RAISE EXCEPTION 'review_too_soon' USING ERRCODE = '42501';
    END IF;
    IF NEW.type = 'founding' AND private.written_since(NEW.customer_id, NEW.professional_id, '-infinity') THEN
      RAISE EXCEPTION 'need_contact' USING ERRCODE = '42501';
    END IF;
    NEW.counts := true;
  ELSE
    NEW.counts := OLD.counts;
  END IF;
  NEW.again := NEW.type = 'verified' AND EXISTS (
    SELECT 1 FROM public.reviews r WHERE r.customer_id = NEW.customer_id AND r.professional_id = NEW.professional_id
      AND r.id <> NEW.id AND r.type = 'verified' AND r.deleted_at IS NULL AND r.created_at < NEW.created_at);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_second ON public.reviews;
CREATE TRIGGER trg_guard_second BEFORE INSERT OR UPDATE ON public.reviews
  FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated')) EXECUTE FUNCTION private.guard_second_review();

-- ── 4. Only the latest counts ─────────────────────────────────
-- Deleted or taken down: the one before it counts again. The change here makes
-- the triggers for the stars and the totals run once more, with the new answer
CREATE OR REPLACE FUNCTION private.latest_counts()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  who uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.customer_id     ELSE NEW.customer_id     END;
  pro uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.professional_id ELSE NEW.professional_id END;
BEGIN
  IF who IS NULL OR pro IS NULL THEN RETURN NULL; END IF; -- the author has left: it stays as it was
  UPDATE public.reviews r SET counts = NOT r.counts
  FROM (SELECT x.id, row_number() OVER (ORDER BY (x.status = 'active') DESC, x.created_at DESC, x.id) = 1 AS latest
        FROM public.reviews x WHERE x.customer_id = who AND x.professional_id = pro AND x.deleted_at IS NULL) n
  WHERE r.id = n.id AND r.counts <> n.latest;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.guard_second_review(), private.latest_counts() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_latest_counts ON public.reviews;
CREATE TRIGGER trg_latest_counts AFTER INSERT OR DELETE OR UPDATE OF status, deleted_at ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION private.latest_counts();

-- As in 140 and 085, plus "counts"
CREATE OR REPLACE FUNCTION public.first_reviews_count(p_professional_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT count(*) < private.whole_setting('first_reviews_until', 10) FROM public.reviews
  WHERE professional_id = p_professional_id AND type IN ('verified', 'phone', 'invitation') AND status = 'active' AND deleted_at IS NULL AND counts;
$$;

CREATE OR REPLACE FUNCTION private.recount_rating(p_professional_id uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  -- Weights: from a booking 2, invited or first 1, a number seen here 1
  UPDATE public.professionals p SET rating = n.rating, review_count = n.reviews
  FROM (SELECT coalesce(round(sum(r.rating * r.weight) / nullif(sum(r.weight), 0), 2), 0) AS rating, count(*) AS reviews
        FROM public.reviews r
        WHERE r.professional_id = p_professional_id AND r.deleted_at IS NULL AND r.status = 'active' AND r.counts
          AND private.review_counts(r.type::text, r.professional_id)) n
  WHERE p.id = p_professional_id AND (p.rating, p.review_count) IS DISTINCT FROM (n.rating, n.reviews);
$$;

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
      AND type IN ('verified', 'invitation') AND counts) n
  WHERE EXISTS (SELECT 1 FROM professionals WHERE id = pro)  -- not while the profile itself is being deleted
  ON CONFLICT (professional_id) DO UPDATE SET
    on_time_yes    = excluded.on_time_yes,    on_time_all    = excluded.on_time_all,
    kept_price_yes = excluded.kept_price_yes, kept_price_all = excluded.kept_price_all,
    left_clean_yes = excluded.left_clean_yes, left_clean_all = excluded.left_clean_all,
    call_again_yes = excluded.call_again_yes, call_again_all = excluded.call_again_all;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_recount_review_facts ON public.reviews;
CREATE TRIGGER trg_recount_review_facts
  AFTER INSERT OR DELETE OR UPDATE OF on_time, kept_price, left_clean, call_again, status, deleted_at, type, counts ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.recount_review_facts();

-- ── 5. Our messages, also for the second job ──────────────────
-- As in 131, but asks about each new job and not only about the first
CREATE OR REPLACE FUNCTION public.run_booking_clock()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b         bookings%ROWTYPE;
  here      timestamp := now() AT TIME ZONE 'Europe/Athens';
  awake     boolean   := extract(hour FROM here) BETWEEN 8 AND 21;  -- reminders never at night
  time_left interval;
  asked_    timestamptz;  -- since when the open question waits
BEGIN
  FOR b IN
    SELECT o.* FROM bookings o JOIN customers c ON c.id = o.customer_id
    WHERE o.deleted_at IS NULL AND c.user_id::text NOT LIKE 'd0000000-%'
      AND o.status IN ('pending', 'confirmed')
    ORDER BY o.created_at
    FOR UPDATE OF o SKIP LOCKED
  LOOP
    -- One bad row must not stop the rest. What it had done is undone too.
    BEGIN
      asked_    := coalesce(b.asked_at, b.created_at);
      time_left := b.response_deadline - asked_;

      -- Another time was proposed and waits for a yes or a no. A booked
      -- appointment stands meanwhile, so its own reminders go on below
      IF b.proposed_by IS NOT NULL AND b.response_deadline > now() THEN
        IF awake AND now() >= asked_ + time_left / 2 AND booking_step(b.id, 'time_' || extract(epoch FROM asked_)::bigint) THEN
          PERFORM notify_booking(b, CASE b.proposed_by WHEN 'customer' THEN 'professional' ELSE 'customer' END, 'time_reminder');
        END IF;
      ELSIF b.proposed_by IS NOT NULL AND b.status = 'confirmed' THEN
        UPDATE bookings SET proposed_by = NULL, proposed_date = NULL, proposed_start = NULL WHERE id = b.id;
        PERFORM notify_booking(b, 'customer', 'time_unanswered');
        PERFORM notify_booking(b, 'professional', 'time_unanswered');
      END IF;

      IF b.status = 'pending' THEN
        IF coalesce(b.response_deadline, b.created_at + interval '24 hours') <= now() THEN
          UPDATE bookings SET status = 'expired' WHERE id = b.id;
        ELSIF b.proposed_by IS NOT NULL THEN
          NULL;  -- the customer's turn, see above
        ELSIF awake AND now() >= asked_ + time_left / 2 THEN
          -- With 24 hours to answer: after 12
          IF booking_step(b.id, 'half_time') THEN
            PERFORM notify_booking(b, 'professional', 'answer_reminder');
            PERFORM notify_booking(b, 'customer', 'no_answer_yet');
          END IF;
        ELSIF awake AND time_left >= interval '6 hours' AND now() >= asked_ + time_left / 8 THEN
          -- With 24 hours to answer: after 3
          IF booking_step(b.id, 'first_reminder') THEN
            PERFORM notify_booking(b, 'professional', 'answer_reminder');
          END IF;
        END IF;

      ELSIF b.status = 'confirmed' AND awake THEN
        IF b.booking_date = here::date + 1 THEN
          -- Not right after the confirmation itself
          IF extract(hour FROM here) >= 10 AND coalesce(b.confirmed_at, b.created_at) < now() - interval '3 hours'
             AND booking_step(b.id, 'day_before') THEN
            PERFORM notify_booking(b, 'customer', 'day_before');
            PERFORM notify_booking(b, 'professional', 'day_before');
          END IF;
        ELSIF now() BETWEEN booking_ask_at(b.booking_date, b.start_time, b.end_time)
                        AND booking_ask_at(b.booking_date, b.start_time, b.end_time) + interval '7 days' THEN
          IF booking_step(b.id, 'did_it_happen') THEN
            -- Not the one who has already written about this job
            IF private.new_job(b.customer_id, b.professional_id, b.booking_date, b.start_time) THEN
              PERFORM invite_review(b, 'customer');
            END IF;
            PERFORM invite_review(b, 'professional');
          END IF;
        END IF;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'booking clock: % left as it was: %', b.id, SQLERRM;
    END;
  END LOOP;

  -- A mistake in the reminders must not stop the bookings
  BEGIN
    PERFORM run_service_reminders();
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'service reminders: %', SQLERRM;
  END;

  -- The emails are sent by the site, which holds the key of the mail
  -- service. Nobody may be on it at this hour, so we knock on its door.
  -- The address only sends what is already waiting here.
  IF EXISTS (SELECT 1 FROM notifications WHERE email_status = 'pending' AND created_at > now() - interval '24 hours')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    EXECUTE $net$SELECT net.http_post(url := 'https://www.trustia.gr/api/notifications/send', body := '{}'::jsonb)$net$;
  END IF;
END;
$$;

-- As in 140. After a review, a number opened again brings one more message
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
      AND NOT EXISTS (SELECT 1 FROM reviews v WHERE v.customer_id = c.id AND v.professional_id = p.id AND v.deleted_at IS NULL
                      AND (v.status = 'removed' OR v.created_at > e.seen OR v.created_at + make_interval(days => review_edit_days()) > now()))
      AND NOT EXISTS (SELECT 1 FROM private.deleted_reviews d WHERE d.customer_id = c.id AND d.professional_id = p.id AND d.wait_until > now())
      -- A booking has its own messages
      AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.customer_id = c.id AND b.professional_id = p.id
                      AND b.deleted_at IS NULL AND b.status IN ('pending', 'confirmed', 'completed'))
      AND NOT EXISTS (SELECT 1 FROM person_events a LEFT JOIN professionals o ON o.id = a.professional_id
                      WHERE a.user_id = e.user_id AND a.type = 'review_asked'
                        AND ((a.professional_id = p.id AND NOT EXISTS ( -- asked again only after they wrote
                               SELECT 1 FROM reviews v WHERE v.customer_id = c.id AND v.professional_id = p.id AND v.created_at > a.created_at))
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
