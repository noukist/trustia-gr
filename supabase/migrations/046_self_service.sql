-- =============================================================
-- 046_self_service.sql
-- =============================================================
-- Things people had to write to us for, and now do alone:
--   1. a limit on contact messages, so that nobody fills the inbox
--   2. a professional changes category, when it changes nothing else
--   3. anyone deletes their own account
--   4. the photos of a deleted account can be removed too
--   5. a deleted account cannot write any more
--
-- Runs before or after 030 and 040-042: what those add is used only if
-- it exists. Safe to run twice. Nothing existing is changed by it.
-- =============================================================

-- ── 1. Contact messages ───────────────────────────────────────
-- A second trigger, and not a line in guard_contact_message(): that one
-- runs with the rights of the visitor, who may not count messages.
-- The second limit is for somebody who invents a new address each time.
CREATE OR REPLACE FUNCTION public.limit_contact_messages()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- One at a time, or many sent in the same moment would not see each other
  PERFORM pg_advisory_xact_lock(hashtext('contact_messages'));
  IF (SELECT count(*) FROM public.contact_messages
      WHERE lower(email) = lower(NEW.email) AND channel = 'form' AND created_at > now() - interval '1 day') >= 5
     OR (SELECT count(*) FROM public.contact_messages
         WHERE channel = 'form' AND created_at > now() - interval '1 hour') >= 100 THEN
    RAISE EXCEPTION 'too_many';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.limit_contact_messages() FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS contact_messages_recent ON public.contact_messages (created_at DESC);
DROP TRIGGER IF EXISTS trg_limit_messages ON public.contact_messages;
CREATE TRIGGER trg_limit_messages BEFORE INSERT ON public.contact_messages
  FOR EACH ROW WHEN (current_user IN ('anon', 'authenticated'))
  EXECUTE FUNCTION public.limit_contact_messages();

