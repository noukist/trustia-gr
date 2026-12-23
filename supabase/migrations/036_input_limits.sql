-- =============================================================
-- 036_input_limits.sql
-- =============================================================
-- Limits on what a person can write past our forms, found in the
-- full check of 2026-12-23. The forms already keep to them; these
-- stop whoever talks to the database directly.
-- NOT VALID: rows that already exist are not checked, new ones are.
-- Safe to run again. Bookings are not here, see migration 031.
-- =============================================================

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    -- Open to visitors without an account: one message could be megabytes
    ('contact_messages',      'contact_messages_length',      'length(name) <= 200 AND length(email) <= 320 AND length(subject) <= 300 AND length(message) <= 10000 AND length(locale) <= 10'),
    ('notification_requests', 'notification_requests_length', 'length(email) <= 320 AND length(category_id) <= 100 AND length(location) <= 200'),
    -- An empty name gave a profile without an address on the site
    ('professionals',         'professionals_text',           'length(btrim(first_name)) BETWEEN 1 AND 100 AND length(btrim(last_name)) BETWEEN 1 AND 100 AND length(bio) <= 5000 AND length(bio_en) <= 10000 AND length(price_text) <= 200 AND length(city) <= 200'),
    ('professional_services', 'professional_services_values', 'price >= 0 AND length(btrim(name_el)) BETWEEN 1 AND 200 AND length(name_en) <= 200'),
    ('reviews',               'reviews_text_length',          'length(text) <= 5000'),
    ('reports',               'reports_text_length',          'length(reason) <= 200 AND length(details) <= 5000'),
    ('customers',             'customers_text_length',        'length(display_name) <= 200 AND length(phone) <= 50 AND length(city) <= 200')
  ) v(tbl, name, rule)
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', r.tbl, r.name);
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%s) NOT VALID', r.tbl, r.name, r.rule);
  END LOOP;
END $$;

-- A new report is always open: the sender could mark it as already
-- dealt with, and then no admin would see it
DROP POLICY IF EXISTS reports_insert_any ON public.reports;
CREATE POLICY reports_insert_any ON public.reports FOR INSERT
  WITH CHECK (reporter_id = auth.uid() AND status = 'pending' AND resolved_by IS NULL AND resolution_note IS NULL);

-- An SVG can carry a script, and no page of ours uploads one
UPDATE storage.buckets SET allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'] WHERE id = 'business';
