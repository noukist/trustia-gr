-- Tables of the live database as they were read on 2026-12-23 (structure only, no rows).
-- The numbered migrations describe a slightly different database (enum types,
-- booking_time and others), so the copy starts from this file, not from 001.
-- Installed on live too
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS unaccent SCHEMA extensions;
CREATE TYPE notification_channel AS ENUM ('inbox','email','both');
CREATE TYPE referral_status AS ENUM ('pending','active','expired','rewarded');
CREATE TYPE report_status AS ENUM ('pending','reviewed','resolved','dismissed');
-- Leftovers of the first design: no column uses them
CREATE TYPE account_type AS ENUM ('solo','business');
CREATE TYPE billing_plan AS ENUM ('monthly','semi','annual');
CREATE TYPE booking_mode AS ENUM ('contact','date','full');
CREATE TYPE booking_status AS ENUM ('pending','confirmed','completed','declined','cancelled','no_show');
CREATE TYPE email_status AS ENUM ('pending','sent','failed');
CREATE TYPE payment_status AS ENUM ('pending','verified','failed','refunded');
CREATE TYPE professional_status AS ENUM ('pending','active','inactive','banned');
CREATE TYPE review_type AS ENUM ('verified','invitation','user');
CREATE TYPE tier_type AS ENUM ('light','trades','specialists');

