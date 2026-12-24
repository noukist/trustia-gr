-- =============================================================
-- 075_booking_photos.sql: a photo of the problem in a booking
-- =============================================================
-- The customer may add up to 3 photos to a request, so that the
-- professional knows what they are coming to.
--
-- WHERE   the private bucket `booking-photos`, as <booking id>/<1-3>.jpg.
--         The number in the name is the limit: a fourth name does not
--         exist, and two uploads at once cannot take the same one. There
--         is no table: the file itself is the record.
-- WHO     adds:    the customer of the booking, until it starts
--         deletes: the customer, at any time
--         sees:    the customer; the professional, but no longer after a
--                  "no", a cancellation or no answer; a Global admin
-- UNTIL   30 days after the appointment. After a "no", a cancellation or no
--         answer only 3 days, enough to send the request to someone else.
--         From then on the professional cannot open them, and the function
--         `delete-old-photos` removes the files once a day. At once when the
--         customer deletes their account.
-- LIMIT   whoever may open a photo can also save it, or make a link that
--         works until the file is deleted. No rule here can stop that, so
--         the site says it, and the time after a "no" is short.
-- =============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('booking-photos', 'booking-photos', false, 3145728 /* 3 MB; the site sends well under 1 */, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ── 1. The rules ──────────────────────────────────────────────
-- The booking that a file belongs to, or NULL when the name is not one of ours
CREATE OR REPLACE FUNCTION private.photo_booking(p_name text)
RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[1-3]\.jpg$'
              THEN left(p_name, 36)::uuid END;
$$;

-- Until when the photos of a booking are kept
CREATE OR REPLACE FUNCTION private.photos_kept_until(b public.bookings)
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN b.deleted_at IS NOT NULL THEN '-infinity'::timestamptz
    -- The customer deleted their account: the booking stays without a name, their home must not
    WHEN EXISTS (SELECT 1 FROM public.customers c WHERE c.id = b.customer_id AND c.deleted_at IS NOT NULL) THEN '-infinity'::timestamptz
    -- Closed before its day: count from the closing, which may be months earlier
    WHEN b.status IN ('declined', 'expired', 'cancelled')
      THEN least(b.updated_at, public.booking_starts(b.booking_date, b.start_time)) + interval '3 days'
    ELSE public.booking_starts(b.booking_date, b.start_time) + interval '30 days' END;
$$;

-- p_what: 'add', 'see' or 'delete'
CREATE OR REPLACE FUNCTION private.may_use_booking_photo(p_name text, p_what text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.bookings b
    WHERE b.id = private.photo_booking(p_name)
      AND CASE
        WHEN EXISTS (SELECT 1 FROM public.customers c WHERE c.id = b.customer_id AND c.user_id = auth.uid())
          THEN p_what IN ('see', 'delete')
               OR (p_what = 'add' AND b.deleted_at IS NULL AND b.status IN ('pending', 'confirmed')
                   AND now() < public.booking_starts(b.booking_date, b.start_time))
        WHEN EXISTS (SELECT 1 FROM public.professionals p WHERE p.id = b.professional_id AND p.user_id = auth.uid()
                     AND p.status = 'active')  -- not somebody we have banned
          THEN p_what = 'see' AND b.status IN ('pending', 'confirmed', 'completed', 'no_show')
               AND now() < private.photos_kept_until(b)
        ELSE false END);
$$;
REVOKE EXECUTE ON FUNCTION private.photo_booking(text), private.photos_kept_until(public.bookings),
  private.may_use_booking_photo(text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION private.may_use_booking_photo(text, text) TO authenticated;

-- No UPDATE rule: a photo is never replaced or moved, only added or deleted
DROP POLICY IF EXISTS booking_photos_see    ON storage.objects;
DROP POLICY IF EXISTS booking_photos_add    ON storage.objects;
DROP POLICY IF EXISTS booking_photos_delete ON storage.objects;
CREATE POLICY booking_photos_see ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'booking-photos' AND (private.may_use_booking_photo(name, 'see') OR (SELECT public.is_admin())));
CREATE POLICY booking_photos_add ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'booking-photos' AND private.may_use_booking_photo(name, 'add'));
CREATE POLICY booking_photos_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'booking-photos' AND private.may_use_booking_photo(name, 'delete'));

-- ── 2. Deleting the old ones ──────────────────────────────────
-- A file cannot be deleted with SQL (only its record, and the file would
-- stay behind). So the database says which ones are due, and the Edge
-- Function `delete-old-photos` deletes exactly those.
CREATE OR REPLACE FUNCTION public.booking_photos_due()
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT o.name FROM storage.objects o
  LEFT JOIN public.bookings b ON b.id = private.photo_booking(o.name)
  WHERE o.bucket_id = 'booking-photos'
    AND (b.id IS NULL OR private.photos_kept_until(b) <= now())  -- no booking: nobody could open it
  ORDER BY o.created_at
  LIMIT 500;
$$;
REVOKE EXECUTE ON FUNCTION public.booking_photos_due() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.booking_photos_due() TO service_role;

-- Once a day: calls the function, only when there is something to delete
CREATE OR REPLACE FUNCTION public.run_photo_cleanup()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM booking_photos_due()) AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    EXECUTE $net$SELECT net.http_post(url := 'https://myiiwppwmrlfqsjwzrxj.supabase.co/functions/v1/delete-old-photos', body := '{}'::jsonb)$net$;
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.run_photo_cleanup() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('photo-cleanup', '20 2 * * *', 'SELECT public.run_photo_cleanup()');
