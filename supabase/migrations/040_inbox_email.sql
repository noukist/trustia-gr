-- =============================================================
-- 040_inbox_email.sql
-- =============================================================
-- Real email in the shared inbox (029): what people write to info@ and
-- support@ comes in, and answers leave from info@.
--
-- The email itself is the work of the Edge Function "inbox-email"
-- (supabase/functions/inbox-email). This file is what it may do here:
--   inbox_receive        a new email becomes a conversation, or a reply in one
--   inbox_take_outgoing  hands over one answer, once, to be sent
--   inbox_delivered      notes how the sending went
--
-- Which addresses come in is decided in the function: info@ and support@.
-- NEVER admin@: the link that resets its password would give any member
-- of Support the Global admin account.
-- Safe to run again.
-- =============================================================

-- ── 1. Columns ────────────────────────────────────────────────
ALTER TABLE public.contact_messages
  -- The id at Resend. Unique: Resend repeats a call that failed half-way
  ADD COLUMN IF NOT EXISTS email_id         text UNIQUE,
  -- The Message-ID of the email, so that an answer lands in the same thread
  ADD COLUMN IF NOT EXISTS email_message_id text,
  -- [{id, name, type, size}]. The files stay at Resend, see the function
  ADD COLUMN IF NOT EXISTS attachments      jsonb NOT NULL DEFAULT '[]',
  -- The sender's provider says: this did not come from us
  ADD COLUMN IF NOT EXISTS suspicious       boolean NOT NULL DEFAULT false;

ALTER TABLE public.contact_message_entries
  ADD COLUMN IF NOT EXISTS email_id         text UNIQUE,
  ADD COLUMN IF NOT EXISTS email_message_id text,
  ADD COLUMN IF NOT EXISTS attachments      jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS suspicious       boolean NOT NULL DEFAULT false,
  -- Only when somebody else answers in the conversation than who started it
  ADD COLUMN IF NOT EXISTS sender           text,
  -- Only for answers. Empty: an old one, sent from a person's own mailbox
  ADD COLUMN IF NOT EXISTS delivery         text,
  ADD COLUMN IF NOT EXISTS delivery_at      timestamptz;
ALTER TABLE public.contact_message_entries DROP CONSTRAINT IF EXISTS contact_message_entries_delivery_check;
ALTER TABLE public.contact_message_entries ADD  CONSTRAINT contact_message_entries_delivery_check
  CHECK (delivery IN ('pending', 'sending', 'sent', 'failed', 'bounced'));
CREATE INDEX IF NOT EXISTS contact_messages_thread        ON public.contact_messages (email_message_id);
CREATE INDEX IF NOT EXISTS contact_message_entries_thread ON public.contact_message_entries (email_message_id);

-- The form may not fill in the new columns (029, plus the four last lines)
CREATE OR REPLACE FUNCTION public.guard_contact_message()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    NEW.channel          := 'form';
    NEW.status           := 'new';
    NEW.assigned_to      := NULL;
    NEW.assigned_name    := NULL;
    NEW.read_at          := NULL;
    NEW.created_at       := now();
    NEW.last_activity_at := now();
    NEW.email_id         := NULL;
    NEW.email_message_id := NULL;
    NEW.attachments      := '[]';
    NEW.suspicious       := false;
    IF length(NEW.message) > 5000 OR length(NEW.name) > 200 OR length(NEW.email) > 254 OR length(NEW.subject) > 200 THEN
      RAISE EXCEPTION 'too_long' USING ERRCODE = '22001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Whoever edits categories sees the requests of the form for a new one,
-- not an email that happens to have the same subject
DROP POLICY IF EXISTS contact_messages_categories ON public.contact_messages;
CREATE POLICY contact_messages_categories ON public.contact_messages FOR SELECT TO authenticated USING (
  channel = 'form' AND subject = 'Νέα κατηγορία' AND (SELECT private.staff_can('categories.edit')));