CREATE TABLE roles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE, created_by uuid, created_at timestamptz DEFAULT now());
CREATE TABLE role_permissions (role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE, permission text NOT NULL, PRIMARY KEY (role_id, permission));
CREATE TABLE user_roles (user_id uuid NOT NULL REFERENCES auth.users(id), role_id uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE, PRIMARY KEY (user_id, role_id));
CREATE TABLE announcements (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), text_el text NOT NULL, text_en text, link_url text, active boolean DEFAULT true, created_by uuid, created_at timestamptz DEFAULT now());
CREATE TABLE audit_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, user_role text, action text NOT NULL, target_type text, target_id uuid, details jsonb, created_at timestamptz DEFAULT now());
CREATE TABLE categories (id text PRIMARY KEY, name_el text NOT NULL, name_en text NOT NULL, tier text NOT NULL CHECK (tier IN ('free','light','trades','specialists')), emoji text, icon text, active boolean DEFAULT true, sort_order integer DEFAULT 0, deleted_at timestamptz, updated_at timestamptz DEFAULT now());
CREATE TABLE customers (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES auth.users(id), display_name text, phone text, email text, city text, area_id text, display_name_changed_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), deleted_at timestamptz, marketing_consent boolean DEFAULT false, language text DEFAULT 'el', avatar_url text);
CREATE TABLE professionals (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid REFERENCES auth.users(id), first_name text NOT NULL, last_name text NOT NULL, phone text NOT NULL, email text NOT NULL, category_id text NOT NULL REFERENCES categories(id), tier text NOT NULL CHECK (tier IN ('free','light','trades','specialists')), bio text, price_text text, city text, base_area_id text, avatar_url text, booking_enabled boolean DEFAULT false, featured boolean DEFAULT false, rank integer DEFAULT 0, rating numeric(2,1) DEFAULT 0, review_count integer DEFAULT 0, job_count integer DEFAULT 0, status text DEFAULT 'pending' CHECK (status IN ('active','inactive','pending')), created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), deleted_at timestamptz, slug text UNIQUE, booking_mode text DEFAULT 'contact', account_type text DEFAULT 'solo', billing_plan text DEFAULT 'annual', vacation_start date, vacation_end date, profile_complete boolean DEFAULT false, lat numeric(9,6), lng numeric(9,6), bio_en text, profile_views integer NOT NULL DEFAULT 0, phone_reveals integer NOT NULL DEFAULT 0);
CREATE TABLE availability_slots (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), professional_id uuid REFERENCES professionals(id) ON DELETE CASCADE, day_of_week integer CHECK (day_of_week BETWEEN 0 AND 6), start_time time, end_time time, is_blocked boolean DEFAULT false, blocked_date date);
CREATE TABLE bookings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid REFERENCES customers(id), professional_id uuid REFERENCES professionals(id), booking_date date NOT NULL, booking_time time, duration_minutes integer DEFAULT 60, address text, area_id text, description text, status text DEFAULT 'pending' CONSTRAINT bookings_status_check CHECK (status IN ('pending','confirmed','completed','declined','cancelled','no_show')), cancelled_by text CONSTRAINT bookings_cancelled_by_check CHECK (cancelled_by IN ('customer','professional','admin')), cancelled_at timestamptz, completed_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), deleted_at timestamptz, start_time time, end_time time, booking_mode text DEFAULT 'contact', decline_reason text, cancel_reason text, customer_notes text, customer_name text, customer_phone text, customer_email text, no_show boolean DEFAULT false, services jsonb DEFAULT '[]', total_price numeric(10,2), total_duration integer, response_deadline timestamptz, confirmed_at timestamptz);
CREATE TABLE business_pages (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), professional_id uuid NOT NULL UNIQUE REFERENCES professionals(id) ON DELETE CASCADE, slug text UNIQUE, business_name text NOT NULL, cover_url text, logo_url text, about text, certifications jsonb DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz);
CREATE TABLE team_members (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), business_page_id uuid NOT NULL REFERENCES business_pages(id) ON DELETE CASCADE, name text NOT NULL, role text, photo_url text, sort_order integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE customer_addresses (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE, label text NOT NULL DEFAULT 'Σπίτι', address text NOT NULL, city text NOT NULL, area_id text, postal_code text, latitude numeric(10,7), longitude numeric(10,7), is_default boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE email_unsubscribes (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), user_id uuid NOT NULL REFERENCES auth.users(id), email text NOT NULL, reason text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE favorites (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE, professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (customer_id, professional_id));
CREATE TABLE recently_viewed (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE, professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE CASCADE, viewed_at timestamptz NOT NULL DEFAULT now(), UNIQUE (customer_id, professional_id));
CREATE TABLE notifications (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, title text NOT NULL, body text NOT NULL, link text, channel notification_channel NOT NULL DEFAULT 'inbox', read boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE platform_features (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), feature_key text NOT NULL UNIQUE, name text NOT NULL, description text, enabled boolean NOT NULL DEFAULT true, allowed_plans jsonb DEFAULT '[]', allowed_groups jsonb DEFAULT '[]', allowed_users jsonb DEFAULT '[]', settings jsonb DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE platform_settings (key text PRIMARY KEY, value jsonb NOT NULL, description text, updated_by uuid REFERENCES auth.users(id), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE portfolio_photos (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE CASCADE, photo_url text NOT NULL, thumbnail_url text, caption text, is_before_after boolean NOT NULL DEFAULT false, after_photo_url text, sort_order integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz);
CREATE TABLE professional_areas (professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE CASCADE, area_id text NOT NULL, PRIMARY KEY (professional_id, area_id));
CREATE TABLE professional_services (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE CASCADE, name_el text NOT NULL, name_en text, duration_minutes integer NOT NULL DEFAULT 60, price numeric(10,2) NOT NULL DEFAULT 0, active boolean NOT NULL DEFAULT true, sort_order integer NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, CONSTRAINT valid_duration CHECK (duration_minutes >= 30 AND duration_minutes <= 480 AND duration_minutes % 30 = 0));
CREATE TABLE subscriptions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), professional_id uuid REFERENCES professionals(id), plan_type text CHECK (plan_type IN ('annual','semi','monthly')), tier text NOT NULL, amount_paid numeric(10,2), payment_method text CHECK (payment_method IN ('iris','bank','paypal','viva','stripe')), payment_date date, start_date date, end_date date, auto_renew boolean DEFAULT false, founding_member boolean DEFAULT false, status text DEFAULT 'active' CHECK (status IN ('active','expired','cancelled')), created_at timestamptz DEFAULT now(), payment_reference text, payment_status text DEFAULT 'pending', payment_verified_at timestamptz, payment_verified_by uuid, starts_at timestamptz DEFAULT now(), ends_at timestamptz, is_founding boolean DEFAULT false, monthly_price numeric(10,2), total_amount numeric(10,2), billing_plan text DEFAULT 'annual', account_type text DEFAULT 'solo', deleted_at timestamptz, updated_at timestamptz DEFAULT now(), stripe_session_id text, stripe_payment_intent_id text);
CREATE TABLE invoices (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), subscription_id uuid NOT NULL REFERENCES subscriptions(id), professional_id uuid NOT NULL REFERENCES professionals(id), invoice_number text NOT NULL UNIQUE, amount numeric(10,2) NOT NULL, pdf_url text, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE referrals (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), referrer_id uuid NOT NULL REFERENCES professionals(id), referred_id uuid REFERENCES professionals(id), referral_code text NOT NULL UNIQUE, status referral_status NOT NULL DEFAULT 'pending', reward_amount numeric(10,2), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE reports (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), reporter_id uuid NOT NULL REFERENCES auth.users(id), target_type text NOT NULL, target_id uuid NOT NULL, reason text NOT NULL, details text, status report_status NOT NULL DEFAULT 'pending', resolved_by uuid REFERENCES auth.users(id), resolution_note text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE review_invitations (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), professional_id uuid NOT NULL REFERENCES professionals(id) ON DELETE CASCADE, code text NOT NULL UNIQUE, max_uses integer NOT NULL DEFAULT 1, used_count integer NOT NULL DEFAULT 0, expires_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE reviews (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), customer_id uuid REFERENCES customers(id), professional_id uuid REFERENCES professionals(id), booking_id uuid REFERENCES bookings(id), rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5), text text, type text NOT NULL CONSTRAINT reviews_type_check CHECK (type IN ('verified','invitation','user','founding')), status text DEFAULT 'active' CHECK (status IN ('active','removed','flagged')), removed_by uuid, removed_reason text, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now(), deleted_at timestamptz, weight numeric(3,1) DEFAULT 0.5, invitation_id uuid REFERENCES review_invitations(id), hidden_reason text, edited_at timestamptz);
CREATE TABLE review_photos (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), review_id uuid REFERENCES reviews(id) ON DELETE CASCADE, photo_url text NOT NULL, sort_order integer DEFAULT 1 CHECK (sort_order BETWEEN 1 AND 3));
CREATE TABLE scheduled_emails (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), booking_id uuid REFERENCES bookings(id), email_type text NOT NULL, recipient_email text NOT NULL, send_at timestamptz NOT NULL, sent_at timestamptz, status text DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')));

