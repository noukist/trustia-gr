-- =============================================================
-- 157_not_from_this_customer.sql
-- =============================================================
-- A professional's protection from a customer:
--   1. "No more requests from this customer", by one press, and back.
--      It stops new REQUESTS. It never stops a review, and it changes
--      nothing that is already booked: for that there is "cancel".
--   2. A report about a customer, only for danger, threats or a made-up
--      request. "Did not pay" and "we disagree" are not on the list:
--      Trustia is not the middleman.
--   3. Whoever reported something hears once how it ended.
--   4. Beside a request the professional reads one fact: a new account, or
--      how many appointments were done. No rating of customers.
--
-- The customer does not hear who stopped their requests, only that a
-- request can not be sent there. Safe to run again. Needs 028, 131 and 155.
-- =============================================================

CREATE TABLE IF NOT EXISTS private.customer_blocks (
  professional_id uuid NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
  customer_id     uuid NOT NULL REFERENCES public.customers(id)     ON DELETE CASCADE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (professional_id, customer_id)
);
ALTER TABLE private.customer_blocks ENABLE ROW LEVEL SECURITY;  -- no rule: only the functions here
REVOKE ALL ON private.customer_blocks FROM PUBLIC, anon, authenticated;

-- The booking, if it is one of the caller's as a professional
CREATE OR REPLACE FUNCTION private.my_job(p_booking_id uuid)
RETURNS public.bookings
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT b.* FROM public.bookings b JOIN public.professionals p ON p.id = b.professional_id
  WHERE b.id = p_booking_id AND p.user_id = auth.uid() AND p.deleted_at IS NULL AND b.deleted_at IS NULL;