-- ── 2. An email arrives ───────────────────────────────────────
-- Finds its conversation in two ways:
--   • our answers ask for replies to info+<id of the conversation>@trustia.gr
--   • the email names an earlier one of the same sender (In-Reply-To)
-- p_automatic: "out of office" and the like. It is kept, but nobody has
-- to deal with it, so an answered or closed conversation stays so.
CREATE OR REPLACE FUNCTION public.inbox_receive(
  p_email_id text, p_from text, p_name text, p_subject text, p_body text, p_message_id text,
  p_thread uuid, p_references text[], p_attachments jsonb, p_suspicious boolean, p_automatic boolean)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  address text := left(lower(btrim(p_from)), 254);
  who     text := left(coalesce(nullif(btrim(p_name), ''), address), 200);
  words   text := coalesce(nullif(btrim(p_body, E' \t\r\n'), ''), '(χωρίς κείμενο)');
  files   jsonb := coalesce(p_attachments, '[]');
  m       public.contact_messages%ROWTYPE;
BEGIN
  -- Two deliveries of the same email at the same moment: one after the other
  PERFORM pg_advisory_xact_lock(hashtext(p_email_id));
  IF EXISTS (SELECT 1 FROM public.contact_messages WHERE email_id = p_email_id)
     OR EXISTS (SELECT 1 FROM public.contact_message_entries WHERE email_id = p_email_id) THEN
    RETURN 'repeated';
  END IF;
  IF length(words) > 10000 THEN
    words := left(words, 9980) || E'\n[…]';
  END IF;

  SELECT * INTO m FROM public.contact_messages WHERE id = p_thread FOR UPDATE;
  IF m.id IS NULL THEN
    SELECT c.* INTO m FROM public.contact_messages c
    WHERE lower(c.email) = address AND (
      c.email_message_id = ANY (p_references)
      OR EXISTS (SELECT 1 FROM public.contact_message_entries e WHERE e.message_id = c.id AND e.email_message_id = ANY (p_references)))
    ORDER BY c.last_activity_at DESC LIMIT 1 FOR UPDATE;
  END IF;

  IF m.id IS NULL THEN
    INSERT INTO public.contact_messages (channel, name, email, subject, message, email_id, email_message_id, attachments, suspicious)
    VALUES ('email', who, address, left(btrim(coalesce(p_subject, '')), 200), words, p_email_id, p_message_id, files, coalesce(p_suspicious, false));
    RETURN 'new';
  END IF;

  INSERT INTO public.contact_message_entries (message_id, kind, author_name, sender, body, email_id, email_message_id, attachments, suspicious)
  VALUES (m.id, 'in', who, CASE WHEN lower(m.email) <> address THEN address END, words, p_email_id, p_message_id, files, coalesce(p_suspicious, false));
  IF p_automatic IS NOT TRUE THEN
    -- Back to whoever has it, or to the new ones
    UPDATE public.contact_messages
    SET status = CASE WHEN assigned_to IS NULL THEN 'new' ELSE 'open' END, last_activity_at = now() WHERE id = m.id;
  END IF;
  RETURN 'reply';
END;
$$;

