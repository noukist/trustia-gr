-- =============================================================
-- 027_notification_kind.sql
-- =============================================================
-- Each notification now says what happened (kind) and to which booking
-- it belongs (booking_id). The emails use them to choose the picture
-- and to write the text in the language of the reader; see
-- supabase/functions/send-notification-emails/template.ts.
--
-- Only adds: two empty columns, and the two functions that write
-- notifications fill them in. Titles and texts stay as they were, and
-- older notifications keep both columns empty. Safe to run again.
-- =============================================================

-- No list of allowed kinds here: an unknown kind only gets the plain
-- look, while a refused row would stop the booking itself.
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS kind       text,
  ADD COLUMN IF NOT EXISTS booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL;

-- Kinds: requested, confirmed, declined, completed, cancelled_by_customer

-- ── New booking: tell the professional (was in 010) ───────────
CREATE OR REPLACE FUNCTION public.notify_professional_on_booking()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pro_user_id      UUID;
  customer_display TEXT;
BEGIN
  -- ── 1. Resolve the professional's auth.users id ─────────────
  SELECT user_id
    INTO pro_user_id
    FROM professionals
   WHERE id = NEW.professional_id;

  -- If professional not found (should never happen due to FK), skip
  IF pro_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- ── 2. Best display name for the customer ───────────────────
  -- Priority: booking override name > customers.display_name > fallback
  SELECT COALESCE(
    NULLIF(TRIM(NEW.customer_name), ''),
    c.display_name,
    'Κάποιος πελάτης'
  )
    INTO customer_display
    FROM customers c
   WHERE c.id = NEW.customer_id;

  -- ── 3. Insert the in-app notification ───────────────────────
  INSERT INTO notifications (user_id, title, body, link, channel, kind, booking_id)
  VALUES (
    pro_user_id,
    '📅 Νέα αίτηση κράτησης',
    customer_display
      || ' ζητά ραντεβού για '
      || to_char(NEW.booking_date, 'DD/MM/YYYY'),
    '/dashboard?tab=bookings',
    'inbox',
    'requested',
    NEW.id
  );

  RETURN NEW;
END;
$$;

-- ── Answer or cancellation (was in 024) ───────────────────────
CREATE OR REPLACE FUNCTION public.notify_on_booking_answer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  customer customers%ROWTYPE;
  pro      professionals%ROWTYPE;
  pro_name text;
  en       boolean;
  moment   text;
  receiver uuid;
  n_title  text;
  n_body   text;
  n_link   text := '/my-bookings';
  n_kind   text;
BEGIN
  SELECT * INTO customer FROM customers     WHERE id = NEW.customer_id;
  SELECT * INTO pro      FROM professionals WHERE id = NEW.professional_id;
  pro_name := trim(concat_ws(' ', pro.first_name, pro.last_name));
  en       := coalesce(customer.language, 'el') = 'en';
  receiver := customer.user_id;
  moment   := to_char(NEW.booking_date, 'DD/MM/YYYY')
              || CASE WHEN NEW.start_time IS NULL THEN ''
                      WHEN en THEN ' at ' ELSE ' στις ' END
              || coalesce(to_char(NEW.start_time, 'HH24:MI'), '');

  IF NEW.status = 'confirmed' THEN
    n_kind  := 'confirmed';
    n_title := CASE WHEN en THEN 'Your booking is confirmed' ELSE 'Το ραντεβού σου επιβεβαιώθηκε' END;
    n_body  := pro_name || ', ' || moment;
  ELSIF NEW.status = 'declined'
     OR (NEW.status = 'cancelled' AND NEW.cancelled_by IS DISTINCT FROM 'customer') THEN
    n_kind  := 'declined';
    n_title := pro_name || CASE WHEN en THEN ' is not available' ELSE ': δεν υπάρχει διαθεσιμότητα' END;
    n_body  := moment || CASE WHEN en THEN '. See who else can help you nearby.'
                                      ELSE '. Δες ποιος άλλος μπορεί στην περιοχή σου.' END;
  ELSIF NEW.status = 'completed' THEN
    n_kind  := 'completed';
    n_title := CASE WHEN en THEN 'How did it go?' ELSE 'Πώς πήγε η συνεργασία;' END;
    n_body  := CASE WHEN en THEN 'Write a review for ' ELSE 'Γράψε μια κριτική: ' END || pro_name;
  ELSIF NEW.status = 'cancelled' THEN
    -- Cancelled by the customer: tell the professional
    n_kind   := 'cancelled_by_customer';
    receiver := pro.user_id;
    n_link   := '/dashboard?tab=bookings';
    n_title  := 'Ο πελάτης ακύρωσε το ραντεβού';
    n_body   := concat_ws(', ', nullif(trim(coalesce(NEW.customer_name, customer.display_name)), ''),
                  to_char(NEW.booking_date, 'DD/MM/YYYY')
                  || coalesce(' στις ' || to_char(NEW.start_time, 'HH24:MI'), ''));
  ELSE
    RETURN NULL;
  END IF;

  IF receiver IS NOT NULL THEN
    INSERT INTO notifications (user_id, title, body, link, channel, kind, booking_id)
    VALUES (receiver, n_title, n_body, n_link, 'inbox', n_kind, NEW.id);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.notify_on_booking_answer() FROM PUBLIC, anon, authenticated;