$$;
REVOKE EXECUTE ON FUNCTION private.my_job(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.customer_standing(p_booking_id uuid)
RETURNS TABLE (blocked boolean, reported boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM private.customer_blocks k WHERE k.professional_id = b.professional_id AND k.customer_id = b.customer_id),
         EXISTS (SELECT 1 FROM public.reports r WHERE r.reporter_id = auth.uid() AND r.target_type = 'booking' AND r.target_id = b.id
                 AND r.reason IN ('customer_danger', 'customer_abuse', 'customer_fake') AND r.status::text = 'pending')
  FROM private.my_job(p_booking_id) b WHERE b.id IS NOT NULL;
$$;
REVOKE EXECUTE ON FUNCTION public.customer_standing(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.customer_standing(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.block_customer(p_booking_id uuid, p_on boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  b public.bookings := private.my_job(p_booking_id);
BEGIN
  IF b.id IS NULL OR b.customer_id IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;
  IF p_on THEN
    INSERT INTO private.customer_blocks (professional_id, customer_id) VALUES (b.professional_id, b.customer_id) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM private.customer_blocks WHERE professional_id = b.professional_id AND customer_id = b.customer_id;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.block_customer(uuid, boolean) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.block_customer(uuid, boolean) TO authenticated;

-- For every new request, also "send it to somebody else" (031, 041)
CREATE OR REPLACE FUNCTION private.refuse_blocked_customer()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM private.customer_blocks WHERE professional_id = NEW.professional_id AND customer_id = NEW.customer_id)
     -- or new requests are paused until a person looks (158)
     OR EXISTS (SELECT 1 FROM private.profile_cases WHERE professional_id = NEW.professional_id AND kind = 'many_disagreements' AND closed_at IS NULL AND details ? 'paused') THEN
    RAISE EXCEPTION 'not_for_you';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.refuse_blocked_customer() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_a_refuse_blocked ON public.bookings;
CREATE TRIGGER trg_a_refuse_blocked BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION private.refuse_blocked_customer();

-- ── 2. A report about a customer ──────────────────────────────
-- The report is about the booking, so it goes to whoever handles the
-- reports of that category, and staff sees the name of the customer (086)
CREATE OR REPLACE FUNCTION public.report_customer(p_booking_id uuid, p_reason text, p_details text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  b    public.bookings := private.my_job(p_booking_id);
  said text := btrim(p_details);
BEGIN
  IF b.id IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('customer_danger', 'customer_abuse', 'customer_fake') THEN RAISE EXCEPTION 'reason_needed'; END IF;
  -- Whoever reports brings what they know. We do not go looking
  IF coalesce(said, '') = '' THEN RAISE EXCEPTION 'empty'; END IF;
  IF length(said) > 1000 THEN RAISE EXCEPTION 'too_long'; END IF;
  -- The same limits as guard_report() (086), which does not see functions
  PERFORM pg_advisory_xact_lock(hashtextextended('report' || auth.uid(), 0));
  IF EXISTS (SELECT 1 FROM public.reports r WHERE r.reporter_id = auth.uid() AND r.target_type = 'booking' AND r.target_id = b.id
             AND r.reason IN ('customer_danger', 'customer_abuse', 'customer_fake') AND r.status::text = 'pending') THEN RAISE EXCEPTION 'already_reported'; END IF;
  IF (SELECT count(*) FROM public.reports r WHERE r.reporter_id = auth.uid() AND r.created_at > now() - interval '24 hours') >= 10 THEN
    RAISE EXCEPTION 'too_many';
  END IF;
  INSERT INTO public.reports (reporter_id, target_type, target_id, reason, details) VALUES (auth.uid(), 'booking', b.id, p_reason, said);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.report_customer(uuid, text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.report_customer(uuid, text, text) TO authenticated;

-- ── 3. How a report ended ─────────────────────────────────────
-- One message, without details about the other person. Not for the cases
-- that the database opens by itself (131), nor for reports without an account
CREATE OR REPLACE FUNCTION private.tell_reporter()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.tell(NEW.reporter_id, 'report_answered', '/contact', NULL,
    'Κοιτάξαμε την αναφορά σου',
    CASE WHEN NEW.status::text = 'resolved' THEN 'Κάναμε ό,τι προβλέπουν οι κανόνες μας. Δεν γράφουμε λεπτομέρειες για άλλους ανθρώπους. Ευχαριστούμε που μας το είπες.'
         ELSE 'Δεν βρήκαμε κάτι που να μην επιτρέπουν οι κανόνες μας, οπότε δεν αλλάξαμε τίποτα. Αν έχεις νέο στοιχείο, γράψε μας.' END,
    'We looked at your report',
    CASE WHEN NEW.status::text = 'resolved' THEN 'We did what our rules say. We do not write details about other people. Thank you for telling us.'
         ELSE 'We found nothing that our rules do not allow, so we changed nothing. If you have something new, write to us.' END);
  RETURN NULL;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.tell_reporter() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_tell_reporter ON public.reports;
CREATE TRIGGER trg_tell_reporter AFTER UPDATE OF status ON public.reports
  FOR EACH ROW WHEN (OLD.status::text IN ('pending', 'reviewed') AND NEW.status::text IN ('resolved', 'dismissed')
                     AND NEW.reporter_id IS NOT NULL AND NEW.reason <> 'did_it_happen')
  EXECUTE FUNCTION private.tell_reporter();

-- ── 4. One fact beside a request ──────────────────────────────
-- done: finished appointments with anybody. is_new: opened in the last week.
-- Without a booking only the open ones of the caller are answered
CREATE OR REPLACE FUNCTION public.customer_facts(p_booking_id uuid DEFAULT NULL)
RETURNS TABLE (booking_id uuid, done integer, is_new boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT b.id,
         (SELECT count(*) FROM public.bookings o WHERE o.customer_id = b.customer_id AND o.status = 'completed' AND o.deleted_at IS NULL)::integer,
         c.created_at > now() - interval '7 days'
  FROM public.bookings b
  JOIN public.professionals p ON p.id = b.professional_id AND p.user_id = auth.uid() AND p.deleted_at IS NULL
  JOIN public.customers c     ON c.id = b.customer_id AND c.deleted_at IS NULL
  WHERE b.deleted_at IS NULL AND CASE WHEN p_booking_id IS NULL THEN b.status IN ('pending', 'confirmed') ELSE b.id = p_booking_id END
  LIMIT 500;
$$;
REVOKE EXECUTE ON FUNCTION public.customer_facts(uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.customer_facts(uuid) TO authenticated;
