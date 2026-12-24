-- =============================================================
-- 173_introductory_price.sql
-- =============================================================
-- Stathi (24 December 2026): it must be very clear that today's price is an
-- introductory one. The message before the end of a subscription or of the
-- free months (126: 30 days, 7 days and 1 day before) now says what the
-- member pays today and that a later renewal may cost something else.
--
-- Whoever has a price or a discount of their own reads what they read
-- before: that they keep it.
--
-- When the introductory prices are over, make price_words() return ''.
--
-- AFTER 126, and once more whenever 126 runs again. Safe to run twice.
-- =============================================================

-- The plan they chose and have not paid, at its price; otherwise 12 months, at the price of today
CREATE OR REPLACE FUNCTION private.price_words(p_professional_id uuid, p_english boolean)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH last AS (
    SELECT s.tier::text AS tier, s.billing_plan::text AS plan, s.total_amount, s.payment_status::text IN ('pending', 'failed') AS waits
    FROM public.subscriptions s WHERE s.professional_id = p_professional_id AND s.deleted_at IS NULL
    ORDER BY s.created_at DESC LIMIT 1
  ), pays AS (
    SELECT sp.months, CASE WHEN l.waits THEN l.total_amount ELSE private.member_price(p_professional_id, l.tier, 'annual', NULL) END AS total
    FROM last l JOIN public.subscription_prices sp ON sp.tier = l.tier AND sp.billing_plan = CASE WHEN l.waits THEN l.plan ELSE 'annual' END
  ), written AS (
    SELECT months, CASE WHEN total = trunc(total) THEN to_char(total, 'FM99990')
                        WHEN p_english THEN to_char(total, 'FM99990.00') ELSE replace(to_char(total, 'FM99990.00'), '.', ',') END AS amount
    FROM pays WHERE total > 0
  ), places AS ( -- the first 100 who pay keep it (125): say so while there is room
    SELECT private.setting_int('locked_price_places', 100) AS n,
      (SELECT count(*) FROM private.member_terms t WHERE t.locked_day IS NOT NULL) < private.setting_int('locked_price_places', 100) AS room
  )
  SELECT coalesce((SELECT CASE WHEN p_english
    THEN ' Today''s price for you: €' || amount || ' for ' || months || ' months, VAT included. It is an introductory price: it may change at a later renewal, never while your subscription runs.' || CASE WHEN room THEN ' The first ' || n || ' who pay keep it.' ELSE '' END
    ELSE ' Η τιμή σου σήμερα: ' || amount || ' € για ' || months || ' μήνες, με ΦΠΑ. Είναι τιμή γνωριμίας: μπορεί να αλλάξει σε επόμενη ανανέωση, ποτέ όσο τρέχει η συνδρομή σου.' || CASE WHEN room THEN ' Οι πρώτοι ' || n || ' που θα πληρώσουν την κρατούν.' ELSE '' END END
    FROM written, places), '');
$$;
REVOKE EXECUTE ON FUNCTION private.price_words(uuid, boolean) FROM PUBLIC;

DO $$
DECLARE
  def text := pg_get_functiondef('private.run_member_clock()'::regprocedure);
  t   record;
BEGIN
  IF position('price_words' IN def) > 0 THEN RETURN; END IF; -- done already
  FOR t IN SELECT * FROM (VALUES
    (''', κρατάς την τιμή σου.'' ELSE '''' END',      ''', κρατάς την τιμή σου.'' ELSE private.price_words(m.id, false) END'),
    (''' and you keep your price.'' ELSE '''' END', ''' and you keep your price.'' ELSE private.price_words(m.id, true) END')
  ) v(old_words, new_words) LOOP
    IF position(t.old_words IN def) = 0 THEN
      RAISE EXCEPTION '173: "%" was not found in run_member_clock()', t.old_words;
    END IF;
    def := replace(def, t.old_words, t.new_words);
  END LOOP;
  EXECUTE def;
END $$;
