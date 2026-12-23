-- =============================================================
-- 028_groups_and_permissions.sql
-- =============================================================
-- Staff groups: user -> group -> what they may do -> where.
--
-- Until now the site knew only "admin" or "not admin". This file:
--   1. lets a permission say WHERE it applies: everywhere, in a price
--      group (light / trades / specialists) or in one category
--   2. adds the functions the rules ask ("may this person do X here?")
--   3. opens the admin's tables to staff, each to its own part
--   4. writes every staff action to audit_log
--   5. adds the only ways to change groups and members: functions that
--      check the caller is a Global admin
--   6. creates the first two groups, Finance and Moderators
--
-- The group "admin" becomes the Global admin group. Its members, the
-- function is_admin() and all rules that use it keep working, so this
-- file can run BEFORE the new version of the site is published.
-- Safe to run again.
-- =============================================================

-- ── 1. Tables ─────────────────────────────────────────────────
ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS description text    NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_system   boolean NOT NULL DEFAULT false;  -- the Global admin group
UPDATE public.roles SET is_system = true, description = 'Όλα, παντού. Μόνο αυτή η ομάδα δίνει δικαιώματα.'
WHERE name = 'admin' AND NOT is_system;
CREATE UNIQUE INDEX IF NOT EXISTS roles_one_system ON public.roles (is_system) WHERE is_system;

ALTER TABLE public.role_permissions
  ADD COLUMN IF NOT EXISTS scope_type text NOT NULL DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS scope_id   text NOT NULL DEFAULT '';
ALTER TABLE public.role_permissions DROP CONSTRAINT IF EXISTS role_permissions_pkey;
ALTER TABLE public.role_permissions ADD  CONSTRAINT role_permissions_pkey
  PRIMARY KEY (role_id, permission, scope_type, scope_id);
ALTER TABLE public.role_permissions DROP CONSTRAINT IF EXISTS role_permissions_scope_check;
ALTER TABLE public.role_permissions ADD  CONSTRAINT role_permissions_scope_check CHECK (
  (scope_type = 'all'      AND scope_id = '') OR
  (scope_type = 'tier'     AND scope_id IN ('light', 'trades', 'specialists')) OR
  (scope_type = 'category' AND scope_id <> ''));

ALTER TABLE public.user_roles
  ADD COLUMN IF NOT EXISTS granted_by uuid,
  ADD COLUMN IF NOT EXISTS granted_at timestamptz NOT NULL DEFAULT now();

-- People who were added by email and have not signed in yet
CREATE TABLE IF NOT EXISTS public.staff_invitations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text NOT NULL CHECK (email = lower(email)),
  role_id     uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  invited_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL DEFAULT now() + interval '7 days',
  UNIQUE (email, role_id)
);
ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_invitations FROM anon, authenticated;

CREATE INDEX IF NOT EXISTS audit_log_newest ON public.audit_log (created_at DESC);

-- The admin's "Ban" button never worked: this check did not know the word
ALTER TABLE public.professionals DROP CONSTRAINT IF EXISTS professionals_status_check;
ALTER TABLE public.professionals ADD  CONSTRAINT professionals_status_check
  CHECK (status IN ('active', 'inactive', 'pending', 'banned'));

-- ── 2. The questions the rules ask ────────────────────────────
-- In a schema the API does not publish, so nobody can call them
-- directly. SECURITY DEFINER because a member may not read the tables
-- of the groups. In a rule, always write (SELECT private.…): then the
-- database asks once per request and not once per row.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL   ON SCHEMA private FROM PUBLIC;
GRANT  USAGE ON SCHEMA private TO anon, authenticated, service_role;

-- Which permissions exist, and which can be limited to categories. Keep
-- equal to PERMISSIONS in lib/access/permissions.ts. A later part of the
-- admin adds its own rows in its own migration.
CREATE TABLE IF NOT EXISTS private.permissions (
  id     text PRIMARY KEY,
  scoped boolean NOT NULL
);
INSERT INTO private.permissions (id, scoped) VALUES
  ('pros.view', true), ('pros.status', true), ('reports.handle', true), ('categories.edit', true),
  ('payments.verify', false), ('announcements.edit', false), ('appearance.edit', false), ('settings.edit', false)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.is_system
  );
