-- =============================================================
-- 050_everyday_limits.sql
-- =============================================================
-- Sensible limits on what one account can write, so that one person
-- cannot make the site useless for the others.
--
--   1. names        no web addresses inside names: they are used in emails
--   2. bookings     how many open requests, and how many in a day
--   3. reviews      writing and deleting the same review again and again
--   4. reports      one open report for each profile
--   5. "notify me"  only for categories that exist, with a limit
--   6. pictures     only files uploaded here, and not without end
--   7. files        everybody lists only their own folder
--   8. profiles     what belongs to a closed profile closes with it
--   9. columns      internal columns are not readable from outside
--  10. staff        price group of a new category, link of an announcement
--
-- Safe to run twice. Works before or after 030 and 040 to 046: it adds
-- its own functions and triggers and replaces none of theirs.
-- The limits hold for people who write from the site (roles anon and
-- authenticated). Functions of the database and the server are not limited.
-- Checked by tests/copy/10-limits.spec.ts
-- =============================================================

-- ── 1. Names ─────────────────────────────────────────────────
-- A name goes into the subject of our emails. "shop.example/pay" as a name
-- would become a link there, with our address as the sender. Names are
-- tidied, not refused: "Γ.Παπαδόπουλος" becomes "Γ. Παπαδόπουλος".
CREATE OR REPLACE FUNCTION private.plain_name(p_name text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT left(btrim(regexp_replace(regexp_replace(regexp_replace(
    p_name, '[[:cntrl:]/\\@:]+', ' ', 'g'),  -- what a web or email address needs
    '\.(?=\S)', '. ', 'g'),                  -- a space after every dot
    '\s+', ' ', 'g')), 100);
$$;
REVOKE EXECUTE ON FUNCTION private.plain_name(text) FROM PUBLIC, anon, authenticated;

-- Also for names that arrive with a new account, so for every writer
CREATE OR REPLACE FUNCTION private.tidy_name()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_TABLE_NAME = 'professionals' THEN
    NEW.first_name := private.plain_name(NEW.first_name);
    NEW.last_name  := private.plain_name(NEW.last_name);
  ELSIF TG_TABLE_NAME = 'customers' THEN
    -- An email or web address is no name: none is better than its pieces,
    -- which would then stand under a review. The pages say "Ανώνυμος"
    NEW.display_name := CASE WHEN NEW.display_name ~* '@|^\s*(https?:|www\.)' THEN NULL
                             ELSE private.plain_name(NEW.display_name) END;
  ELSE
    NEW.customer_name := private.plain_name(NEW.customer_name);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.tidy_name() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_a_tidy_name ON public.professionals; -- "a": before the slug is made
CREATE TRIGGER trg_a_tidy_name BEFORE INSERT OR UPDATE OF first_name, last_name ON public.professionals
  FOR EACH ROW EXECUTE FUNCTION private.tidy_name();
DROP TRIGGER IF EXISTS trg_a_tidy_name ON public.customers;
CREATE TRIGGER trg_a_tidy_name BEFORE INSERT OR UPDATE OF display_name ON public.customers
  FOR EACH ROW EXECUTE FUNCTION private.tidy_name();
DROP TRIGGER IF EXISTS trg_a_tidy_name ON public.bookings;
CREATE TRIGGER trg_a_tidy_name BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION private.tidy_name();

-- ── 2. Bookings ──────────────────────────────────────────────
-- Three unanswered requests to the same professional, five a day to the
-- same one, thirty a day in all. Runs after check_new_booking ("l" > "c").
CREATE OR REPLACE FUNCTION private.limit_bookings()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- One at a time for each customer, so that many at once are counted too
  PERFORM pg_advisory_xact_lock(hashtextextended('limit_bookings:' || NEW.customer_id, 0));
  IF (SELECT count(*) FROM public.bookings
      WHERE customer_id = NEW.customer_id AND professional_id = NEW.professional_id
        AND status = 'pending' AND deleted_at IS NULL) >= 3 THEN
    RAISE EXCEPTION 'too_many_open';
  END IF;
  IF (SELECT count(*) FROM public.bookings
      WHERE customer_id = NEW.customer_id AND professional_id = NEW.professional_id
        AND created_at > now() - interval '1 day') >= 5
  OR (SELECT count(*) FROM public.bookings
      WHERE customer_id = NEW.customer_id AND created_at > now() - interval '1 day') >= 30 THEN
    RAISE EXCEPTION 'too_many_today';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.limit_bookings() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_limit_bookings ON public.bookings;
CREATE TRIGGER trg_limit_bookings BEFORE INSERT ON public.bookings
  FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated'))
  EXECUTE FUNCTION private.limit_bookings();

-- ── 3. Reviews ───────────────────────────────────────────────
-- Every new review tells the professional by email. Deleting one's own
-- review stays free; after three in a day a new one has to wait.
CREATE TABLE IF NOT EXISTS private.deleted_reviews (
  customer_id     uuid        NOT NULL,
  professional_id uuid        NOT NULL,
  deleted_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS deleted_reviews_idx ON private.deleted_reviews (customer_id, professional_id);
ALTER TABLE private.deleted_reviews ENABLE ROW LEVEL SECURITY;  -- no policy: only the functions below
REVOKE ALL ON private.deleted_reviews FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.limit_reviews()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM private.deleted_reviews WHERE deleted_at < now() - interval '1 day';  -- nothing older is kept
    INSERT INTO private.deleted_reviews (customer_id, professional_id) VALUES (OLD.customer_id, OLD.professional_id);
    RETURN NULL;
  END IF;
  IF (SELECT count(*) FROM private.deleted_reviews
      WHERE customer_id = NEW.customer_id AND professional_id = NEW.professional_id
        AND deleted_at > now() - interval '1 day') >= 3 THEN
    RAISE EXCEPTION 'too_many_today';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.limit_reviews() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_limit_reviews ON public.reviews;
CREATE TRIGGER trg_limit_reviews BEFORE INSERT ON public.reviews
  FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated')) EXECUTE FUNCTION private.limit_reviews();
DROP TRIGGER IF EXISTS trg_note_deleted_review ON public.reviews;
CREATE TRIGGER trg_note_deleted_review AFTER DELETE ON public.reviews
  FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated')
                     AND OLD.customer_id IS NOT NULL AND OLD.professional_id IS NOT NULL)
  EXECUTE FUNCTION private.limit_reviews();

-- ── 4. Reports ───────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.limit_reports()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.created_at := now();  -- not from the browser: an old date would escape the count
  PERFORM pg_advisory_xact_lock(hashtextextended('limit_reports:' || NEW.reporter_id, 0));
  IF EXISTS (SELECT 1 FROM public.reports WHERE reporter_id = NEW.reporter_id
             AND target_type = NEW.target_type AND target_id = NEW.target_id AND status::text = 'pending') THEN
    RAISE EXCEPTION 'already_reported';
  END IF;
  IF (SELECT count(*) FROM public.reports WHERE reporter_id = NEW.reporter_id
      AND created_at > now() - interval '1 day') >= 10 THEN
    RAISE EXCEPTION 'too_many_today';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.limit_reports() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_limit_reports ON public.reports;
-- 086_report_a_review.sql has a guard of its own with the same limits, and
-- drops this one. If 086 ran first, this one is not needed at all
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.reports'::regclass AND tgname = 'trg_guard_report') THEN
    CREATE TRIGGER trg_limit_reports BEFORE INSERT ON public.reports
      FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated')) EXECUTE FUNCTION private.limit_reports();
  END IF;
END $$;

-- ── 5. "Notify me when there is somebody" ────────────────────
CREATE OR REPLACE FUNCTION private.limit_notification_requests()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.categories WHERE id = NEW.category_id AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'unknown_category';
  END IF;
  NEW.created_at := now(); NEW.notified_at := NULL;
  PERFORM pg_advisory_xact_lock(hashtext('limit_notification_requests'));
  -- The second number is for everybody together: this form needs no account
  IF (SELECT count(*) FROM public.notification_requests
      WHERE lower(email) = lower(NEW.email) AND created_at > now() - interval '1 day') >= 10
  OR (SELECT count(*) FROM public.notification_requests
      WHERE created_at > now() - interval '1 hour') >= 200 THEN
    RAISE EXCEPTION 'too_many_today';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.limit_notification_requests() FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS notification_requests_recent ON public.notification_requests (created_at DESC);
DROP TRIGGER IF EXISTS trg_limit_notification_requests ON public.notification_requests;
CREATE TRIGGER trg_limit_notification_requests BEFORE INSERT ON public.notification_requests
  FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated')) EXECUTE FUNCTION private.limit_notification_requests();

-- ── 6. Pictures ──────────────────────────────────────────────
-- A picture that lives on another server tells that server who looks at the
-- page, and can be swapped after we have seen it. So: only our own storage,
-- only the folder of the person who writes.
-- If the storage ever gets an address of its own, add it here.
CREATE OR REPLACE FUNCTION private.is_own_picture(p_url text, p_user uuid)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$
  SELECT coalesce(p_url, '') = '' OR (p_user IS NOT NULL AND p_url ~ (
    '^(https://myiiwppwmrlfqsjwzrxj\.supabase\.co|http://(127\.0\.0\.1|localhost):[0-9]+)'  -- live, or a copy on this computer
    || '/storage/v1/object/public/(avatars|portfolio|reviews|business)/' || p_user
    || '/[A-Za-z0-9_-]+\.[a-z]+(\?t=[0-9]+)?$'));
$$;
REVOKE EXECUTE ON FUNCTION private.is_own_picture(text, uuid) FROM PUBLIC, anon, authenticated;

-- The columns to look at are given to the trigger. An old value may stay.
CREATE OR REPLACE FUNCTION private.check_pictures()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  col text;
  url text;
BEGIN
  IF public.is_admin() THEN RETURN NEW; END IF;
  FOREACH col IN ARRAY TG_ARGV LOOP
    url := to_jsonb(NEW) ->> col;
    IF NOT private.is_own_picture(url, auth.uid())
       AND (TG_OP = 'INSERT' OR url IS DISTINCT FROM to_jsonb(OLD) ->> col) THEN
      RAISE EXCEPTION 'foreign_picture';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.check_pictures() FROM PUBLIC, anon, authenticated;

-- The picture of a customer also comes with a new Google or Facebook account.
-- Anything else is dropped quietly, so that no sign-up fails because of it.
CREATE OR REPLACE FUNCTION private.check_customer_picture()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_own_picture(NEW.avatar_url, NEW.user_id)
     AND NEW.avatar_url !~ '^https://([a-z0-9-]+\.googleusercontent\.com|platform-lookaside\.fbsbx\.com|graph\.facebook\.com)/[^\s"''()<>\\]+$' THEN
    NEW.avatar_url := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.check_customer_picture() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_check_pictures ON public.customers;
CREATE TRIGGER trg_check_pictures BEFORE INSERT OR UPDATE OF avatar_url ON public.customers
  FOR EACH ROW EXECUTE FUNCTION private.check_customer_picture();

-- How many rows one owner may have. Arguments: column of the owner, limit.
-- The site itself offers fewer (20 photos of work); this is the outer fence.
CREATE OR REPLACE FUNCTION private.limit_rows()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  owner_ uuid := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
  n      integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(TG_TABLE_NAME || owner_, 0));
  EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1', TG_TABLE_NAME, TG_ARGV[0]) INTO n USING owner_;
  IF n >= TG_ARGV[1]::integer THEN RAISE EXCEPTION 'too_many'; END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.limit_rows() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('professionals',    $a$'avatar_url'$a$),
    ('business_pages',   $a$'cover_url', 'logo_url'$a$),
    ('team_members',     $a$'photo_url'$a$),
    ('portfolio_photos', $a$'photo_url', 'thumbnail_url', 'after_photo_url'$a$),
    ('review_photos',    $a$'photo_url'$a$)
  ) v(tbl, cols)
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_check_pictures ON public.%I', r.tbl);
    EXECUTE format('CREATE TRIGGER trg_check_pictures BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW '
      || 'WHEN (current_user IN (''anon'', ''authenticated'')) EXECUTE FUNCTION private.check_pictures(%s)', r.tbl, r.cols);
  END LOOP;

  -- Deleted photos of work and services stay as rows, so these count more than what is shown
  FOR r IN SELECT * FROM (VALUES
    ('review_photos',         'review_id',        5),
    ('portfolio_photos',      'professional_id',  200),
    ('professional_services', 'professional_id',  200),
    ('team_members',          'business_page_id', 60)
  ) v(tbl, col, most)
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_limit_rows ON public.%I', r.tbl);
    EXECUTE format('CREATE TRIGGER trg_limit_rows BEFORE INSERT ON public.%I FOR EACH ROW '
      || 'WHEN (current_user IN (''anon'', ''authenticated'')) EXECUTE FUNCTION private.limit_rows(%L, %L)', r.tbl, r.col, r.most);
  END LOOP;