CREATE UNIQUE INDEX customers_user_id_unique ON customers (user_id);
CREATE INDEX idx_audit_log_target ON audit_log (target_type, target_id, created_at DESC);
CREATE INDEX idx_audit_log_user ON audit_log (user_id, created_at DESC);
CREATE INDEX idx_availability_professional ON availability_slots (professional_id, day_of_week) WHERE is_blocked = false;
CREATE INDEX idx_bookings_customer ON bookings (customer_id, status, booking_date);
CREATE INDEX idx_bookings_professional ON bookings (professional_id, status, booking_date);
CREATE INDEX idx_bookings_slot_check ON bookings (professional_id, booking_date, start_time) WHERE status IN ('pending','confirmed');
CREATE INDEX idx_notifications_user ON notifications (user_id, read, created_at DESC);
CREATE INDEX idx_professionals_name_trgm ON professionals USING gin ((first_name || ' ' || last_name) gin_trgm_ops);
CREATE INDEX idx_professionals_search ON professionals (category_id, city, status) WHERE deleted_at IS NULL;
CREATE INDEX idx_professionals_slug ON professionals (slug) WHERE deleted_at IS NULL;
CREATE INDEX idx_reviews_professional ON reviews (professional_id, type) WHERE deleted_at IS NULL;
CREATE INDEX idx_scheduled_emails_pending ON scheduled_emails (send_at) WHERE status = 'pending';
CREATE INDEX idx_subscriptions_active ON subscriptions (professional_id, ends_at) WHERE payment_status = 'verified';
CREATE UNIQUE INDEX professionals_user_id_unique ON professionals (user_id) WHERE user_id IS NOT NULL AND deleted_at IS NULL;
CREATE UNIQUE INDEX reviews_one_active_per_customer_pro ON reviews (customer_id, professional_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX subscriptions_stripe_session_id_unique ON subscriptions (stripe_session_id) WHERE stripe_session_id IS NOT NULL;

-- ── Functions that exist on live and in no later migration ────
CREATE FUNCTION is_admin() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid() AND r.name = 'admin');
END $$;
CREATE FUNCTION update_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE FUNCTION set_booking_response_deadline() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN NEW.response_deadline := now() + INTERVAL '48 hours'; RETURN NEW; END $$;
CREATE FUNCTION recalculate_professional_rating() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE prof_id UUID; new_rating NUMERIC(3,2); new_count INTEGER;
BEGIN
  prof_id := COALESCE(NEW.professional_id, OLD.professional_id);
  -- Weighted average: verified=2.0, invitation=1.0, user=0.5
  SELECT COALESCE(ROUND(SUM(rating * weight) / NULLIF(SUM(weight), 0), 2), 0), COUNT(*) INTO new_rating, new_count
  FROM reviews WHERE professional_id = prof_id AND deleted_at IS NULL AND status = 'active';
  UPDATE professionals SET rating = new_rating, review_count = new_count WHERE id = prof_id;
  RETURN COALESCE(NEW, OLD);
