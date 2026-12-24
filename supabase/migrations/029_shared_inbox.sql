-- =============================================================
-- 029_shared_inbox.sql
-- =============================================================
-- One inbox inside the admin for everybody who answers customers.
-- Needs 028.
--
-- contact_messages stays the start of each conversation and learns who
-- has it and where it stands. What happens after that (answers, notes,
-- who took it) are rows of contact_message_entries.
--
--   new      nobody has it yet
--   open     somebody works on it
--   waiting  answered, the customer's turn
--   closed   done
--
-- Today the only channel is the contact form. Real email to info@ and
-- support@ will arrive as channel 'email' and entries of kind 'in'.
-- admin@ must NEVER come in here: the link that resets its password
-- would give any member the Global admin account.
-- Safe to run again.
-- =============================================================

-- ── 1. Tables ─────────────────────────────────────────────────
ALTER TABLE public.contact_messages
  ADD COLUMN IF NOT EXISTS channel          text NOT NULL DEFAULT 'form',
  ADD COLUMN IF NOT EXISTS status           text NOT NULL DEFAULT 'new',
  ADD COLUMN IF NOT EXISTS assigned_to      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  -- The name of that moment, so the list needs no access to the accounts
  ADD COLUMN IF NOT EXISTS assigned_name    text,
  ADD COLUMN IF NOT EXISTS last_activity_at timestamptz;
UPDATE public.contact_messages SET last_activity_at = created_at WHERE last_activity_at IS NULL;
ALTER TABLE public.contact_messages ALTER COLUMN last_activity_at SET DEFAULT now();
ALTER TABLE public.contact_messages ALTER COLUMN last_activity_at SET NOT NULL;
ALTER TABLE public.contact_messages DROP CONSTRAINT IF EXISTS contact_messages_status_check;
ALTER TABLE public.contact_messages ADD  CONSTRAINT contact_messages_status_check  CHECK (status  IN ('new', 'open', 'waiting', 'closed'));
ALTER TABLE public.contact_messages DROP CONSTRAINT IF EXISTS contact_messages_channel_check;
ALTER TABLE public.contact_messages ADD  CONSTRAINT contact_messages_channel_check CHECK (channel IN ('form', 'email'));
CREATE INDEX IF NOT EXISTS contact_messages_box   ON public.contact_messages (status, last_activity_at DESC);
CREATE INDEX IF NOT EXISTS contact_messages_email ON public.contact_messages (email);

CREATE TABLE IF NOT EXISTS public.contact_message_entries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id  uuid NOT NULL REFERENCES public.contact_messages(id) ON DELETE CASCADE,
  -- in: from the customer, out: our answer, note: only for the staff,
  -- event: body is claimed / taken_over / released / open / closed
  kind        text NOT NULL CHECK (kind IN ('in', 'out', 'note', 'event')),
  author      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  author_name text,
  body        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS contact_message_entries_message ON public.contact_message_entries (message_id, created_at);

-- ── 2. Rules ──────────────────────────────────────────────────
INSERT INTO private.permissions (id, scoped) VALUES ('inbox.read', false), ('inbox.reply', false) ON CONFLICT (id) DO NOTHING;

-- Reading by rule, writing only through the functions below
DROP POLICY IF EXISTS contact_messages_inbox ON public.contact_messages;
CREATE POLICY contact_messages_inbox ON public.contact_messages FOR SELECT TO authenticated USING ((SELECT private.staff_can('inbox.read')));

ALTER TABLE public.contact_message_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL    ON public.contact_message_entries FROM anon, authenticated;
GRANT  SELECT ON public.contact_message_entries TO authenticated;
DROP POLICY IF EXISTS contact_message_entries_inbox ON public.contact_message_entries;
CREATE POLICY contact_message_entries_inbox ON public.contact_message_entries FOR SELECT TO authenticated USING ((SELECT private.staff_can('inbox.read')));

-- Anybody may send a message, so anybody could also send one that is
-- already "closed" and never seen, or one of a million letters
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
    IF length(NEW.message) > 5000 OR length(NEW.name) > 200 OR length(NEW.email) > 254 OR length(NEW.subject) > 200 THEN
      RAISE EXCEPTION 'too_long' USING ERRCODE = '22001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_columns ON public.contact_messages;
CREATE TRIGGER trg_guard_columns BEFORE INSERT ON public.contact_messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_contact_message();

-- ── 3. What the staff can do ──────────────────────────────────
-- How colleagues see the caller
CREATE OR REPLACE FUNCTION private.my_name()
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), nullif(btrim(u.raw_user_meta_data ->> 'name'), ''), u.email)
  FROM auth.users u WHERE u.id = auth.uid();
$$;

