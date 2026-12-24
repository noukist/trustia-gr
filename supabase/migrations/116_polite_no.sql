-- =============================================================
-- 116_polite_no.sql
-- =============================================================
-- When a professional says no, the customer reads a polite sentence in
-- their own language. Before, everybody read "not available", also when
-- the true answer was "too far" or "I don't do this kind of work".
--
-- Run after 041. Only functions: no table or row changes.
-- The same sentences are in declineReply() of lib/bookings.ts: change both.
-- =============================================================

CREATE OR REPLACE FUNCTION private.decline_reply(p_reason text, p_en boolean)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN p_en THEN 'Thank you for your request. ' ELSE 'Ευχαριστώ για το αίτημα. ' END
    || CASE p_reason
      WHEN 'busy'       THEN CASE WHEN p_en THEN 'I have no free time then.'              ELSE 'Δεν έχω ελεύθερο χρόνο τότε.' END
      WHEN 'far'        THEN CASE WHEN p_en THEN 'Your area is too far for me.'           ELSE 'Η περιοχή σου είναι μακριά για μένα.' END
      WHEN 'other_work' THEN CASE WHEN p_en THEN 'I don''t do this kind of work.'         ELSE 'Αυτή τη δουλειά δεν την κάνω.' END
      ELSE                   CASE WHEN p_en THEN 'I can''t take it on this time.'         ELSE 'Αυτή τη φορά δεν μπορώ να το αναλάβω.' END
    END;
$$;
REVOKE EXECUTE ON FUNCTION private.decline_reply(text, boolean) FROM PUBLIC, anon, authenticated;