END; $$;
-- search_path is one wrong name on live ("public, extensions"); it works because every name below is qualified
CREATE FUNCTION generate_professional_slug() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public, extensions' AS $$
DECLARE full_name TEXT; base_slug TEXT; final_slug TEXT; counter INTEGER := 0;
BEGIN
  full_name := lower(NEW.first_name || ' ' || NEW.last_name);
  full_name := replace(full_name, 'θ', 'th');
  full_name := replace(full_name, 'χ', 'ch');
  full_name := replace(full_name, 'ψ', 'ps');
  full_name := replace(full_name, 'ά', 'a');
  full_name := replace(full_name, 'έ', 'e');
  full_name := replace(full_name, 'ή', 'i');
  full_name := replace(full_name, 'ί', 'i');
  full_name := replace(full_name, 'ό', 'o');
  full_name := replace(full_name, 'ύ', 'y');
  full_name := replace(full_name, 'ώ', 'o');
  full_name := replace(full_name, 'ϊ', 'i');
  full_name := replace(full_name, 'ΐ', 'i');
  full_name := replace(full_name, 'ϋ', 'y');
  full_name := replace(full_name, 'ΰ', 'y');
  full_name := replace(full_name, 'α', 'a');
  full_name := replace(full_name, 'β', 'v');
  full_name := replace(full_name, 'γ', 'g');
  full_name := replace(full_name, 'δ', 'd');
  full_name := replace(full_name, 'ε', 'e');
  full_name := replace(full_name, 'ζ', 'z');
  full_name := replace(full_name, 'η', 'i');
  full_name := replace(full_name, 'ι', 'i');
  full_name := replace(full_name, 'κ', 'k');
  full_name := replace(full_name, 'λ', 'l');
  full_name := replace(full_name, 'μ', 'm');
  full_name := replace(full_name, 'ν', 'n');
  full_name := replace(full_name, 'ξ', 'x');
  full_name := replace(full_name, 'ο', 'o');
  full_name := replace(full_name, 'π', 'p');
  full_name := replace(full_name, 'ρ', 'r');
  full_name := replace(full_name, 'σ', 's');
  full_name := replace(full_name, 'ς', 's');
  full_name := replace(full_name, 'τ', 't');
  full_name := replace(full_name, 'υ', 'y');
  full_name := replace(full_name, 'φ', 'f');
  full_name := replace(full_name, 'ω', 'o');
  base_slug := regexp_replace(full_name, '\s+', '-', 'g');
  base_slug := regexp_replace(base_slug, '[^a-z0-9-]', '', 'g');
  base_slug := regexp_replace(base_slug, '-+', '-', 'g');
  base_slug := trim(both '-' from base_slug);
  final_slug := base_slug;
  WHILE EXISTS (SELECT 1 FROM public.professionals WHERE slug = final_slug AND id != NEW.id) LOOP
    counter := counter + 1;
    final_slug := base_slug || '-' || counter;
  END LOOP;
  NEW.slug := final_slug;
  RETURN NEW;
