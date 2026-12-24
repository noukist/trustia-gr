-- =============================================================
-- 136_professional_terms.sql
-- =============================================================
-- A professional signs, with one tick, who answers for what: they for
-- their job, everybody for what they write, not Trustia. Kept in
-- `consents` (030): who, which version of the text, in which language,
-- when. The first acceptance of a version keeps its date.
--
-- The same text is in lib/consent.ts, word for word. To change it add
-- 'pro-terms-2' in a new migration and there; never edit this row, or we
-- could no longer show what was accepted.
--
-- Run BEFORE the code: without this row the registration stops, on purpose.
-- Only adds one row. Needs 030. Safe to run again.
-- Way back: put the old code back and leave the row.
-- =============================================================

INSERT INTO public.consent_texts (id, kind, text_el, text_en) VALUES
  ('pro-terms-1', 'pro_terms',
   'Αποδέχομαι τους Όρους Χρήσης. Για τη δουλειά μου και για όσα γράφω ευθύνομαι εγώ. Το Trustia δεν ευθύνεται για τη δουλειά, ούτε για όσα γράφουν οι χρήστες, όπως οι κριτικές.',
   'I accept the Terms of Use. I am responsible for my work and for what I write. Trustia is not responsible for the work, nor for what users write, such as reviews.')
ON CONFLICT (id) DO NOTHING;