$$;

-- Everywhere?
CREATE OR REPLACE FUNCTION private.staff_can(p_permission text)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_admin() OR EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    WHERE ur.user_id = auth.uid() AND rp.permission = p_permission AND rp.scope_type = 'all'
  );
$$;

-- In which categories?
CREATE OR REPLACE FUNCTION private.staff_categories(VARIADIC p_permissions text[])
RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.id FROM public.categories c
  WHERE public.is_admin() OR EXISTS (
    SELECT 1 FROM public.user_roles ur JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    WHERE ur.user_id = auth.uid() AND rp.permission = ANY (p_permissions)
      AND (rp.scope_type = 'all'
        OR (rp.scope_type = 'tier'     AND rp.scope_id = c.tier::text)
        OR (rp.scope_type = 'category' AND rp.scope_id = c.id::text))
  );
$$;

-- Which professional is a report about? A report can also be about a
-- booking (customer and professional disagree whether the job was done).
-- Other kinds have none, and only a Global admin sees those.
CREATE OR REPLACE FUNCTION private.report_professional(p_target_type text, p_target_id uuid)
RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE p_target_type
    WHEN 'professional' THEN (SELECT p.id FROM public.professionals p WHERE p.id = p_target_id)
    WHEN 'booking'      THEN (SELECT b.professional_id FROM public.bookings b WHERE b.id = p_target_id)
  END;
$$;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION private.staff_can(text)          TO authenticated, service_role;
GRANT  EXECUTE ON FUNCTION private.staff_categories(text[]) TO authenticated, service_role;

-- What the signed-in person may do, for the menu and the pages.
-- Hiding a button is only comfort; the rules below decide.
CREATE OR REPLACE FUNCTION public.my_staff_access()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'global', public.is_admin(),
    'groups', (SELECT coalesce(jsonb_agg(r.name ORDER BY r.is_system DESC, r.name), '[]')
               FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid()),
    'grants', (SELECT coalesce(jsonb_agg(DISTINCT jsonb_build_object(
                 'permission', rp.permission, 'scopeType', rp.scope_type, 'scopeId', rp.scope_id)), '[]')
               FROM public.user_roles ur JOIN public.role_permissions rp ON rp.role_id = ur.role_id WHERE ur.user_id = auth.uid())
  );
$$;

-- ── 3. Rules ──────────────────────────────────────────────────
-- Groups and members: a Global admin reads them and changes them only
-- through the functions of part 5, which also write the history
DROP POLICY IF EXISTS roles_admin              ON public.roles;
DROP POLICY IF EXISTS roles_read_authenticated ON public.roles;
DROP POLICY IF EXISTS roles_read_staff         ON public.roles;
CREATE POLICY roles_read_staff ON public.roles FOR SELECT TO authenticated USING (
  (SELECT public.is_admin()) OR id IN (SELECT ur.role_id FROM public.user_roles ur WHERE ur.user_id = (SELECT auth.uid())));
DROP POLICY IF EXISTS role_permissions_admin ON public.role_permissions;
CREATE POLICY role_permissions_admin ON public.role_permissions FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
DROP POLICY IF EXISTS user_roles_admin ON public.user_roles;
CREATE POLICY user_roles_admin ON public.user_roles FOR SELECT TO authenticated USING ((SELECT public.is_admin()));
REVOKE INSERT, UPDATE, DELETE ON public.roles, public.role_permissions, public.user_roles, public.audit_log FROM anon, authenticated;

-- Professionals: read only. Changes go through staff_set_professional_status().
-- Whoever handles reports gets the name through staff_reports().
DROP POLICY IF EXISTS professionals_staff_read ON public.professionals;
CREATE POLICY professionals_staff_read ON public.professionals FOR SELECT TO authenticated USING (
  category_id IN (SELECT private.staff_categories('pros.view')));

