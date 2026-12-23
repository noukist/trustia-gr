-- =============================================================
-- 021_live_schema_fixes.sql
-- =============================================================
-- The live database had drifted from these migrations. This file
-- records the fixes that were applied to it on 2026-12-23, together
-- with migration 018 (notification_requests), which had never run.
-- Safe to run again, and safe on a database built from 001–020.
-- =============================================================

-- ── 1. Rating trigger ─────────────────────────────────────────
-- On live this function had an empty search_path, so it could not
-- find the reviews table and every new review failed to save.
ALTER FUNCTION public.recalculate_professional_rating() SET search_path = public;

-- ── 2. Review types ───────────────────────────────────────────
-- On live, reviews.type is TEXT with a CHECK that allowed only
-- 'verified' and 'founding', while the site also writes
-- 'invitation' and 'user'. In 001 the column is an enum with no
-- CHECK, so there is nothing to do there.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'reviews_type_check'
      AND conrelid = 'public.reviews'::regclass
  ) THEN
    ALTER TABLE public.reviews DROP CONSTRAINT reviews_type_check;
    ALTER TABLE public.reviews ADD CONSTRAINT reviews_type_check
      CHECK (type = ANY (ARRAY['verified', 'invitation', 'user', 'founding']));
  END IF;
END $$;

-- ── 3. One customer row per user ──────────────────────────────
-- handle_new_user() uses ON CONFLICT (user_id), which needs a unique
-- index. Without it the insert failed silently and new users got no
-- customer row. Skipped when 001 already made the column unique.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
    WHERE i.indrelid = 'public.customers'::regclass
      AND i.indisunique AND i.indnkeyatts = 1 AND i.indpred IS NULL
      AND a.attname = 'user_id'
  ) THEN
    CREATE UNIQUE INDEX customers_user_id_unique ON public.customers (user_id);
  END IF;
END $$;

-- ── 4. is_admin() ─────────────────────────────────────────────
-- The RLS policies call it on almost every read. On live it had an
-- empty search_path, so it could not find user_roles and raised an
-- error, and visitors were not allowed to call it at all. Profile
-- pages then showed no services and no reviews. For a visitor
-- without an account it always returns false.
ALTER FUNCTION public.is_admin() SET search_path = public;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon;
