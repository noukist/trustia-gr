-- =============================================================
-- 150_new_member_places.sql
-- =============================================================
-- The setting behind lib/new-members.ts: every how many search results
-- one place belongs to a new member. 0 switches it off. Only adds a row,
-- and leaves it alone if it is already there. The site uses 5 without it.
-- =============================================================

INSERT INTO public.platform_settings (key, value, description)
VALUES ('new_member_every', '5', 'Κάθε πόσα αποτελέσματα μία θέση ανήκει σε νέο μέλος (0: ποτέ)')
ON CONFLICT (key) DO NOTHING;