END; $$;
-- Every new table of "public" gets its row rules switched on by itself, so that a forgotten one is closed, not open
CREATE FUNCTION rls_auto_enable() RETURNS event_trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;
REVOKE EXECUTE ON FUNCTION rls_auto_enable() FROM PUBLIC, anon, authenticated;
CREATE EVENT TRIGGER ensure_rls ON ddl_command_end WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO') EXECUTE FUNCTION rls_auto_enable();
-- Placeholders: migrations 023, 026 and 027 replace them
CREATE FUNCTION generate_payment_reference() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$ BEGIN RETURN NEW; END $$;
CREATE FUNCTION handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$ BEGIN RETURN NEW; END $$;
CREATE FUNCTION notify_professional_on_booking() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$ BEGIN RETURN NEW; END $$;
REVOKE EXECUTE ON FUNCTION handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION is_admin() FROM PUBLIC; GRANT EXECUTE ON FUNCTION is_admin() TO anon, authenticated;

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();
CREATE TRIGGER trg_booking_deadline BEFORE INSERT ON bookings FOR EACH ROW EXECUTE FUNCTION set_booking_response_deadline();
CREATE TRIGGER trigger_booking_notification AFTER INSERT ON bookings FOR EACH ROW EXECUTE FUNCTION notify_professional_on_booking();
CREATE TRIGGER trg_payment_reference BEFORE INSERT ON subscriptions FOR EACH ROW WHEN (NEW.payment_reference IS NULL OR NEW.payment_reference = '') EXECUTE FUNCTION generate_payment_reference();
CREATE TRIGGER trg_professional_slug BEFORE INSERT OR UPDATE OF first_name, last_name ON professionals FOR EACH ROW EXECUTE FUNCTION generate_professional_slug();
CREATE TRIGGER trg_recalc_rating AFTER INSERT OR UPDATE OR DELETE ON reviews FOR EACH ROW EXECUTE FUNCTION recalculate_professional_rating();
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['customer_addresses','subscriptions','reviews','bookings','platform_features','referrals','reports','professional_services','professionals','customers','categories','business_pages'] LOOP
    EXECUTE format('CREATE TRIGGER trg_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION update_updated_at()', t);
  END LOOP;
END $$;

