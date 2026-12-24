-- =============================================================
-- 043_welcome_emails.sql
-- =============================================================
-- One welcome per person: a notification in the bell, which also goes
-- out as an email like every other (025). The look and the text of the
-- email are in supabase/functions/send-notification-emails/template.ts.
--
--   welcome               to a customer, half an hour after the email is
--                         confirmed. Not at once: whoever came to register
--                         as a professional is still doing it, and must
--                         not get two welcomes in a row.
--   welcome_professional  to a professional, when the registration ends
--
-- Made-up professionals get none: they are loaded by us, not registered
-- by the person (auth.uid() below), and their addresses end in .invalid.
-- Accounts confirmed more than a day before this file are left alone.
-- Safe to run again.
-- =============================================================

CREATE OR REPLACE FUNCTION public.welcome_professional()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  en boolean := coalesce((SELECT language FROM customers WHERE user_id = NEW.user_id), 'el') = 'en';
BEGIN
  IF auth.uid() IS DISTINCT FROM NEW.user_id
     OR EXISTS (SELECT 1 FROM notifications WHERE user_id = NEW.user_id AND kind = 'welcome_professional') THEN
    RETURN NULL;
  END IF;
  INSERT INTO notifications (user_id, title, body, link, channel, kind)
  VALUES (
    NEW.user_id,
    CASE WHEN en THEN 'Welcome! Your profile is ready' ELSE 'Καλώς ήρθες! Το προφίλ σου είναι έτοιμο' END,
    CASE WHEN en THEN 'Add photos and areas, so that customers find you.' ELSE 'Βάλε φωτογραφίες και περιοχές, για να σε βρίσκουν οι πελάτες.' END,
    '/dashboard', 'inbox', 'welcome_professional');
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- A missing welcome must never stop a registration
  RAISE WARNING 'welcome not written: %', SQLERRM;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.welcome_professional() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_welcome_professional ON public.professionals;
CREATE TRIGGER trg_welcome_professional AFTER INSERT ON public.professionals
  FOR EACH ROW EXECUTE FUNCTION public.welcome_professional();

CREATE OR REPLACE FUNCTION public.welcome_new_customers()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO notifications (user_id, title, body, link, channel, kind)
  SELECT u.id,
    CASE WHEN c.language = 'en' THEN 'Welcome to Trustia!' ELSE 'Καλώς ήρθες στο Trustia!' END,
    CASE WHEN c.language = 'en' THEN 'Tell us what you need and find the right expert.' ELSE 'Πες μας τι χρειάζεσαι και βρες τον σωστό ειδικό.' END,
    '/services', 'inbox', 'welcome'
  FROM auth.users u JOIN customers c ON c.user_id = u.id
  WHERE u.email_confirmed_at BETWEEN now() - interval '1 day' AND now() - interval '30 minutes'
    AND u.email NOT LIKE '%.invalid'
    AND NOT EXISTS (SELECT 1 FROM professionals p WHERE p.user_id = u.id)
    AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = u.id AND n.kind = 'welcome');
$$;
REVOKE EXECUTE ON FUNCTION public.welcome_new_customers() FROM PUBLIC, anon, authenticated;

-- A minute before the booking clock (031), which then has the emails sent
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('welcome-customers', '4-59/5 * * * *', 'SELECT public.welcome_new_customers()');
  END IF;
END $$;
