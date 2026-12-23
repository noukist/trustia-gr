-- =============================================================
-- 030_people_history_and_consent.sql
-- =============================================================
-- The foundation of the CRM. Three things:
--
-- 1. person_events: what each person did and when (an "event log").
--    Rows are only ever added, by the database itself, so no screen of
--    the site can forget to write one. Only the admin reads it.
-- 2. consents: every yes and every no to "news and offers", with the
--    date, where it was given and the exact text the person saw.
--    The latest row is what counts. A changed mind is a new row, so
--    we can always show what someone had agreed to on a given day.
-- 3. customers.marketing_consent stays as a copy of the latest answer.
--    Nobody can change it by hand any more; set_consent() does.
--
-- Not touched: email_unsubscribes. A row there still means "no emails
-- about my bookings", so the function that sends them needs no change.
--
-- The texts of consent_texts are also in lib/consent.ts, word for word
-- (checked by tests/e2e/09-consent-texts.spec.ts). To change a text, add a
-- new row with a new id here and there. Never edit a text already shown.
--
-- Run this BEFORE the code that uses it goes live. Safe to run again.
-- =============================================================


-- ── 1. What each person did ──────────────────────────────────

CREATE TABLE IF NOT EXISTS public.person_events (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Whose history this is. For a booking: the customer.
  user_id         uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type            text NOT NULL,
  -- The other side, where there is one
  professional_id uuid REFERENCES public.professionals(id) ON DELETE SET NULL,
  booking_id      uuid REFERENCES public.bookings(id)      ON DELETE SET NULL,
  -- Small extras: {"by": "professional"}, {"rating": 5}, {"backfilled": true}
  details         jsonb NOT NULL DEFAULT '{}',
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS person_events_user ON public.person_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS person_events_professional ON public.person_events (professional_id, created_at DESC);
CREATE INDEX IF NOT EXISTS person_events_booking ON public.person_events (booking_id);

ALTER TABLE public.person_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.person_events FROM anon, authenticated;
GRANT SELECT ON public.person_events TO authenticated;
DROP POLICY IF EXISTS person_events_admin_read ON public.person_events;
CREATE POLICY person_events_admin_read ON public.person_events
  FOR SELECT TO authenticated USING ((SELECT public.is_admin()));

-- Adds one line to the history. A problem here must never stop a booking or
-- a sign-up, so it only leaves a warning in the database log.
CREATE OR REPLACE FUNCTION public.log_person_event(
  p_user_id uuid, p_type text, p_professional_id uuid DEFAULT NULL,
  p_booking_id uuid DEFAULT NULL, p_details jsonb DEFAULT '{}')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL THEN RETURN; END IF;
  INSERT INTO person_events (user_id, type, professional_id, booking_id, details)
  VALUES (p_user_id, p_type, p_professional_id, p_booking_id, p_details);
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'person_events: % not written: %', p_type, SQLERRM;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.log_person_event(uuid, text, uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- One trigger function for the tables that make history
CREATE OR REPLACE FUNCTION public.log_table_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  customer_user uuid;
  pro_user      uuid;
BEGIN
  IF TG_TABLE_NAME = 'professionals' THEN
    PERFORM log_person_event(NEW.user_id, 'professional_registered', NEW.id);

  ELSIF TG_TABLE_NAME = 'reviews' THEN
    SELECT user_id INTO customer_user FROM customers WHERE id = NEW.customer_id;
    PERFORM log_person_event(customer_user, 'review_written', NEW.professional_id, NEW.booking_id,
                             jsonb_build_object('rating', NEW.rating, 'review_id', NEW.id));

  ELSIF TG_TABLE_NAME = 'email_unsubscribes' THEN
    -- A row = off. No line when the whole account is being deleted.
    IF TG_OP = 'INSERT' THEN
      PERFORM log_person_event(NEW.user_id, 'booking_emails_off');
    ELSIF EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.user_id) THEN
      PERFORM log_person_event(OLD.user_id, 'booking_emails_on');
    END IF;

  ELSIF TG_TABLE_NAME = 'bookings' THEN
    SELECT user_id INTO customer_user FROM customers     WHERE id = NEW.customer_id;
    SELECT user_id INTO pro_user      FROM professionals WHERE id = NEW.professional_id;
    -- booking_requested, booking_confirmed, booking_declined, booking_cancelled, …
    PERFORM log_person_event(
      customer_user,
      'booking_' || CASE WHEN TG_OP = 'INSERT' THEN 'requested' ELSE NEW.status::text END,
      NEW.professional_id, NEW.id,
      jsonb_build_object('by', CASE
        WHEN auth.uid() IS NULL         THEN 'system'
        WHEN auth.uid() = customer_user THEN 'customer'
        WHEN auth.uid() = pro_user      THEN 'professional'
        ELSE 'admin' END));
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.log_table_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_log_event ON public.professionals;
CREATE TRIGGER trg_log_event AFTER INSERT ON public.professionals
  FOR EACH ROW EXECUTE FUNCTION public.log_table_event();

DROP TRIGGER IF EXISTS trg_log_event ON public.reviews;
CREATE TRIGGER trg_log_event AFTER INSERT ON public.reviews
  FOR EACH ROW EXECUTE FUNCTION public.log_table_event();

DROP TRIGGER IF EXISTS trg_log_event ON public.email_unsubscribes;
CREATE TRIGGER trg_log_event AFTER INSERT OR DELETE ON public.email_unsubscribes
  FOR EACH ROW EXECUTE FUNCTION public.log_table_event();

DROP TRIGGER IF EXISTS trg_log_event_new ON public.bookings;
CREATE TRIGGER trg_log_event_new AFTER INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.log_table_event();

DROP TRIGGER IF EXISTS trg_log_event_status ON public.bookings;
CREATE TRIGGER trg_log_event_status AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.log_table_event();

-- "Show the phone" (007): the counter as before, plus one line in the history
-- per person, professional and day. Later this is how we can ask "how did it
-- go?" after a phone call, which leaves no booking behind.
CREATE OR REPLACE FUNCTION public.increment_phone_reveal(prof_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE professionals SET phone_reveals = phone_reveals + 1
  WHERE id = prof_id AND deleted_at IS NULL;

  IF FOUND
     AND NOT EXISTS (SELECT 1 FROM professionals WHERE id = prof_id AND user_id = auth.uid())
     AND NOT EXISTS (
       SELECT 1 FROM person_events
       WHERE user_id = auth.uid() AND professional_id = prof_id AND type = 'phone_revealed'
         AND created_at >= date_trunc('day', now(), 'Europe/Athens')
     ) THEN
    PERFORM log_person_event(auth.uid(), 'phone_revealed', prof_id);
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.increment_phone_reveal(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.increment_phone_reveal(uuid) TO authenticated;


-- ── 2. Consent that can be shown later ───────────────────────

CREATE TABLE IF NOT EXISTS public.consent_texts (
  id         text PRIMARY KEY,
  kind       text NOT NULL,          -- 'offers'; later e.g. 'reminders'
  text_el    text NOT NULL,
  text_en    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.consent_texts (id, kind, text_el, text_en) VALUES
  ('offers-1', 'offers',
   'Θέλω να λαμβάνω με email νέα και προσφορές από το Trustia.gr. Μπορώ να το αλλάξω όποτε θέλω.',
   'I want to receive news and offers from Trustia.gr by email. I can change this at any time.')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.consents (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid    NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  text_id    text    NOT NULL REFERENCES public.consent_texts(id),
  granted    boolean NOT NULL,
  source     text    NOT NULL CHECK (source IN ('register', 'register_professional', 'prompt', 'settings')),
  locale     text    NOT NULL CHECK (locale IN ('el', 'en')),  -- which of the two texts was shown
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS consents_user ON public.consents (user_id, id DESC);

ALTER TABLE public.consent_texts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consents      ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.consent_texts, public.consents FROM anon, authenticated;
GRANT SELECT ON public.consent_texts, public.consents TO authenticated;
DROP POLICY IF EXISTS consent_texts_read ON public.consent_texts;
CREATE POLICY consent_texts_read ON public.consent_texts
  FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS consents_read ON public.consents;
CREATE POLICY consents_read ON public.consents
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()) OR (SELECT public.is_admin()));

-- The one place where an answer is written
CREATE OR REPLACE FUNCTION public.record_consent(
  p_user_id uuid, p_text_id text, p_granted boolean, p_source text, p_locale text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  asked consent_texts%ROWTYPE;
  last  consents%ROWTYPE;
BEGIN
  SELECT * INTO asked FROM consent_texts WHERE id = p_text_id;
  IF asked.id IS NULL OR p_granted IS NULL THEN
    RAISE EXCEPTION 'unknown_consent';
  END IF;

  -- One answer at a time per person, so a double click leaves one row
  PERFORM pg_advisory_xact_lock(hashtextextended('consent' || p_user_id::text, 0));
  SELECT c.* INTO last FROM consents c JOIN consent_texts t ON t.id = c.text_id
  WHERE c.user_id = p_user_id AND t.kind = asked.kind ORDER BY c.id DESC LIMIT 1;
  IF last.id IS NOT NULL AND last.granted = p_granted AND last.text_id = p_text_id THEN
    RETURN;
  END IF;

  INSERT INTO consents (user_id, text_id, granted, source, locale)
  VALUES (p_user_id, p_text_id, p_granted, p_source, p_locale);

  IF asked.kind = 'offers' THEN
    UPDATE customers SET marketing_consent = p_granted WHERE user_id = p_user_id;
  END IF;
  PERFORM log_person_event(p_user_id, asked.kind || CASE WHEN p_granted THEN '_yes' ELSE '_no' END,
                           p_details => jsonb_build_object('source', p_source));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.record_consent(uuid, text, boolean, text, text) FROM PUBLIC, anon, authenticated;

-- What the site calls: always for the signed-in person, never for another
CREATE OR REPLACE FUNCTION public.set_consent(
  p_text_id text, p_granted boolean, p_source text, p_locale text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_signed_in' USING ERRCODE = '42501';
  END IF;
  PERFORM record_consent(auth.uid(), p_text_id, p_granted, p_source, p_locale);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_consent(text, boolean, text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.set_consent(text, boolean, text, text) TO authenticated;

-- The copy on customers changes only through the function above. This holds
-- for admins too: nobody can say yes in someone else's name.
CREATE OR REPLACE FUNCTION public.guard_customer_consent()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND coalesce(NEW.marketing_consent, false)
         IS DISTINCT FROM (CASE WHEN TG_OP = 'UPDATE' THEN coalesce(OLD.marketing_consent, false) ELSE false END) THEN
    RAISE EXCEPTION 'marketing_consent changes only through set_consent()' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_consent ON public.customers;
CREATE TRIGGER trg_guard_consent BEFORE INSERT OR UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.guard_customer_consent();


-- ── 3. New accounts ──────────────────────────────────────────
-- As in 026, plus the first line of the history and the answer to the box.
-- The email form always sends an answer, yes or no. Google and Facebook send
-- none: those people have no row in consents, and the site asks them once.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    INSERT INTO public.customers (user_id, display_name, email, avatar_url)
    VALUES (
      NEW.id,
      COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''),
      NEW.email,
      COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', '')
    )
    ON CONFLICT (user_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    -- Never block the new account because of the customer row
    RAISE WARNING 'handle_new_user: customer row not written: %', SQLERRM;
  END;

  PERFORM log_person_event(NEW.id, 'account_created', p_details =>
    jsonb_build_object('with', COALESCE(NEW.raw_app_meta_data->>'provider', 'email')));

  -- Without the id of the text we cannot say what was agreed to, so it does
  -- not count as an answer
  IF NEW.raw_user_meta_data ? 'consent_text' THEN
    BEGIN
      PERFORM record_consent(NEW.id, NEW.raw_user_meta_data->>'consent_text',
        COALESCE(NEW.raw_user_meta_data->>'marketing_consent', '') = 'true', 'register',
        CASE WHEN NEW.raw_user_meta_data->>'locale' = 'en' THEN 'en' ELSE 'el' END);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'handle_new_user: consent not written: %', SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;


-- ── 4. What had already happened ─────────────────────────────
-- Only things whose real date is stored. Declined bookings have none, so
-- they are left out rather than given a guessed one. Runs once.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM person_events WHERE details ? 'backfilled') THEN RETURN; END IF;

  INSERT INTO person_events (user_id, type, professional_id, booking_id, details, created_at)
  SELECT e.user_id, e.type, e.professional_id, e.booking_id,
         e.details || '{"backfilled": true}', e.happened_at
  FROM (
    SELECT u.id AS user_id, 'account_created' AS type, NULL::uuid AS professional_id, NULL::uuid AS booking_id,
           jsonb_build_object('with', COALESCE(u.raw_app_meta_data->>'provider', 'email')) AS details,
           u.created_at AS happened_at
    FROM auth.users u
    UNION ALL
    SELECT p.user_id, 'professional_registered', p.id, NULL, '{}', p.created_at
    FROM professionals p
    UNION ALL
    SELECT c.user_id, 'review_written', r.professional_id, r.booking_id,
           jsonb_build_object('rating', r.rating, 'review_id', r.id), r.created_at
    FROM reviews r JOIN customers c ON c.id = r.customer_id
    UNION ALL
    SELECT c.user_id, 'booking_' || s.what, b.professional_id, b.id, '{}', s.happened_at
    FROM bookings b JOIN customers c ON c.id = b.customer_id
    CROSS JOIN LATERAL (VALUES
      ('requested', b.created_at), ('confirmed', b.confirmed_at),
      ('cancelled', b.cancelled_at), ('completed', b.completed_at)) AS s(what, happened_at)
  ) e
  WHERE e.user_id IS NOT NULL AND e.happened_at IS NOT NULL
  ORDER BY e.happened_at;
END;
$$;

-- An earlier yes without its text and date proves nothing (its box also named
-- "partner businesses"). Those people are asked again, once.
UPDATE public.customers c SET marketing_consent = false
WHERE c.marketing_consent
  AND NOT EXISTS (SELECT 1 FROM public.consents x WHERE x.user_id = c.user_id);


-- ── 5. Who saw whose phone is kept for 12 months ─────────────
-- Every night at 03:20 UTC. pg_cron exists on Supabase, not on a plain local
-- PostgreSQL, so there this step is skipped.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('forget-old-phone-reveals', '20 3 * * *',
      $job$DELETE FROM public.person_events WHERE type = 'phone_revealed' AND created_at < now() - interval '12 months'$job$);
  ELSE
    RAISE NOTICE 'pg_cron is missing: old phone reveals are not deleted here';
  END IF;
END;
$$;