DROP POLICY IF EXISTS subscriptions_staff_read ON public.subscriptions;
CREATE POLICY subscriptions_staff_read ON public.subscriptions FOR SELECT TO authenticated USING ((SELECT private.staff_can('payments.verify')));

CREATE OR REPLACE FUNCTION private.staff_report_ids()
RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.id FROM public.reports r
  LEFT JOIN public.professionals p ON p.id = private.report_professional(r.target_type, r.target_id)
  WHERE public.is_admin() OR p.category_id IN (SELECT private.staff_categories('reports.handle'));
$$;
REVOKE EXECUTE ON FUNCTION private.staff_report_ids() FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION private.staff_report_ids() TO authenticated;
DROP POLICY IF EXISTS reports_staff_read ON public.reports;
CREATE POLICY reports_staff_read ON public.reports FOR SELECT TO authenticated USING (
  id IN (SELECT private.staff_report_ids()));

-- Categories: their own ones; a new one only with the right everywhere
DROP POLICY IF EXISTS categories_staff_update ON public.categories;
CREATE POLICY categories_staff_update ON public.categories FOR UPDATE TO authenticated
  USING      (id IN (SELECT private.staff_categories('categories.edit')))
  WITH CHECK (id IN (SELECT private.staff_categories('categories.edit')));
DROP POLICY IF EXISTS categories_staff_insert ON public.categories;
CREATE POLICY categories_staff_insert ON public.categories FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.staff_can('categories.edit')));

DROP POLICY IF EXISTS announcements_staff ON public.announcements;
CREATE POLICY announcements_staff ON public.announcements FOR ALL TO authenticated
  USING ((SELECT private.staff_can('announcements.edit'))) WITH CHECK ((SELECT private.staff_can('announcements.edit')));

-- platform_settings holds two different things: how the site looks
-- (theme, graphics) and how it works (everything else)
DROP POLICY IF EXISTS settings_staff_insert ON public.platform_settings;
CREATE POLICY settings_staff_insert ON public.platform_settings FOR INSERT TO authenticated WITH CHECK (
  key IN ('theme', 'graphics') AND (SELECT private.staff_can('appearance.edit')));
DROP POLICY IF EXISTS settings_staff_update ON public.platform_settings;
CREATE POLICY settings_staff_update ON public.platform_settings FOR UPDATE TO authenticated
  USING      (CASE WHEN key IN ('theme', 'graphics') THEN (SELECT private.staff_can('appearance.edit')) ELSE (SELECT private.staff_can('settings.edit')) END)
  WITH CHECK (CASE WHEN key IN ('theme', 'graphics') THEN (SELECT private.staff_can('appearance.edit')) ELSE (SELECT private.staff_can('settings.edit')) END);

-- Requests for a missing category; the other messages belong to the inbox
DROP POLICY IF EXISTS contact_messages_categories ON public.contact_messages;
CREATE POLICY contact_messages_categories ON public.contact_messages FOR SELECT TO authenticated USING (
  subject = 'Νέα κατηγορία' AND (SELECT private.staff_can('categories.edit')));

-- This one looked for the group by its name
DROP POLICY IF EXISTS notification_requests_admin ON public.notification_requests;
CREATE POLICY notification_requests_admin ON public.notification_requests FOR ALL TO authenticated USING ((SELECT public.is_admin()));

-- A price group decides the price, so moving a category to another one
-- is a price change: Global admin only, until prices get their own page
CREATE OR REPLACE FUNCTION public.guard_category_columns()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF public.is_direct_user_write() THEN
    IF NEW.tier IS DISTINCT FROM OLD.tier THEN
      RAISE EXCEPTION 'price_group_is_for_global_admins' USING ERRCODE = '42501';
    END IF;
    NEW.id         := OLD.id;
    NEW.deleted_at := OLD.deleted_at;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_columns ON public.categories;
CREATE TRIGGER trg_guard_columns BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION public.guard_category_columns();

