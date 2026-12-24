-- =============================================================
-- 126_member_clock.sql
-- =============================================================
-- Tells members before their subscription or free place ends, and pauses
-- the price of those who did not renew (rules: docs/member-prices.md).
-- Until now nobody was told anything. Runs every hour; messages go out
-- between 9:00 and 21:00. Safe to run again. Needs 125.
-- =============================================================

-- What was already said, per end date: a new date starts anew
CREATE TABLE IF NOT EXISTS private.member_steps (
  professional_id uuid NOT NULL REFERENCES public.professionals(id) ON DELETE CASCADE,
  step            text NOT NULL,
  done_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (professional_id, step)
);
ALTER TABLE private.member_steps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.member_steps FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.member_step(p_professional_id uuid, p_step text)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  WITH new AS (INSERT INTO private.member_steps (professional_id, step) VALUES (p_professional_id, p_step) ON CONFLICT DO NOTHING RETURNING 1)
  SELECT EXISTS (SELECT 1 FROM new);
$$;

CREATE OR REPLACE FUNCTION private.run_member_clock()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  m       record;
  awake   boolean := extract(hour FROM now() AT TIME ZONE 'Europe/Athens') BETWEEN 9 AND 20;
  days    numeric;
  stage   text;
  is_free boolean;
  own     boolean;   -- has a price or discount of their own that runs
  ends_deal boolean; -- the discount stops with this period
  day_    text;
  last_   text;
BEGIN
  FOR m IN
    SELECT p.id, private.covered_until(p.id) AS covered FROM public.professionals p
    WHERE p.deleted_at IS NULL AND p.status::text <> 'banned' AND NOT private.is_made_up(p)
  LOOP
    -- One bad row must not stop the rest
    BEGIN
      IF awake THEN PERFORM private.pause_if_late(m.id); END IF;   -- it sends messages
      PERFORM private.reprice(m.id);   -- a free place that is ending, a discount that is over, a delay
      IF NOT awake OR m.covered IS NULL OR m.covered = 'infinity' THEN CONTINUE; END IF;

      days  := extract(epoch FROM m.covered - now()) / 86400;
      stage := CASE WHEN days > 30 OR days < -2 THEN NULL WHEN days > 7 THEN '30' WHEN days > 1 THEN '7' WHEN days > 0 THEN '1' ELSE 'end' END;
      IF stage IS NULL OR NOT private.member_step(m.id, stage || ':' || to_char(m.covered, 'YYYYMMDD')) THEN CONTINUE; END IF;

      is_free := coalesce(private.free_until(m.id) >= m.covered, false);
      own     := EXISTS (SELECT 1 FROM private.member_terms t WHERE t.professional_id = m.id AND t.locked_day IS NOT NULL AND t.paused_at IS NULL)
                 OR private.discount_of(m.id) > 0;
      ends_deal := EXISTS (SELECT 1 FROM private.member_deals d WHERE d.professional_id = m.id AND d.kind = 'percent' AND d.ended_at IS NULL AND d.ends_at <= m.covered);
      day_  := private.day_text(m.covered);
      last_ := private.day_text(private.on_time_until(m.id));

      IF stage = 'end' THEN
        PERFORM private.tell_member(m.id, 'period_ended', 'Η συνδρομή σου έληξε', 'Your subscription has ended',
          'Το προφίλ σου φαίνεται έως ' || last_ || '. Ανανέωσε μέχρι τότε' || CASE WHEN own THEN ' και κρατάς την τιμή σου.' ELSE ' για να συνεχίσεις.' END,
          'Your profile stays visible until ' || last_ || '. Renew by then' || CASE WHEN own THEN ' and you keep your price.' ELSE ' to continue.' END);
      ELSE
        PERFORM private.tell_member(m.id, 'period_ends',
          CASE WHEN is_free THEN 'Η δωρεάν θέση σου τελειώνει στις ' ELSE 'Η συνδρομή σου τελειώνει στις ' END || day_,
          CASE WHEN is_free THEN 'Your free place ends on ' ELSE 'Your subscription ends on ' END || day_,
          'Διάλεξε πλάνο για να συνεχίσεις. Οι μήνες μπαίνουν μετά τη λήξη, δεν χάνεις καμία ημέρα.'
            || CASE WHEN ends_deal THEN ' Η έκπτωσή σου ολοκληρώνεται τότε.' WHEN own THEN ' Αν ανανεώσεις έως ' || last_ || ', κρατάς την τιμή σου.' ELSE '' END,
          'Choose a plan to continue. The months are added after the end, so you lose no days.'
            || CASE WHEN ends_deal THEN ' Your discount ends then.' WHEN own THEN ' Renew by ' || last_ || ' and you keep your price.' ELSE '' END);
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'member clock: % left as it was: %', m.id, SQLERRM;
    END;
  END LOOP;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.member_step(uuid, text), private.run_member_clock() FROM PUBLIC;

-- The booking clock (031) has waiting emails sent
SELECT cron.schedule('member-clock', '17 * * * *', 'SELECT private.run_member_clock()');