-- As in 041. Only the case 'declined' is different
CREATE OR REPLACE FUNCTION public.notify_booking(b public.bookings, p_to text, p_kind text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  customer customers%ROWTYPE;
  pro      professionals%ROWTYPE;
  receiver uuid;
  en       boolean;
  person   text;   -- the other side
  moment   text;
  until_   text;
  offered  text;   -- the other time somebody proposed
  n_title  text;
  n_body   text;
BEGIN
  SELECT * INTO customer FROM customers     WHERE id = b.customer_id;
  SELECT * INTO pro      FROM professionals WHERE id = b.professional_id;
  receiver := CASE p_to WHEN 'customer' THEN customer.user_id ELSE pro.user_id END;
  IF receiver IS NULL THEN RETURN; END IF;  -- a made-up professional

  en := coalesce((SELECT language FROM customers WHERE user_id = receiver), 'el') = 'en';
  person := CASE p_to
    WHEN 'customer' THEN trim(concat_ws(' ', pro.first_name, pro.last_name))
    ELSE coalesce(nullif(trim(b.customer_name), ''), nullif(trim(customer.display_name), ''),
                  CASE WHEN en THEN 'a customer' ELSE 'πελάτης' END) END;
  moment := to_char(b.booking_date, 'DD/MM/YYYY')
            || CASE WHEN b.start_time IS NULL THEN '' WHEN en THEN ' at ' ELSE ' στις ' END
            || coalesce(to_char(b.start_time, 'HH24:MI'), '');
  until_ := to_char(b.response_deadline AT TIME ZONE 'Europe/Athens', 'DD/MM')
            || CASE WHEN en THEN ' at ' ELSE ' στις ' END
            || to_char(b.response_deadline AT TIME ZONE 'Europe/Athens', 'HH24:MI');

  offered := to_char(b.proposed_date, 'DD/MM/YYYY')
             || CASE WHEN b.proposed_start IS NULL THEN '' WHEN en THEN ' at ' ELSE ' στις ' END
             || coalesce(to_char(b.proposed_start, 'HH24:MI'), '');

  CASE p_kind
    -- To the professional
    WHEN 'requested' THEN
      n_title := CASE WHEN en THEN 'New request: ' ELSE 'Νέο αίτημα: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. Answer by ' ELSE '. Απάντησε έως ' END || until_ || '.';
    WHEN 'answer_reminder' THEN
      n_title := CASE WHEN en THEN 'Waiting for your answer: ' ELSE 'Περιμένει απάντηση: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. The request closes on ' ELSE '. Το αίτημα κλείνει ' END || until_ || '.';
    WHEN 'expired_unanswered' THEN
      n_title := CASE WHEN en THEN 'Request closed: ' ELSE 'Το αίτημα έκλεισε: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. It got no answer in time.' ELSE '. Δεν πήρε απάντηση εγκαίρως.' END;
    WHEN 'cancelled_by_customer' THEN
      n_title := CASE WHEN en THEN 'Cancelled by the customer: ' ELSE 'Ακύρωση από τον πελάτη: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. The time is free again.' ELSE '. Η ώρα είναι πάλι ελεύθερη.' END;
    -- To the customer
    WHEN 'confirmed' THEN
      n_title := CASE WHEN en THEN 'Booked: ' ELSE 'Κλείστηκε: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. Add it to your calendar.' ELSE '. Βάλ'' το στο ημερολόγιό σου.' END;
    WHEN 'declined' THEN
      n_title := person || CASE WHEN en THEN ' can''t take it on this time' ELSE ': δεν γίνεται αυτή τη φορά' END;
      n_body  := private.decline_reply(b.decline_reason, en);
    WHEN 'cancelled_by_professional' THEN
      n_title := CASE WHEN en THEN 'Your appointment was cancelled: ' ELSE 'Ακυρώθηκε το ραντεβού σου: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. See who else can help you nearby.' ELSE '. Δες ποιος άλλος μπορεί στην περιοχή σου.' END;
    WHEN 'no_answer_yet' THEN
      n_title := CASE WHEN en THEN 'No answer yet: ' ELSE 'Καμία απάντηση ακόμα: ' END || person;
      n_body  := CASE WHEN en THEN 'You can also ask someone else for the same time.' ELSE 'Μπορείς να ρωτήσεις και κάποιον άλλον για την ίδια μέρα.' END;
    WHEN 'expired' THEN
      n_title := CASE WHEN en THEN 'No answer came: ' ELSE 'Δεν ήρθε απάντηση: ' END || person;
      n_body  := CASE WHEN en THEN 'The request closed. Send it to someone else nearby.' ELSE 'Το αίτημα έκλεισε. Στείλε το σε κάποιον άλλον κοντά σου.' END;
    WHEN 'completed' THEN
      n_title := CASE WHEN en THEN 'How did it go?' ELSE 'Πώς πήγε;' END;
      n_body  := person || CASE WHEN en THEN ': your opinion, good or bad, helps the next person.' ELSE ': η γνώμη σου, καλή ή κακή, βοηθάει τον επόμενο.' END;
    WHEN 'review_reminder' THEN
      n_title := CASE WHEN en THEN 'Two minutes for a review?' ELSE 'Δύο λεπτά για μια κριτική;' END;
      n_body  := person || CASE WHEN en THEN ': tell others how it went.' ELSE ': πες και στους άλλους πώς πήγε.' END;
    -- To both
    WHEN 'day_before' THEN
      n_title := CASE WHEN en THEN 'Tomorrow: ' ELSE 'Αύριο: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. If something changed, say so now.' ELSE '. Αν άλλαξε κάτι, πες το τώρα.' END;
    WHEN 'did_it_happen' THEN
      n_title := CASE WHEN en THEN 'Did the job happen?' ELSE 'Έγινε η δουλειά;' END;
      n_body  := person || ', ' || moment;
    WHEN 'said_not_happened' THEN
      n_title := CASE WHEN en THEN 'Marked as "did not happen": ' ELSE 'Δηλώθηκε ότι δεν έγινε: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. If it did happen, tell us.' ELSE '. Αν έγινε, πες το μας.' END;
    -- Another time (041), to either side
    WHEN 'time_asked' THEN
      n_title := CASE WHEN en THEN 'Asks for another time: ' ELSE 'Ζητάει άλλη ώρα: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. Answer by ' ELSE '. Απάντησε έως ' END || until_ || '.';
    WHEN 'time_proposed' THEN
      n_title := CASE WHEN en THEN 'Can you do another time? ' ELSE 'Μπορείς άλλη ώρα; ' END || person;
      n_body  := CASE WHEN en THEN 'New proposal: ' ELSE 'Νέα πρόταση: ' END || offered
                 || CASE WHEN en THEN '. Answer by ' ELSE '. Απάντησε έως ' END || until_ || '.';
    WHEN 'time_reminder' THEN
      n_title := CASE WHEN en THEN 'Waiting for your answer: ' ELSE 'Περιμένει απάντηση: ' END || person;
      n_body  := CASE WHEN en THEN 'Does this time suit you? ' ELSE 'Σε βολεύει αυτή η ώρα; ' END || offered
                 || CASE WHEN en THEN '. Answer by ' ELSE '. Απάντησε έως ' END || until_ || '.';
    WHEN 'time_accepted' THEN
      n_title := CASE WHEN en THEN 'The new time is agreed: ' ELSE 'Συμφωνήθηκε η νέα ώρα: ' END || person;
      n_body  := moment || CASE WHEN en THEN '. Change it in your calendar too.' ELSE '. Άλλαξέ το και στο ημερολόγιό σου.' END;
    WHEN 'time_refused' THEN
      n_title := CASE WHEN en THEN 'The other time does not suit: ' ELSE 'Η άλλη ώρα δεν βολεύει: ' END || person;
      n_body  := CASE WHEN en THEN 'The appointment stays as it was: ' ELSE 'Το ραντεβού μένει όπως ήταν: ' END || moment || '.';
    WHEN 'time_unanswered' THEN
      n_title := CASE WHEN en THEN 'The other time got no answer: ' ELSE 'Η άλλη ώρα έμεινε χωρίς απάντηση: ' END || person;
      n_body  := CASE WHEN en THEN 'The appointment stays as it was: ' ELSE 'Το ραντεβού μένει όπως ήταν: ' END || moment || '.';
    WHEN 'time_closed' THEN
      n_title := CASE WHEN en THEN 'Request closed: ' ELSE 'Το αίτημα έκλεισε: ' END || person;
      n_body  := CASE WHEN en THEN 'The proposed time got no answer: ' ELSE 'Η πρόταση έμεινε χωρίς απάντηση: ' END || offered || '.';
  END CASE;

  INSERT INTO notifications (user_id, title, body, link, channel, kind, booking_id)
  VALUES (receiver, n_title, n_body, '/bookings/' || b.id, 'inbox', p_kind, b.id);
END;
$$;
REVOKE EXECUTE ON FUNCTION public.notify_booking(public.bookings, text, text) FROM PUBLIC, anon, authenticated;