-- Gives the message to the caller, or fails if a colleague has it. The
-- row stays locked until the end, so when two people press together the
-- second one waits, sees the first one's name and is refused.
CREATE OR REPLACE FUNCTION private.inbox_take(p_id uuid, p_take_over boolean)
RETURNS public.contact_messages
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  m public.contact_messages%ROWTYPE;
BEGIN
  IF NOT private.staff_can('inbox.reply') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO m FROM public.contact_messages WHERE id = p_id FOR UPDATE;
  IF m.id IS NULL THEN
    RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
  END IF;
  IF m.assigned_to = auth.uid() THEN
    RETURN m;
  END IF;
  IF m.assigned_to IS NOT NULL AND NOT p_take_over THEN
    RAISE EXCEPTION 'taken' USING ERRCODE = '55000';
  END IF;
  INSERT INTO public.contact_message_entries (message_id, kind, author, author_name, body)
  VALUES (p_id, 'event', auth.uid(), private.my_name(), CASE WHEN m.assigned_to IS NULL THEN 'claimed' ELSE 'taken_over' END);
  UPDATE public.contact_messages
  SET assigned_to = auth.uid(), assigned_name = private.my_name(), last_activity_at = now(),
      status = CASE WHEN status = 'new' THEN 'open' ELSE status END
  WHERE id = p_id RETURNING * INTO m;
  RETURN m;
END;
$$;

CREATE OR REPLACE FUNCTION public.inbox_claim(p_id uuid, p_take_over boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.inbox_take(p_id, p_take_over);
END;
$$;

-- Back to "new", for somebody else
CREATE OR REPLACE FUNCTION public.inbox_release(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.staff_can('inbox.reply') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.contact_messages SET assigned_to = NULL, assigned_name = NULL, status = 'new', last_activity_at = now()
  WHERE id = p_id AND assigned_to = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'taken' USING ERRCODE = '55000';
  END IF;
  INSERT INTO public.contact_message_entries (message_id, kind, author, author_name, body)
  VALUES (p_id, 'event', auth.uid(), private.my_name(), 'released');
END;
$$;

CREATE OR REPLACE FUNCTION public.inbox_set_closed(p_id uuid, p_closed boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  m public.contact_messages%ROWTYPE;
BEGIN
  m := private.inbox_take(p_id, false);
  IF (m.status = 'closed') = p_closed THEN
    RETURN;
  END IF;
  UPDATE public.contact_messages SET status = CASE WHEN p_closed THEN 'closed' ELSE 'open' END, last_activity_at = now() WHERE id = p_id;
  INSERT INTO public.contact_message_entries (message_id, kind, author, author_name, body)
  VALUES (p_id, 'event', auth.uid(), private.my_name(), CASE WHEN p_closed THEN 'closed' ELSE 'open' END);
END;
$$;

-- p_kind 'note': any colleague may leave one, also on a message somebody
-- else has. 'out': the answer to the customer, only by whoever has it.
CREATE OR REPLACE FUNCTION public.inbox_write(p_id uuid, p_kind text, p_body text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  clean text := btrim(coalesce(p_body, ''), E' \t\r\n');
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
  INSERT INTO public.contact_message_entries (message_id, kind, author, author_name, body)
  VALUES (p_id, p_kind, auth.uid(), private.my_name(), clean);
  UPDATE public.contact_messages
  SET status = CASE WHEN p_kind = 'out' THEN 'waiting' ELSE status END, last_activity_at = now() WHERE id = p_id;
END;
$$;

-- Functions are open to everyone unless told otherwise
REVOKE EXECUTE ON FUNCTION private.my_name(), private.inbox_take(uuid, boolean) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.inbox_claim(uuid, boolean), public.inbox_release(uuid), public.inbox_set_closed(uuid, boolean),
  public.inbox_write(uuid, text, text) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.inbox_claim(uuid, boolean), public.inbox_release(uuid), public.inbox_set_closed(uuid, boolean),
  public.inbox_write(uuid, text, text) TO authenticated;

-- ── 4. The group Support ──────────────────────────────────────
-- Only the first time: if somebody holds an inbox right already, or a
-- group of this name exists, nothing is added
DO $$
DECLARE
  support uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.role_permissions WHERE permission LIKE 'inbox.%')
     OR EXISTS (SELECT 1 FROM public.roles WHERE lower(name) = 'support') THEN
    RETURN;
  END IF;
  INSERT INTO public.roles (name, description) VALUES ('Support', 'Απαντά στα μηνύματα των πελατών και των επαγγελματιών.') RETURNING id INTO support;
  INSERT INTO public.role_permissions (role_id, permission) VALUES (support, 'inbox.read'), (support, 'inbox.reply');
END $$;
