-- =============================================================
-- 033_close_contact_columns.sql
-- =============================================================
-- Closes the direct way to phones, emails and invitation codes.
-- ONLY after the code that uses the functions of 032 is live: older code
-- reads the columns itself and would fail with "permission denied".
--
-- FROM NOW ON a new column of professionals or reviews is invisible to the
-- site until a migration grants it:
--   GRANT SELECT (new_column) ON public.professionals TO anon, authenticated;
-- and select("*") on these two tables fails.
-- =============================================================

-- Column rights only count without a table-wide right (see 022)
DO $$
DECLARE
  cols text;
BEGIN
  -- Professionals: signed-in users now see what visitors see since 022.
  -- Owner and admin use professional_contacts(), customers reveal_phone().
  SELECT string_agg(quote_ident(column_name), ', ') INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'professionals'
    AND column_name NOT IN ('phone', 'email');
  REVOKE SELECT ON public.professionals FROM authenticated;
  EXECUTE format('GRANT SELECT (%s) ON public.professionals TO authenticated', cols);

  -- Reviews: with the id of an invitation, anyone could use it again
  SELECT string_agg(quote_ident(column_name), ', ') INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'reviews'
    AND column_name <> 'invitation_id';
  REVOKE SELECT ON public.reviews FROM anon, authenticated;
  EXECUTE format('GRANT SELECT (%s) ON public.reviews TO anon, authenticated', cols);
END $$;

-- The owner and the admin keep their own rules on review_invitations
DROP POLICY IF EXISTS invitations_read_all ON public.review_invitations;