-- ── 4. History ────────────────────────────────────────────────
-- Nobody can write or delete here from the site. `details` holds
-- { "label": what was changed, "before": …, "after": … }.
CREATE OR REPLACE FUNCTION private.write_audit(p_action text, p_target_type text, p_target_id uuid, p_label text, p_before jsonb, p_after jsonb)
RETURNS void
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.audit_log (user_id, user_role, action, target_type, target_id, details)
  VALUES (
    auth.uid(),
    -- The groups of that moment: they may change later
    (SELECT string_agg(r.name, ', ' ORDER BY r.is_system DESC, r.name)
     FROM public.user_roles ur JOIN public.roles r ON r.id = ur.role_id WHERE ur.user_id = auth.uid()),
    p_action, p_target_type, p_target_id,
    jsonb_strip_nulls(jsonb_build_object('label', p_label, 'before', p_before, 'after', p_after)));
$$;

CREATE OR REPLACE FUNCTION private.audit_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  old_row jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
  new_row jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
  one     jsonb := coalesce(new_row, old_row);
  before  jsonb := '{}';
  after   jsonb := '{}';
  col     text;
BEGIN
  -- Only the columns named on the trigger, and of those what changed
  FOREACH col IN ARRAY string_to_array(TG_ARGV[1], ',') LOOP
    IF old_row -> col IS DISTINCT FROM new_row -> col THEN
      before := before || jsonb_build_object(col, old_row -> col);
      after  := after  || jsonb_build_object(col, new_row -> col);
    END IF;
  END LOOP;
  IF before = '{}' AND after = '{}' THEN
    RETURN NULL;
  END IF;

  PERFORM private.write_audit(
    TG_ARGV[0] || '.' || lower(TG_OP), TG_ARGV[0],
    CASE WHEN one ->> 'id' ~ '^[0-9a-f]{8}-[0-9a-f-]{27}$' THEN (one ->> 'id')::uuid END,
    CASE TG_ARGV[0]
      WHEN 'professional' THEN concat_ws(' ', one ->> 'first_name', one ->> 'last_name')
      WHEN 'payment'      THEN (SELECT concat_ws(' ', p.first_name, p.last_name) FROM public.professionals p WHERE p.id = (one ->> 'professional_id')::uuid)
      WHEN 'report'       THEN (SELECT concat_ws(' ', p.first_name, p.last_name) FROM public.professionals p WHERE p.id = private.report_professional(one ->> 'target_type', (one ->> 'target_id')::uuid))
      WHEN 'category'     THEN one ->> 'name_el'
      WHEN 'announcement' THEN one ->> 'text_el'
      WHEN 'setting'      THEN one ->> 'key'
      WHEN 'price'        THEN concat_ws(' ', one ->> 'tier', one ->> 'billing_plan')
    END,
    CASE WHEN TG_OP <> 'INSERT' THEN before END,
    CASE WHEN TG_OP <> 'DELETE' THEN after  END);
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit ON public.professionals;
CREATE TRIGGER trg_audit AFTER UPDATE OF status ON public.professionals
  FOR EACH ROW EXECUTE FUNCTION private.audit_change('professional', 'status');
DROP TRIGGER IF EXISTS trg_audit ON public.subscriptions;
CREATE TRIGGER trg_audit AFTER UPDATE OF payment_status ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION private.audit_change('payment', 'payment_status');
DROP TRIGGER IF EXISTS trg_audit ON public.reports;
CREATE TRIGGER trg_audit AFTER UPDATE OF status ON public.reports
  FOR EACH ROW EXECUTE FUNCTION private.audit_change('report', 'status');
DROP TRIGGER IF EXISTS trg_audit ON public.categories;
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION private.audit_change('category', 'name_el,name_en,tier,icon,active');
DROP TRIGGER IF EXISTS trg_audit ON public.announcements;
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION private.audit_change('announcement', 'text_el,text_en,link_url,active');
DROP TRIGGER IF EXISTS trg_audit ON public.platform_settings;
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.platform_settings
  FOR EACH ROW EXECUTE FUNCTION private.audit_change('setting', 'value');
DROP TRIGGER IF EXISTS trg_audit ON public.subscription_prices;
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON public.subscription_prices
  FOR EACH ROW EXECUTE FUNCTION private.audit_change('price', 'total,months');

