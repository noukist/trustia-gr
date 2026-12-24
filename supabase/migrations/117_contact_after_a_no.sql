-- =============================================================
-- 117_contact_after_a_no.sql
-- =============================================================
-- A customer may leave a phone number with a booking request, so that the
-- professional can call. It is for that visit only: after a "no", a
-- cancellation or no answer, the professional has no reason to keep it.
--
--   1. When a booking closes that way, the phone and the email leave the
--      row that the professional can read. They wait in a private table
--      that no browser reaches, because the customer may still send the
--      same request to somebody else. An hourly job deletes them once the
--      time of the booking has come.
--   2. send_to_another() takes them from there. The rest is as in 041.
--   3. set_booking_phone(): the customer adds, changes or removes the
--      number while the booking is open.
--
-- Needs 041. Safe to run again, before or after the merge: the code that
-- is live simply finds no phone in a closed booking. Bookings that closed
-- earlier are left as they are.
-- To go back: SELECT cron.unschedule('forget-closed-contacts'), drop the triggers trg_z_put_contact_away (bookings) and
-- trg_forget_contacts (customers), and run send_to_another() of 041 again.
-- =============================================================

-- ── 1. Out of sight when the booking closes ───────────────────
CREATE TABLE IF NOT EXISTS private.closed_booking_contacts (
  booking_id uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  phone      text,
  email      text,
  -- After this moment send_to_another() refuses, so nobody needs them
  keep_until timestamptz NOT NULL
);
ALTER TABLE private.closed_booking_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.closed_booking_contacts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.put_contact_away()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- A customer who cancelled cannot send the request on: nothing to keep
  IF (NEW.customer_phone IS NOT NULL OR NEW.customer_email IS NOT NULL)
     AND NOT (NEW.status::text = 'cancelled' AND NEW.cancelled_by IS NOT DISTINCT FROM 'customer')
     AND now() < public.booking_starts(NEW.booking_date, NEW.start_time) THEN
    INSERT INTO private.closed_booking_contacts (booking_id, phone, email, keep_until)
    VALUES (NEW.id, NEW.customer_phone, NEW.customer_email, public.booking_starts(NEW.booking_date, NEW.start_time))
    ON CONFLICT (booking_id) DO UPDATE SET phone = EXCLUDED.phone, email = EXCLUDED.email, keep_until = EXCLUDED.keep_until;
  END IF;
  NEW.customer_phone := NULL;
  NEW.customer_email := NULL;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.put_contact_away() FROM PUBLIC, anon, authenticated;

-- "z": after the triggers that may still refuse or change the update
DROP TRIGGER IF EXISTS trg_z_put_contact_away ON public.bookings;
CREATE TRIGGER trg_z_put_contact_away BEFORE UPDATE ON public.bookings
  FOR EACH ROW WHEN (NEW.status::text IN ('declined', 'expired', 'cancelled') AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION private.put_contact_away();

-- Every hour: what nobody needs any more. The same name replaces the job
SELECT cron.schedule('forget-closed-contacts', '40 * * * *', 'DELETE FROM private.closed_booking_contacts WHERE keep_until <= now()');

-- An account that is deleted takes them along
CREATE OR REPLACE FUNCTION private.forget_contacts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM private.closed_booking_contacts
  WHERE booking_id IN (SELECT id FROM public.bookings WHERE customer_id = NEW.id);
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.forget_contacts() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_forget_contacts ON public.customers;
CREATE TRIGGER trg_forget_contacts AFTER UPDATE OF deleted_at ON public.customers
  FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION private.forget_contacts();

-- ── 2. The same request to somebody else ──────────────────────
-- As in 041, plus: the contact details may have been put away
CREATE OR REPLACE FUNCTION public.send_to_another(p_booking_id uuid, p_professional_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  b      bookings%ROWTYPE;
  to_id  uuid;
  mode   text;
  new_id uuid;
  kept   private.closed_booking_contacts%ROWTYPE;
BEGIN
  SELECT o.* INTO b FROM bookings o JOIN customers c ON c.id = o.customer_id AND c.user_id = auth.uid()
  WHERE o.id = p_booking_id AND o.deleted_at IS NULL FOR UPDATE OF o;
  IF b.id IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;
  -- Refused, unanswered, waiting for more than half of the time, or
  -- the professional can only do another time
  IF NOT (b.status IN ('declined', 'expired')
          OR (b.status = 'cancelled' AND b.cancelled_by IS DISTINCT FROM 'customer')
          OR (b.status = 'pending' AND b.proposed_by IS NOT NULL)
          OR (b.status = 'pending' AND now() >= b.created_at + (b.response_deadline - b.created_at) / 2)) THEN
    RAISE EXCEPTION 'changed_meanwhile';
  END IF;
  IF now() >= booking_starts(b.booking_date, b.start_time) THEN RAISE EXCEPTION 'too_late'; END IF;

  -- Only someone we offered: nearby, active, same category, not asked before
  SELECT s.id INTO to_id FROM similar_professionals(b.id) s WHERE s.id = p_professional_id AND s.can_send;
  IF to_id IS NULL THEN RAISE EXCEPTION 'changed_meanwhile'; END IF;
  SELECT booking_mode INTO mode FROM professionals WHERE id = to_id;

  -- Still in the booking while it is open, put away once it has closed
  SELECT * INTO kept FROM private.closed_booking_contacts WHERE booking_id = b.id;

  INSERT INTO bookings (professional_id, customer_id, customer_name, customer_phone, customer_email,
                        booking_date, start_time, end_time, booking_time, booking_mode, status,
                        description, address, area_id, repeat_of)
  VALUES (to_id, b.customer_id, b.customer_name,
          coalesce(b.customer_phone, kept.phone), coalesce(b.customer_email, kept.email),
          b.booking_date, b.start_time, b.end_time, b.start_time, mode, 'pending',
          b.description, b.address, b.area_id, coalesce(b.repeat_of, b.id))
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.send_to_another(uuid, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.send_to_another(uuid, uuid) TO authenticated;

-- ── 3. The number, also after sending ─────────────────────────
CREATE OR REPLACE FUNCTION public.set_booking_phone(p_booking_id uuid, p_phone text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b     bookings%ROWTYPE;
  phone text := nullif(btrim(p_phone), '');
BEGIN
  SELECT o.* INTO b FROM bookings o JOIN customers c ON c.id = o.customer_id AND c.user_id = auth.uid()
  WHERE o.id = p_booking_id AND o.deleted_at IS NULL FOR UPDATE OF o;
  IF b.id IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;
  IF b.status::text NOT IN ('pending', 'confirmed') THEN RAISE EXCEPTION 'changed_meanwhile'; END IF;
  -- The same rule as isPhoneOk() in BookingExtras.tsx
  IF phone IS NOT NULL AND (length(phone) > 20 OR regexp_replace(phone, '[-[:space:]().]', '', 'g') !~ '^[+]?[0-9]{10,15}$') THEN
    RAISE EXCEPTION 'bad_phone';
  END IF;
  UPDATE bookings SET customer_phone = phone WHERE id = b.id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_booking_phone(uuid, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.set_booking_phone(uuid, text) TO authenticated;
