-- adviser_messages: adviser-initiated outreach tracked before WA send
-- Every WhatsApp message must be saved here first; WA only opens on success.

CREATE TABLE IF NOT EXISTS public.adviser_messages (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  adviser_id      UUID        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  client_sa_id    TEXT        NOT NULL,
  phone_snapshot  TEXT,
  message         TEXT        NOT NULL,
  channel         TEXT        NOT NULL DEFAULT 'whatsapp',  -- whatsapp | portal
  sent_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.adviser_messages ENABLE ROW LEVEL SECURITY;

-- Adviser: full access to their own messages
CREATE POLICY "adviser_messages_adviser_all"
  ON public.adviser_messages
  FOR ALL
  TO authenticated
  USING  (adviser_id = auth.uid())
  WITH CHECK (adviser_id = auth.uid());

-- Client: read messages sent to them (looked up via their clients row)
CREATE POLICY "adviser_messages_client_read"
  ON public.adviser_messages
  FOR SELECT
  TO authenticated
  USING (
    client_sa_id = (
      SELECT sa_id_number FROM public.clients
      WHERE id = auth.uid()::uuid
      LIMIT 1
    )
  );

-- Client: mark messages as read (update read_at only)
CREATE POLICY "adviser_messages_client_update"
  ON public.adviser_messages
  FOR UPDATE
  TO authenticated
  USING (
    client_sa_id = (
      SELECT sa_id_number FROM public.clients
      WHERE id = auth.uid()::uuid
      LIMIT 1
    )
  )
  WITH CHECK (
    client_sa_id = (
      SELECT sa_id_number FROM public.clients
      WHERE id = auth.uid()::uuid
      LIMIT 1
    )
  );