-- ── 5. What staff can do ──────────────────────────────────────
-- Functions and not UPDATE rules: a rule opens a whole row, while here
-- only one thing can change, and only to an allowed value.
CREATE OR REPLACE FUNCTION public.staff_set_professional_status(p_professional_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro public.professionals%ROWTYPE;
BEGIN
  SELECT * INTO pro FROM public.professionals WHERE id = p_professional_id AND deleted_at IS NULL FOR UPDATE;
  IF pro.id IS NULL OR pro.category_id NOT IN (SELECT private.staff_categories('pros.status')) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  -- Nobody judges themselves. A Global admin may, or a one-person business could not manage its own profile.
  IF pro.user_id = auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('active', 'inactive', 'banned') THEN
    RAISE EXCEPTION 'unknown_status' USING ERRCODE = '22023';
  END IF;
  UPDATE public.professionals SET status = p_status WHERE id = pro.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_verify_payment(p_subscription_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  owner_id uuid;
BEGIN
  IF NOT private.staff_can('payments.verify') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT p.user_id INTO owner_id FROM public.subscriptions s JOIN public.professionals p ON p.id = s.professional_id
  WHERE s.id = p_subscription_id;
  IF owner_id = auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501';
  END IF;
  -- Only a waiting one: a second press must not add months twice
  UPDATE public.subscriptions SET payment_status = 'verified', payment_verified_by = auth.uid(), payment_verified_at = now()
  WHERE id = p_subscription_id AND payment_status = 'pending' AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'not_pending' USING ERRCODE = 'P0002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_set_report_status(p_report_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  pro public.professionals%ROWTYPE;
BEGIN
  IF p_report_id IS NULL OR p_report_id NOT IN (SELECT private.staff_report_ids()) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT p.* INTO pro FROM public.reports r JOIN public.professionals p ON p.id = private.report_professional(r.target_type, r.target_id)
  WHERE r.id = p_report_id;
  IF pro.user_id = auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'own_profile' USING ERRCODE = '42501';
  END IF;
  UPDATE public.reports SET status = p_status::public.report_status,
    resolved_by = CASE WHEN p_status = 'pending' THEN NULL ELSE auth.uid() END
  WHERE id = p_report_id;
END;
$$;

-- The newest reports the caller may handle, with what the page needs to
-- show them: staff may not read the bookings or all the professionals
CREATE OR REPLACE FUNCTION public.staff_reports()
RETURNS TABLE (id uuid, reason text, details text, status public.report_status, created_at timestamptz,
               professional_name text, professional_slug text, booking_date date, booking_customer text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT r.id, r.reason, r.details, r.status, r.created_at,
         nullif(concat_ws(' ', p.first_name, p.last_name), ''), p.slug::text, b.booking_date, b.customer_name
  FROM public.reports r
  LEFT JOIN public.professionals p ON p.id = private.report_professional(r.target_type, r.target_id)
  LEFT JOIN public.bookings b ON r.target_type = 'booking' AND b.id = r.target_id
  WHERE r.id IN (SELECT private.staff_report_ids())
  ORDER BY r.created_at DESC
  LIMIT 200;
$$;

-- How many professionals each category has: the tab "Κατηγορίες" needs
-- the number, not the people
CREATE OR REPLACE FUNCTION public.staff_category_counts()
RETURNS TABLE (category_id text, professionals bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.category_id::text, count(*) FROM public.professionals p
  WHERE p.deleted_at IS NULL AND p.category_id IN (SELECT private.staff_categories('categories.edit'))
  GROUP BY 1;
$$;

-- ── Groups and members (Global admin) ─────────────────────────
CREATE OR REPLACE FUNCTION private.require_global_admin()
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- "pros.view:tier:light" and so on, sorted: easy to compare and to read in the history
CREATE OR REPLACE FUNCTION private.group_grants(p_role_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(jsonb_agg(concat_ws(':', permission, scope_type, nullif(scope_id, '')) ORDER BY permission, scope_type, scope_id), '[]')
  FROM public.role_permissions WHERE role_id = p_role_id;
$$;

-- p_grants: [{ "permission": "pros.view", "scopeType": "tier", "scopeId": "light" }, …]
CREATE OR REPLACE FUNCTION public.save_staff_group(p_id uuid, p_name text, p_description text, p_grants jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  clean    text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  group_id uuid := p_id;
  was      jsonb;
  g        record;
BEGIN
  PERFORM private.require_global_admin();
  IF clean = '' OR length(clean) > 40 THEN
    RAISE EXCEPTION 'bad_name' USING ERRCODE = '22023';
  END IF;
  -- "Global admin" is what the site calls the group "admin"
  IF lower(clean) IN ('admin', 'global admin')
     OR EXISTS (SELECT 1 FROM public.roles r WHERE lower(r.name) = lower(clean) AND r.id IS DISTINCT FROM p_id) THEN
    RAISE EXCEPTION 'name_taken' USING ERRCODE = '23505';
  END IF;

  IF group_id IS NULL THEN
    INSERT INTO public.roles (name, description, created_by)
    VALUES (clean, left(btrim(coalesce(p_description, '')), 200), auth.uid()) RETURNING id INTO group_id;
  ELSE
    SELECT jsonb_build_object('name', r.name, 'grants', private.group_grants(r.id)) INTO was
    FROM public.roles r WHERE r.id = group_id AND NOT r.is_system FOR UPDATE;
    IF was IS NULL THEN
      RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
    END IF;
    UPDATE public.roles SET name = clean, description = left(btrim(coalesce(p_description, '')), 200) WHERE id = group_id;
    DELETE FROM public.role_permissions WHERE role_id = group_id;
  END IF;

  FOR g IN SELECT * FROM jsonb_to_recordset(coalesce(p_grants, '[]')) AS x("permission" text, "scopeType" text, "scopeId" text) LOOP
    IF NOT EXISTS (SELECT 1 FROM private.permissions p WHERE p.id = g.permission AND (p.scoped OR g."scopeType" = 'all'))
       OR (g."scopeType" = 'category' AND NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id::text = g."scopeId")) THEN
      RAISE EXCEPTION 'bad_grant' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.role_permissions (role_id, permission, scope_type, scope_id)
    VALUES (group_id, g.permission, g."scopeType", coalesce(g."scopeId", '')) ON CONFLICT DO NOTHING;
  END LOOP;

  PERFORM private.write_audit(CASE WHEN p_id IS NULL THEN 'group.insert' ELSE 'group.update' END, 'group', group_id, clean,
    was, jsonb_build_object('name', clean, 'grants', private.group_grants(group_id)));
  RETURN group_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_staff_group(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  old public.roles%ROWTYPE;
  was jsonb;
BEGIN
  PERFORM private.require_global_admin();
  SELECT * INTO old FROM public.roles WHERE id = p_id AND NOT is_system FOR UPDATE;
  IF old.id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  -- With people in it, they would silently lose their rights
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE role_id = p_id) THEN
    RAISE EXCEPTION 'has_members' USING ERRCODE = '23503';
  END IF;
  was := jsonb_build_object('name', old.name, 'grants', private.group_grants(p_id));
  DELETE FROM public.roles WHERE id = p_id;
  PERFORM private.write_audit('group.delete', 'group', p_id, old.name, was, NULL);
END;
$$;

-- Adds a person by email. Someone who already has an account with this
-- confirmed address gets the rights now; anyone else when they sign in.
CREATE OR REPLACE FUNCTION public.add_staff_member(p_email text, p_role_id uuid)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  address text := lower(btrim(coalesce(p_email, '')));
  grp     public.roles%ROWTYPE;
  member  uuid;
BEGIN
  PERFORM private.require_global_admin();
  IF address !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' OR length(address) > 254 THEN
    RAISE EXCEPTION 'bad_email' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO grp FROM public.roles WHERE id = p_role_id;
  IF grp.id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT u.id INTO member FROM auth.users u WHERE lower(u.email) = address AND u.email_confirmed_at IS NOT NULL;
  IF member IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role_id, granted_by) VALUES (member, p_role_id, auth.uid()) ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
      RETURN 'already';
    END IF;
    DELETE FROM public.staff_invitations WHERE email = address AND role_id = p_role_id;
    PERFORM private.write_audit('member.insert', 'member', member, address, NULL, jsonb_build_object('group', grp.name));
    RETURN 'added';
  END IF;

  INSERT INTO public.staff_invitations (email, role_id, invited_by) VALUES (address, p_role_id, auth.uid())
  ON CONFLICT (email, role_id) DO UPDATE SET expires_at = now() + interval '7 days', invited_by = auth.uid(), created_at = now();
  PERFORM private.write_audit('invitation.insert', 'invitation', NULL, address, NULL, jsonb_build_object('group', grp.name));
  RETURN 'invited';
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_staff_member(p_user_id uuid, p_role_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  address    text := (SELECT lower(u.email) FROM auth.users u WHERE u.id = p_user_id);
  group_name text := (SELECT r.name FROM public.roles r WHERE r.id = p_role_id);
BEGIN
  PERFORM private.require_global_admin();
  -- First the history: whoever removes themselves has no groups afterwards
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p_user_id AND role_id = p_role_id) THEN
    PERFORM private.write_audit('member.delete', 'member', p_user_id, address, jsonb_build_object('group', group_name), NULL);
    DELETE FROM public.user_roles WHERE user_id = p_user_id AND role_id = p_role_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_staff_invitation(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  gone public.staff_invitations%ROWTYPE;
BEGIN
  PERFORM private.require_global_admin();
  DELETE FROM public.staff_invitations WHERE id = p_id RETURNING * INTO gone;
  IF gone.id IS NOT NULL THEN
    PERFORM private.write_audit('invitation.delete', 'invitation', NULL, gone.email,
      jsonb_build_object('group', (SELECT r.name FROM public.roles r WHERE r.id = gone.role_id)), NULL);
  END IF;
END;
$$;

-- The admin page calls this when someone opens it. The address must be
-- confirmed, or anyone could sign up with an invited person's email.
CREATE OR REPLACE FUNCTION public.accept_staff_invitations()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  address text;
  inv     public.staff_invitations%ROWTYPE;
  n       integer := 0;
BEGIN
  SELECT lower(u.email) INTO address FROM auth.users u WHERE u.id = auth.uid() AND u.email_confirmed_at IS NOT NULL;
  IF address IS NULL THEN
    RETURN 0;
  END IF;
  FOR inv IN DELETE FROM public.staff_invitations WHERE email = address AND expires_at > now() RETURNING * LOOP
    INSERT INTO public.user_roles (user_id, role_id, granted_by) VALUES (auth.uid(), inv.role_id, inv.invited_by) ON CONFLICT DO NOTHING;
    PERFORM private.write_audit('member.accept', 'member', auth.uid(), address, NULL,
      jsonb_build_object('group', (SELECT r.name FROM public.roles r WHERE r.id = inv.role_id)));
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

-- Everything the page "Προσωπικό" shows, in one answer
CREATE OR REPLACE FUNCTION public.staff_overview()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_global_admin();
  RETURN jsonb_build_object(
    'groups', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', r.name, 'description', r.description, 'isSystem', r.is_system,
        'grants', (SELECT coalesce(jsonb_agg(jsonb_build_object('permission', rp.permission, 'scopeType', rp.scope_type, 'scopeId', rp.scope_id)), '[]')
                   FROM public.role_permissions rp WHERE rp.role_id = r.id)
      ) ORDER BY r.is_system DESC, r.name), '[]') FROM public.roles r),
    'members', (SELECT coalesce(jsonb_agg(m ORDER BY m ->> 'email'), '[]') FROM (
        SELECT jsonb_build_object('userId', u.id, 'email', u.email, 'name', coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
          'groupIds', jsonb_agg(ur.role_id)) AS m
        FROM public.user_roles ur JOIN auth.users u ON u.id = ur.user_id GROUP BY u.id) x),
    'invitations', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'groupId', i.role_id, 'expiresAt', i.expires_at)
        ORDER BY i.created_at DESC), '[]') FROM public.staff_invitations i)
  );