-- ── Access rules ──────────────────────────────────────────────
DO $$ DECLARE r record; own_pro text := '(professional_id IN (SELECT professionals.id FROM professionals WHERE professionals.user_id = auth.uid()))';
  own_cus text := '(customer_id IN (SELECT customers.id FROM customers WHERE customers.user_id = auth.uid()))';
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.tablename); END LOOP;
  FOR r IN SELECT * FROM (VALUES
    ('announcements','announcements_admin'),('availability_slots','availability_admin'),('bookings','bookings_admin_all'),('business_pages','business_pages_admin'),('categories','categories_admin_all'),('customer_addresses','addresses_admin'),('customers','customers_admin_all'),('email_unsubscribes','unsubscribes_admin'),('favorites','favorites_admin'),('invoices','invoices_admin'),('notifications','notifications_admin'),('platform_features','features_admin'),('platform_settings','settings_admin_write'),('portfolio_photos','portfolio_admin'),('professional_areas','pro_areas_admin'),('professional_services','pro_services_admin'),('professionals','professionals_admin_all'),('referrals','referrals_admin'),('reports','reports_admin_all'),('review_invitations','invitations_admin'),('review_photos','review_photos_admin'),('reviews','reviews_admin_all'),('role_permissions','role_permissions_admin'),('roles','roles_admin'),('scheduled_emails','emails_admin_only'),('subscriptions','subscriptions_admin_all'),('team_members','team_members_admin'),('user_roles','user_roles_admin')) v(t,p)
  LOOP EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING (is_admin())', r.p, r.t); END LOOP;
  FOR r IN SELECT * FROM (VALUES ('availability_slots','availability_manage_own'),('business_pages','business_pages_manage_own'),('portfolio_photos','portfolio_manage_own'),('professional_areas','pro_areas_manage_own'),('professional_services','pro_services_manage_own'),('review_invitations','invitations_manage_own')) v(t,p)
  LOOP EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING %s', r.p, r.t, own_pro); END LOOP;
  FOR r IN SELECT * FROM (VALUES ('customer_addresses','addresses_manage_own'),('favorites','favorites_manage_own'),('recently_viewed','recently_viewed_manage_own')) v(t,p)
  LOOP EXECUTE format('CREATE POLICY %I ON %I FOR ALL USING %s', r.p, r.t, own_cus); END LOOP;
  EXECUTE 'CREATE POLICY bookings_customer_cancel ON bookings FOR UPDATE USING '||own_cus;
  EXECUTE 'CREATE POLICY bookings_customer_insert ON bookings FOR INSERT WITH CHECK '||own_cus;
  EXECUTE 'CREATE POLICY bookings_customer_read ON bookings FOR SELECT USING '||own_cus;
  EXECUTE 'CREATE POLICY bookings_professional_read ON bookings FOR SELECT USING '||own_pro;
  EXECUTE 'CREATE POLICY bookings_professional_update ON bookings FOR UPDATE USING '||own_pro;
  EXECUTE 'CREATE POLICY invoices_read_own ON invoices FOR SELECT USING '||own_pro;
  EXECUTE 'CREATE POLICY subscriptions_read_own ON subscriptions FOR SELECT USING '||own_pro;
  EXECUTE 'CREATE POLICY reviews_customer_delete ON reviews FOR DELETE USING '||own_cus;
  EXECUTE 'CREATE POLICY reviews_customer_insert ON reviews FOR INSERT WITH CHECK '||own_cus;
  EXECUTE 'CREATE POLICY reviews_customer_manage ON reviews FOR UPDATE USING '||own_cus;