-- ── 2. Another category ───────────────────────────────────────
-- Allowed alone only when nobody is misled and no price changes:
--   other_price    the new category belongs to another price group
--   has_history    reviews and jobs of one trade must not advertise another
--   too_many       three changes in 30 days
-- For these a person decides. A licence stays with the trade it was
-- given for (035), so the new category starts without one.
CREATE OR REPLACE FUNCTION public.change_my_category(p_category_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro      public.professionals%ROWTYPE;
  new_tier text;
BEGIN
  SELECT * INTO pro FROM public.professionals WHERE user_id = auth.uid() AND deleted_at IS NULL FOR UPDATE;
  IF pro.id IS NULL THEN RAISE EXCEPTION 'not_yours' USING ERRCODE = '42501'; END IF;
  IF pro.category_id = p_category_id THEN RETURN; END IF;

  SELECT tier::text INTO new_tier FROM public.categories WHERE id = p_category_id AND active AND deleted_at IS NULL;
  IF new_tier IS NULL THEN RAISE EXCEPTION 'unknown_category'; END IF;
  IF new_tier <> pro.tier::text THEN RAISE EXCEPTION 'other_price'; END IF;
  IF EXISTS (SELECT 1 FROM public.reviews  WHERE professional_id = pro.id AND deleted_at IS NULL)
  OR EXISTS (SELECT 1 FROM public.bookings WHERE professional_id = pro.id AND deleted_at IS NULL
             AND status IN ('pending', 'confirmed', 'completed')) THEN
    RAISE EXCEPTION 'has_history';
  END IF;
  IF (SELECT count(*) FROM public.audit_log
      WHERE target_type = 'professional' AND target_id = pro.id AND action = 'professional.category'
        AND created_at > now() - interval '30 days') >= 3 THEN
    RAISE EXCEPTION 'too_many';
  END IF;

  UPDATE public.professionals SET category_id = p_category_id WHERE id = pro.id;
  -- The staff sees it in the history. No name: see 3
  PERFORM private.write_audit('professional.category', 'professional', pro.id, NULL,
    jsonb_build_object('category_id', pro.category_id), jsonb_build_object('category_id', p_category_id));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.change_my_category(text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.change_my_category(text) TO authenticated;

-- ── 3. Delete my account ──────────────────────────────────────
-- The rows of the two profiles and of the sign-in stay, emptied: past
-- bookings, reviews and payments of OTHER people point to them. What
-- said who the person was is gone and cannot be brought back.
--
--   Goes:   name, phone, email, photo, addresses, favourites, history,
--           settings, sign-in; for professionals the whole profile.
--   Stays:  bookings without name, address and notes; the reviews they
--           wrote, without a name; payments; messages sent to us through
--           the contact form, which live in the inbox of the staff.
--           The town of a professional, to offer their customers others nearby.
-- Open appointments are cancelled first, so that the other side is told.
-- Staff accounts are refused: a group must not lose its people silently.
-- So is a professional whom the staff has paused or banned: a new account
-- with the same address would undo that. They write to us instead.
CREATE OR REPLACE FUNCTION private.forget_name(p_booking uuid, p_leaving uuid, p_name text, p_instead text)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  UPDATE public.notifications
  SET title = replace(title, p_name, p_instead), body = replace(body, p_name, p_instead)
  WHERE p_name IS NOT NULL AND booking_id = p_booking AND user_id <> p_leaving;
$$;
REVOKE EXECUTE ON FUNCTION private.forget_name(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;

-- The free period is given once. Deleting and registering again with the
-- same address continues the old one, it does not start another. Only a
-- one-way code of the address is kept, for two years, never the address.
CREATE TABLE IF NOT EXISTS private.used_free_periods (
  email_code text        PRIMARY KEY,
  ends_at    timestamptz NOT NULL,
  kept_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.used_free_periods ENABLE ROW LEVEL SECURITY; -- no rule: only the functions here read it
REVOKE ALL ON private.used_free_periods FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.email_code(p_email text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = ''
AS $$ SELECT encode(sha256(convert_to(lower(btrim(p_email)), 'UTF8')), 'hex') $$;
REVOKE EXECUTE ON FUNCTION private.email_code(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.continue_free_period()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  old_end timestamptz;
BEGIN
  -- Only the first period of a profile is the free one
  IF EXISTS (SELECT 1 FROM public.subscriptions WHERE professional_id = NEW.professional_id) THEN RETURN NEW; END IF;
  SELECT f.ends_at INTO old_end
  FROM public.professionals p JOIN auth.users u ON u.id = p.user_id
  JOIN private.used_free_periods f ON f.email_code = private.email_code(u.email)
  WHERE p.id = NEW.professional_id AND f.kept_at > now() - interval '2 years';
  IF old_end IS NOT NULL THEN NEW.ends_at := least(NEW.ends_at, greatest(old_end, NEW.starts_at)); END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.continue_free_period() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_continue_free_period ON public.subscriptions;
CREATE TRIGGER trg_continue_free_period BEFORE INSERT ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION private.continue_free_period();

CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  me     uuid := auth.uid();
  mail   text;
  cust   public.customers%ROWTYPE;
  pro    public.professionals%ROWTYPE;
  b      record;
  t      text;
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'signed_out' USING ERRCODE = '42501'; END IF;
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = me) THEN RAISE EXCEPTION 'staff'; END IF;
  SELECT email INTO mail FROM auth.users WHERE id = me FOR UPDATE;
  SELECT * INTO cust FROM public.customers     WHERE user_id = me FOR UPDATE;
  SELECT * INTO pro  FROM public.professionals WHERE user_id = me AND deleted_at IS NULL FOR UPDATE;

  IF pro.status::text IN ('banned', 'inactive') THEN RAISE EXCEPTION 'stopped'; END IF;

  -- Same buttons, same rules, same messages as when they press them.
  -- An accepted appointment whose hour has passed is history: it stays.
  FOR b IN
    SELECT id, status::text AS status, professional_id = pro.id AS as_pro FROM public.bookings
    WHERE (customer_id = cust.id OR professional_id = pro.id) AND deleted_at IS NULL
      AND (status::text = 'pending' OR (status::text = 'confirmed' AND now() < public.booking_starts(booking_date, start_time)))
  LOOP
    PERFORM public.booking_action(b.id, CASE WHEN b.as_pro AND b.status = 'pending' THEN 'decline' ELSE 'cancel' END);
  END LOOP;

  IF cust.id IS NOT NULL THEN
    -- What others were told about these bookings carries the name too
    FOR b IN SELECT id, nullif(btrim(customer_name), '') AS name FROM public.bookings WHERE customer_id = cust.id LOOP
      PERFORM private.forget_name(b.id, me, coalesce(b.name, nullif(btrim(cust.display_name), '')), 'Πελάτης');
      PERFORM private.forget_name(b.id, me, nullif(btrim(cust.display_name), ''), 'Πελάτης');
    END LOOP;

    UPDATE public.bookings
    SET customer_name = NULL, customer_phone = NULL, customer_email = NULL,
        address = NULL, description = NULL, customer_notes = NULL
    WHERE customer_id = cust.id;
    DELETE FROM public.customer_addresses WHERE customer_id = cust.id;
    DELETE FROM public.favorites          WHERE customer_id = cust.id;
    DELETE FROM public.recently_viewed    WHERE customer_id = cust.id;
    DELETE FROM public.review_photos      WHERE review_id IN (SELECT id FROM public.reviews WHERE customer_id = cust.id);
    IF to_regclass('public.service_reminders') IS NOT NULL THEN
      EXECUTE 'DELETE FROM public.service_reminders WHERE customer_id = $1' USING cust.id;
    END IF;
    UPDATE public.customers
    SET display_name = NULL, phone = NULL, email = NULL, avatar_url = NULL, city = NULL, area_id = NULL,
        marketing_consent = false, deleted_at = now()
    WHERE id = cust.id;
  END IF;

  IF pro.id IS NOT NULL THEN
    -- Each on its own: these tables only describe the professional
    FOREACH t IN ARRAY ARRAY['professional_services', 'professional_areas', 'availability_slots', 'portfolio_photos',
                             'business_pages', 'professional_licences', 'favorites', 'recently_viewed'] LOOP
      EXECUTE format('DELETE FROM public.%I WHERE professional_id = $1', t) USING pro.id;
    END LOOP;
    -- An invitation that was used belongs to its review; the others stop working
    DELETE FROM public.review_invitations i WHERE i.professional_id = pro.id
      AND NOT EXISTS (SELECT 1 FROM public.reviews r WHERE r.invitation_id = i.id);
    UPDATE public.review_invitations SET expires_at = now() WHERE professional_id = pro.id;
    DELETE FROM public.review_replies WHERE review_id IN (SELECT id FROM public.reviews WHERE professional_id = pro.id);
    FOR b IN SELECT id FROM public.bookings WHERE professional_id = pro.id LOOP
      PERFORM private.forget_name(b.id, me, nullif(btrim(concat_ws(' ', pro.first_name, pro.last_name)), ''), 'Επαγγελματίας');
    END LOOP;
    DELETE FROM private.used_free_periods WHERE kept_at < now() - interval '2 years';
    INSERT INTO private.used_free_periods (email_code, ends_at)
    SELECT private.email_code(mail), max(ends_at) FROM public.subscriptions
    WHERE professional_id = pro.id AND deleted_at IS NULL HAVING max(ends_at) IS NOT NULL
    ON CONFLICT (email_code) DO UPDATE SET ends_at = EXCLUDED.ends_at, kept_at = now();
    -- Somebody else may take the place among the founding members
    UPDATE public.subscriptions SET is_founding = false WHERE professional_id = pro.id AND is_founding;

    -- The address of the profile follows the name (trigger of the table).
    -- The city stays: without it their customers, who were just told that the
    -- appointment is off, would be shown nobody else nearby (031)
    UPDATE public.professionals
    SET first_name = 'Διαγραμμένος', last_name = 'λογαριασμός', phone = '', email = '', bio = NULL, bio_en = NULL,
        price_text = NULL, base_area_id = NULL, lat = NULL, lng = NULL, avatar_url = NULL,
        booking_enabled = false, featured = false, profile_complete = false,
        vacation_start = NULL, vacation_end = NULL, deleted_at = now()
    WHERE id = pro.id;
    -- The history of the staff writes the name of the professional
    UPDATE public.audit_log SET details = details - 'label'
    WHERE target_type IN ('professional', 'payment') AND target_id IN
      (SELECT pro.id UNION ALL SELECT id FROM public.subscriptions WHERE professional_id = pro.id);
  END IF;

  -- Everything that hangs on the sign-in. Last, because the steps above write some of it
  FOREACH t IN ARRAY ARRAY['notifications', 'email_unsubscribes', 'push_devices', 'phone_reveal_limits', 'person_events', 'consents'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DELETE FROM public.%I WHERE user_id = $1', t) USING me;
    END IF;
  END LOOP;
  DELETE FROM public.notification_requests WHERE lower(email) = lower(mail);

  -- The log of the sign-ins has the address too. It is not our table: without the right to it, it stays
  BEGIN
    DELETE FROM auth.audit_log_entries WHERE payload ->> 'actor_id' = me::text;
  EXCEPTION WHEN insufficient_privilege OR undefined_table THEN NULL;
  END;

  -- The sign-in: no address, no password, no Google, no open sessions.
  -- The address is free for a new account at once.
  DELETE FROM auth.identities      WHERE user_id = me;
  DELETE FROM auth.sessions        WHERE user_id = me;
  DELETE FROM auth.one_time_tokens WHERE user_id = me;
  UPDATE auth.users
  SET email = 'deleted-' || me || '@deleted.invalid', phone = NULL, encrypted_password = '',
      raw_user_meta_data = '{}', email_change = '', phone_change = '', recovery_token = '', confirmation_token = '',
      banned_until = now() + interval '100 years', deleted_at = now()
  WHERE id = me;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;

-- ── 4. Their photos ───────────────────────────────────────────
-- The site removes the files of the person's own folder. Two of the four
-- folders had no rule for that.
DROP POLICY IF EXISTS business_user_delete ON storage.objects;
CREATE POLICY business_user_delete ON storage.objects FOR DELETE
  USING (bucket_id = 'business' AND auth.uid()::text = (storage.foldername(name))[1]);
DROP POLICY IF EXISTS reviews_user_delete ON storage.objects;
CREATE POLICY reviews_user_delete ON storage.objects FOR DELETE
  USING (bucket_id = 'reviews' AND auth.uid()::text = (storage.foldername(name))[1]);

-- ── 5. After the deletion ─────────────────────────────────────
-- A token that was given before the deletion keeps working until it
-- expires, up to an hour. The account may do nothing with it: neither
-- write for others to read, nor fill its emptied rows again.
CREATE OR REPLACE FUNCTION private.account_gone()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM auth.users WHERE id = auth.uid() AND deleted_at IS NOT NULL);
$$;
REVOKE EXECUTE ON FUNCTION private.account_gone() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION private.account_gone() TO authenticated; -- the rule for files below asks it

CREATE OR REPLACE FUNCTION private.refuse_gone_account()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF private.account_gone() THEN RAISE EXCEPTION 'signed_out' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.refuse_gone_account() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['reviews', 'review_photos', 'review_replies', 'review_invitations', 'reports', 'bookings', 'customers', 'customer_addresses',
                           'favorites', 'professionals', 'professional_services', 'professional_areas', 'availability_slots',
                           'portfolio_photos', 'business_pages', 'push_devices',
                           'phone_reveal_limits', 'service_reminders', 'ai_calls'] LOOP -- reveal_phone() writes there before it answers
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_a_refuse_gone ON public.%I', t);
      EXECUTE format('CREATE TRIGGER trg_a_refuse_gone BEFORE INSERT OR UPDATE ON public.%I
                      FOR EACH ROW EXECUTE FUNCTION private.refuse_gone_account()', t);
    END IF;
  END LOOP;
END $$;

DROP POLICY IF EXISTS gone_account_no_upload ON storage.objects;
CREATE POLICY gone_account_no_upload ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT private.account_gone());