END;
$$;

-- History, newest first, with the email of whoever did it
CREATE OR REPLACE FUNCTION public.staff_history(p_area text, p_limit integer, p_offset integer)
RETURNS TABLE (id uuid, created_at timestamptz, action text, actor text, actor_groups text, details jsonb, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_global_admin();
  RETURN QUERY
    SELECT a.id, a.created_at, a.action, u.email::text, a.user_role, a.details, count(*) OVER ()
    FROM public.audit_log a LEFT JOIN auth.users u ON u.id = a.user_id
    WHERE p_area IS NULL OR a.target_type = p_area
       OR (p_area = 'staff' AND a.target_type IN ('group', 'member', 'invitation'))
    ORDER BY a.created_at DESC, a.id
    LIMIT least(greatest(p_limit, 1), 100) OFFSET greatest(p_offset, 0);
END;
$$;

-- The last Global admin stays, whoever asks: the site, this file or the
-- Supabase dashboard. One request at a time, or two people could remove
-- each other in the same moment.
CREATE OR REPLACE FUNCTION private.keep_a_global_admin()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.roles WHERE id = OLD.role_id AND is_system) THEN
    PERFORM pg_advisory_xact_lock(hashtext('global_admins'));
    IF NOT EXISTS (SELECT 1 FROM public.user_roles WHERE role_id = OLD.role_id AND user_id <> OLD.user_id) THEN
      RAISE EXCEPTION 'last_global_admin' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