END $$;
CREATE POLICY announcements_read_active ON announcements FOR SELECT USING (active = true);
CREATE POLICY audit_log_admin_read ON audit_log FOR SELECT USING (is_admin());
-- Five rules that live has twice, under a second name. Migration 095 removes the second ones.
CREATE POLICY select_availability ON availability_slots FOR SELECT USING (true);
CREATE POLICY insert_own_customer ON customers FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY select_own_customer ON customers FOR SELECT USING (user_id = auth.uid());
CREATE POLICY update_own_customer ON customers FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY select_review_photos ON review_photos FOR SELECT USING (true);
CREATE POLICY availability_read_all ON availability_slots FOR SELECT USING (true);
CREATE POLICY business_pages_read_all ON business_pages FOR SELECT USING (deleted_at IS NULL);
CREATE POLICY categories_read_all ON categories FOR SELECT USING (active = true AND deleted_at IS NULL);
CREATE POLICY select_categories ON categories FOR SELECT USING (true);
CREATE POLICY customers_insert_self ON customers FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY customers_read_own ON customers FOR SELECT USING (user_id = auth.uid());
CREATE POLICY customers_update_own ON customers FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY unsubscribes_manage_own ON email_unsubscribes FOR ALL USING (user_id = auth.uid());
CREATE POLICY notifications_read_own ON notifications FOR SELECT USING (user_id = auth.uid());
CREATE POLICY notifications_update_own ON notifications FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY features_read_all ON platform_features FOR SELECT USING (true);
CREATE POLICY settings_read_all ON platform_settings FOR SELECT USING (true);
CREATE POLICY portfolio_read_all ON portfolio_photos FOR SELECT USING (deleted_at IS NULL);
CREATE POLICY pro_areas_read_all ON professional_areas FOR SELECT USING (true);
CREATE POLICY pro_services_read_all ON professional_services FOR SELECT USING (deleted_at IS NULL);
CREATE POLICY professionals_read_active ON professionals FOR SELECT USING (status = 'active' AND deleted_at IS NULL AND profile_complete = true);
CREATE POLICY professionals_read_own ON professionals FOR SELECT USING (user_id = auth.uid());
CREATE POLICY professionals_update_own ON professionals FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY referrals_read_own ON referrals FOR SELECT USING (referrer_id IN (SELECT id FROM professionals WHERE user_id = auth.uid()));
CREATE POLICY reports_insert_any ON reports FOR INSERT WITH CHECK (reporter_id = auth.uid());
CREATE POLICY reports_read_own ON reports FOR SELECT USING (reporter_id = auth.uid());
CREATE POLICY invitations_read_all ON review_invitations FOR SELECT USING (true);
CREATE POLICY review_photos_manage ON review_photos FOR ALL USING (review_id IN (SELECT r.id FROM reviews r JOIN customers c ON c.id = r.customer_id WHERE c.user_id = auth.uid()));
CREATE POLICY review_photos_read ON review_photos FOR SELECT USING (true);
CREATE POLICY reviews_read_active ON reviews FOR SELECT USING (deleted_at IS NULL AND status = 'active');
CREATE POLICY roles_read_authenticated ON roles FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY team_members_manage_own ON team_members FOR ALL USING (business_page_id IN (SELECT bp.id FROM business_pages bp JOIN professionals p ON p.id = bp.professional_id WHERE p.user_id = auth.uid()));
CREATE POLICY team_members_read_all ON team_members FOR SELECT USING (true);
CREATE POLICY user_roles_read_own ON user_roles FOR SELECT USING (user_id = auth.uid());
-- Default rights of the browser roles, as Supabase gives them to every new table
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

-- ── Storage ───────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES
 ('avatars','avatars',true,5242880,'{image/jpeg,image/png,image/webp}'),('portfolio','portfolio',true,5242880,'{image/jpeg,image/png,image/webp}'),
 ('reviews','reviews',true,5242880,'{image/jpeg,image/png,image/webp}'),('business','business',true,5242880,'{image/jpeg,image/png,image/webp,image/svg+xml}'),
 ('invoices','invoices',false,10485760,'{application/pdf}');
DO $$ DECLARE b text; mine text; BEGIN
  FOREACH b IN ARRAY ARRAY['avatars','portfolio','reviews','business'] LOOP
    mine := format('(bucket_id = %L AND auth.uid()::text = (storage.foldername(name))[1])', b);
    EXECUTE format('CREATE POLICY %I ON storage.objects FOR SELECT USING (bucket_id = %L AND auth.role() = ''authenticated'')', b||'_read_by_path', b);
    EXECUTE format('CREATE POLICY %I ON storage.objects FOR INSERT WITH CHECK %s', b||'_user_upload', mine);
    IF b <> 'reviews' THEN EXECUTE format('CREATE POLICY %I ON storage.objects FOR UPDATE USING %s', b||'_user_update', mine); END IF;
    IF b IN ('avatars','portfolio') THEN EXECUTE format('CREATE POLICY %I ON storage.objects FOR DELETE USING %s', b||'_user_delete', mine); END IF;
  END LOOP;
END $$;
CREATE POLICY invoices_read_own ON storage.objects FOR SELECT USING (bucket_id = 'invoices' AND auth.uid()::text = (storage.foldername(name))[1]);