END $$;

-- Texts of the business page, as 039 did for the other tables
ALTER TABLE public.business_pages DROP CONSTRAINT IF EXISTS business_pages_text_length;
ALTER TABLE public.business_pages ADD  CONSTRAINT business_pages_text_length CHECK (
  length(business_name) <= 200 AND length(about) <= 10000 AND length(slug) <= 200
  AND length(certifications::text) <= 20000) NOT VALID;
ALTER TABLE public.team_members DROP CONSTRAINT IF EXISTS team_members_text_length;
ALTER TABLE public.team_members ADD  CONSTRAINT team_members_text_length CHECK (
  length(name) <= 200 AND length(role) <= 200) NOT VALID;

-- ── 7. Files ─────────────────────────────────────────────────
-- The pictures stay public for whoever has their address. Only the list of
-- the files (whose folders have account ids for names) is for the owner.
CREATE OR REPLACE FUNCTION private.may_upload(p_bucket text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT count(*) < 150 FROM storage.objects
  WHERE bucket_id = p_bucket AND name LIKE auth.uid()::text || '/%';
$$;
REVOKE EXECUTE ON FUNCTION private.may_upload(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION private.may_upload(text) TO authenticated;

DO $$
DECLARE
  bucket text;
BEGIN
  FOREACH bucket IN ARRAY ARRAY['avatars', 'portfolio', 'reviews', 'business'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', bucket || '_read_by_path');
    EXECUTE format('CREATE POLICY %I ON storage.objects FOR SELECT TO authenticated '
      || 'USING (bucket_id = %L AND (SELECT auth.uid())::text = (storage.foldername(name))[1])', bucket || '_read_by_path', bucket);
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', bucket || '_user_upload');
    EXECUTE format('CREATE POLICY %I ON storage.objects FOR INSERT TO authenticated '
      || 'WITH CHECK (bucket_id = %L AND (SELECT auth.uid())::text = (storage.foldername(name))[1] '
      || 'AND (SELECT private.may_upload(%L)))', bucket || '_user_upload', bucket, bucket);
  END LOOP;
END $$;

-- ── 8. A closed profile closes with everything it has ────────
-- The owner still sees their own through the "manage_own" policies.
DROP POLICY IF EXISTS business_pages_read_all ON public.business_pages;
CREATE POLICY business_pages_read_all ON public.business_pages FOR SELECT USING (
  deleted_at IS NULL AND professional_id IN (SELECT id FROM public.professionals WHERE status = 'active' AND deleted_at IS NULL));
DROP POLICY IF EXISTS team_members_read_all ON public.team_members;
CREATE POLICY team_members_read_all ON public.team_members FOR SELECT USING (
  business_page_id IN (SELECT id FROM public.business_pages));
DROP POLICY IF EXISTS portfolio_read_all ON public.portfolio_photos;
CREATE POLICY portfolio_read_all ON public.portfolio_photos FOR SELECT USING (
  deleted_at IS NULL AND professional_id IN (SELECT id FROM public.professionals WHERE status = 'active' AND deleted_at IS NULL));
DROP POLICY IF EXISTS pro_services_read_all ON public.professional_services;
CREATE POLICY pro_services_read_all ON public.professional_services FOR SELECT USING (
  deleted_at IS NULL AND professional_id IN (SELECT id FROM public.professionals WHERE status = 'active' AND deleted_at IS NULL));

-- ── 9. Internal columns ──────────────────────────────────────
-- No page reads them. The two counters stay for the dashboard and the admin.
REVOKE SELECT (removed_by, removed_reason, hidden_reason) ON public.reviews       FROM anon, authenticated;
REVOKE SELECT (billing_plan)                              ON public.professionals FROM anon, authenticated;
REVOKE SELECT (profile_views, phone_reveals)              ON public.professionals FROM anon;

-- ── 10. Staff ────────────────────────────────────────────────
-- 028 lets only a Global admin move a category to another price group.
-- "free" for a new one is the same decision, so it is theirs too.
CREATE OR REPLACE FUNCTION private.check_new_category()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.is_admin() THEN RETURN NEW; END IF;
  IF NEW.tier = 'free' THEN
    RAISE EXCEPTION 'price_group_is_for_global_admins' USING ERRCODE = '42501';
  END IF;
  -- The id becomes the address of a page
  IF NEW.id !~ '^[a-z0-9][a-z0-9_-]{1,79}$' OR length(NEW.name_el) > 100 OR length(NEW.name_en) > 100 THEN
    RAISE EXCEPTION 'invalid_category';
  END IF;
  NEW.deleted_at := NULL;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.check_new_category() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_check_new_category ON public.categories;
CREATE TRIGGER trg_check_new_category BEFORE INSERT ON public.categories
  FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated')) EXECUTE FUNCTION private.check_new_category();

-- A page of the site or a web address, nothing that runs
ALTER TABLE public.announcements DROP CONSTRAINT IF EXISTS announcements_link;
ALTER TABLE public.announcements ADD  CONSTRAINT announcements_link CHECK (
  coalesce(link_url, '') = '' OR link_url ~* '^(/([^/\\]|$)|https?://)') NOT VALID;

NOTIFY pgrst, 'reload schema';
