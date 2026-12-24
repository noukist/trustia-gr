-- =============================================================
-- 095_remove_leftovers.sql: things in the database that nothing uses
-- =============================================================
-- Found by comparing live with this repository (npm run check:schema).
-- No row, no page and no right changes. Safe to run twice.
-- =============================================================

-- 1. Five access rules exist twice, word for word, under two names.
--    A rule that is changed later under one name would stay open under the other.
--    The ones that stay: availability_read_all, customers_insert_self,
--    customers_read_own, customers_update_own, review_photos_read.
DROP POLICY IF EXISTS select_availability  ON public.availability_slots;
DROP POLICY IF EXISTS insert_own_customer  ON public.customers;
DROP POLICY IF EXISTS select_own_customer  ON public.customers;
DROP POLICY IF EXISTS update_own_customer  ON public.customers;
DROP POLICY IF EXISTS select_review_photos ON public.review_photos;

-- 2. Nine lists of allowed words from the first design. The columns became plain
--    text with a CHECK, so no column uses them. Without CASCADE on purpose:
--    if something did use one, this stops instead of removing it.
DROP TYPE IF EXISTS public.account_type;
DROP TYPE IF EXISTS public.billing_plan;
DROP TYPE IF EXISTS public.booking_mode;
DROP TYPE IF EXISTS public.booking_status;
DROP TYPE IF EXISTS public.email_status;
DROP TYPE IF EXISTS public.payment_status;
DROP TYPE IF EXISTS public.professional_status;
DROP TYPE IF EXISTS public.review_type;
DROP TYPE IF EXISTS public.tier_type;