-- ── 3. An answer leaves ───────────────────────────────────────
-- As in 029, but it gives back the id of what was written, for the
-- sending, and an answer starts as "pending".
DROP FUNCTION IF EXISTS public.inbox_write(uuid, text, text);
CREATE FUNCTION public.inbox_write(p_id uuid, p_kind text, p_body text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  clean text := btrim(coalesce(p_body, ''), E' \t\r\n');
  entry uuid;
BEGIN
  IF NOT private.staff_can('inbox.reply') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF p_kind NOT IN ('note', 'out') OR p_kind IS NULL OR clean = '' OR length(clean) > 5000 THEN
    RAISE EXCEPTION 'bad_text' USING ERRCODE = '22023';
  END IF;
  IF p_kind = 'out' THEN
    PERFORM private.inbox_take(p_id, false);
  ELSIF NOT EXISTS (SELECT 1 FROM public.contact_messages WHERE id = p_id) THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.contact_message_entries (message_id, kind, author, author_name, body, delivery)
  VALUES (p_id, p_kind, auth.uid(), private.my_name(), clean, CASE WHEN p_kind = 'out' THEN 'pending' END)
  RETURNING id INTO entry;
  UPDATE public.contact_messages
  SET status = CASE WHEN p_kind = 'out' THEN 'waiting' ELSE status END, last_activity_at = now() WHERE id = p_id;
  RETURN entry;
END;
$$;

-- Everything the email needs. The row is marked first, so two presses send
-- one email. "sending" for over two minutes means that the function died
-- half-way: it may be taken again, and Resend itself refuses to send the
-- same answer twice (Idempotency-Key).
CREATE OR REPLACE FUNCTION public.inbox_take_outgoing(p_entry uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  e public.contact_message_entries%ROWTYPE;
BEGIN
  IF NOT private.staff_can('inbox.reply') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.contact_message_entries SET delivery = 'sending', delivery_at = now()
  WHERE id = p_entry AND kind = 'out'
    AND (delivery IN ('pending', 'failed') OR (delivery = 'sending' AND delivery_at < now() - interval '2 minutes'))
  RETURNING * INTO e;
  IF e.id IS NULL THEN
    RAISE EXCEPTION 'not_waiting' USING ERRCODE = 'P0002';
  END IF;

  RETURN (
    SELECT jsonb_build_object(
      'thread', c.id, 'to', c.email, 'subject', c.subject, 'body', e.body, 'locale', c.locale,
      -- What the answer answers, shown under it
      'quoteName', q.name, 'quoteBody', q.body, 'quoteAt', q.at, 'inReplyTo', q.message_id,
      'references', (SELECT coalesce(jsonb_agg(x.message_id ORDER BY x.at), '[]') FROM (
          SELECT c.email_message_id AS message_id, c.created_at AS at WHERE c.email_message_id IS NOT NULL
          UNION ALL
          SELECT i.email_message_id, i.created_at FROM public.contact_message_entries i
          WHERE i.message_id = c.id AND i.email_message_id IS NOT NULL AND i.created_at < e.created_at) x))
    FROM public.contact_messages c
    CROSS JOIN LATERAL (
      SELECT * FROM (
        SELECT c.name, c.message AS body, c.created_at AS at, c.email_message_id AS message_id
        UNION ALL
        SELECT i.author_name, i.body, i.created_at, i.email_message_id FROM public.contact_message_entries i
        WHERE i.message_id = c.id AND i.kind = 'in' AND i.created_at < e.created_at) all_in
      ORDER BY at DESC LIMIT 1) q
    WHERE c.id = e.message_id);
END;
$$;

-- Not sent, or came back: the conversation returns to the open ones, or
-- everybody would think that the customer has an answer
CREATE OR REPLACE FUNCTION public.inbox_delivered(p_entry uuid, p_result text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  conversation uuid;
BEGIN
  UPDATE public.contact_message_entries SET delivery = p_result, delivery_at = now()
  WHERE id = p_entry AND kind = 'out'
    -- The news that it came back can overtake the news that it left
    AND (p_result = 'bounced' OR delivery = 'sending') AND delivery IS DISTINCT FROM p_result
  RETURNING message_id INTO conversation;
  IF p_result IN ('failed', 'bounced') THEN
    UPDATE public.contact_messages
    SET status = CASE WHEN assigned_to IS NULL THEN 'new' ELSE 'open' END, last_activity_at = now()
    WHERE id = conversation AND status IN ('waiting', 'closed');
  ELSIF p_result = 'sent' THEN
    -- A second attempt that worked
    UPDATE public.contact_messages SET status = 'waiting', last_activity_at = now()
    WHERE id = conversation AND status = 'open'
      AND NOT EXISTS (SELECT 1 FROM public.contact_message_entries i JOIN public.contact_message_entries o ON o.id = p_entry
                      WHERE i.message_id = conversation AND i.kind IN ('in', 'out') AND i.created_at > o.created_at);
  END IF;
END;
$$;

-- Functions are open to everyone unless told otherwise. The first and the
-- last are only for the Edge Function, never for a person.
REVOKE EXECUTE ON FUNCTION public.inbox_receive(text, text, text, text, text, text, uuid, text[], jsonb, boolean, boolean),
  public.inbox_delivered(uuid, text), public.inbox_take_outgoing(uuid), public.inbox_write(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.inbox_receive(text, text, text, text, text, text, uuid, text[], jsonb, boolean, boolean),
  public.inbox_delivered(uuid, text) TO service_role;
GRANT  EXECUTE ON FUNCTION public.inbox_take_outgoing(uuid), public.inbox_write(uuid, text, text) TO authenticated;
