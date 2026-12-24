-- =============================================================
-- 175_floors_and_boiler_service.sql
-- =============================================================
-- Asked by the owner on 24 December 2026.
--
-- 1. "Πατώματα / Δάπεδα" and "Πλακάκια / Μάρμαρα" looked like the same
--    trade. The first one is now "Ξύλινα Δάπεδα / Laminate". Only the name:
--    the id stays, so profiles, bookings, reviews and links stay too. A name
--    that an admin has already changed is left alone.
-- 2. A new trade, "Συντήρηση Καυστήρα / Λέβητα", for those who only service
--    boilers. "Θέρμανση / Φυσικό Αέριο" stays for installations.
-- 3. Its yearly reminder comes in September, as for heating.
--
-- Safe to run again. Deletes nothing. May run before the merge: the older
-- site shows the new trade as one that an admin added.
-- To go back: switch the new trade off in the admin, tab "Κατηγορίες".
-- =============================================================

UPDATE public.categories SET name_el = 'Ξύλινα Δάπεδα / Laminate' WHERE id = 'flooring' AND name_el = 'Πατώματα / Δάπεδα';
UPDATE public.categories SET name_en = 'Wooden Floors / Laminate' WHERE id = 'flooring' AND name_en = 'Flooring';

-- The same place in the list as heating: then the name decides, so it comes right after it
INSERT INTO public.categories (id, name_el, name_en, icon, emoji, tier, sort_order)
SELECT 'boiler-service', 'Συντήρηση Καυστήρα / Λέβητα', 'Boiler / Burner Service', 'Heater', '♨️', 'trades',
       COALESCE((SELECT sort_order FROM public.categories WHERE id = 'heating'), 30)
ON CONFLICT (id) DO NOTHING;

-- Keep in step with lib/reminders.ts
CREATE OR REPLACE FUNCTION public.service_month(p_category_id text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE p_category_id WHEN 'hvac' THEN 4 WHEN 'heating' THEN 9 WHEN 'boiler-service' THEN 9 END;
$$;
