-- =============================================================
-- 034_staff_contacts.sql
-- =============================================================
-- Since 033 nobody reads the phones and emails of professionals from the
-- table. Staff who may see professionals ("pros.view") get them here,
-- only for the categories of their group. Needs 028 and 032.
-- Safe to run again.
-- =============================================================

CREATE OR REPLACE FUNCTION public.professional_contacts()
RETURNS TABLE (id uuid, phone text, email text)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.id, p.phone::text, p.email::text
  FROM public.professionals p
  WHERE p.user_id = auth.uid()
     OR (SELECT public.is_admin())
     OR p.category_id IN (SELECT private.staff_categories('pros.view'))
  ORDER BY p.id;
$$;
REVOKE EXECUTE ON FUNCTION public.professional_contacts() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.professional_contacts() TO authenticated;