DROP TRIGGER IF EXISTS trg_keep_a_global_admin ON public.user_roles;
CREATE TRIGGER trg_keep_a_global_admin BEFORE DELETE OR UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION private.keep_a_global_admin();

-- Functions are open to everyone unless told otherwise
REVOKE EXECUTE ON FUNCTION
  private.write_audit(text, text, uuid, text, jsonb, jsonb), private.audit_change(), private.require_global_admin(),
  private.group_grants(uuid), private.keep_a_global_admin(), private.report_professional(text, uuid)
FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION
  public.my_staff_access(), public.staff_set_professional_status(uuid, text), public.staff_verify_payment(uuid),
  public.staff_set_report_status(uuid, text), public.staff_reports(), public.staff_category_counts(), public.save_staff_group(uuid, text, text, jsonb),
  public.delete_staff_group(uuid), public.add_staff_member(text, uuid), public.remove_staff_member(uuid, uuid),
  public.cancel_staff_invitation(uuid), public.accept_staff_invitations(), public.staff_overview(), public.staff_history(text, integer, integer)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION
  public.my_staff_access(), public.staff_set_professional_status(uuid, text), public.staff_verify_payment(uuid),
  public.staff_set_report_status(uuid, text), public.staff_reports(), public.staff_category_counts(), public.save_staff_group(uuid, text, text, jsonb),
  public.delete_staff_group(uuid), public.add_staff_member(text, uuid), public.remove_staff_member(uuid, uuid),
  public.cancel_staff_invitation(uuid), public.accept_staff_invitations(), public.staff_overview(), public.staff_history(text, integer, integer)
TO authenticated;

-- ── 6. First groups ───────────────────────────────────────────
-- Only when there is no group besides the Global admin, so a deleted
-- one does not come back if this file runs again
DO $$
DECLARE
  finance uuid; moderators uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.roles WHERE NOT is_system) THEN
    RETURN;
  END IF;
  INSERT INTO public.roles (name, description) VALUES ('Finance', 'Βλέπει τους επαγγελματίες και επιβεβαιώνει πληρωμές.') RETURNING id INTO finance;
  INSERT INTO public.roles (name, description) VALUES ('Moderators', 'Χειρίζεται αναφορές και φροντίζει τις κατηγορίες.') RETURNING id INTO moderators;
  INSERT INTO public.role_permissions (role_id, permission) VALUES
    (finance, 'pros.view'), (finance, 'payments.verify'),
    (moderators, 'pros.view'), (moderators, 'reports.handle'), (moderators, 'categories.edit');
END $$;
