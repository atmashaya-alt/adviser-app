-- appointment_client_cancel.sql
-- Run after appointment_confirmation_cancel.sql
-- Adds: cancellation category, client_sa_id linkage, client RLS for cancel

-- ── 1. New action columns ─────────────────────────────────────────────────────

ALTER TABLE public.adviser_appointments
  ADD COLUMN IF NOT EXISTS cancellation_category TEXT,
  ADD COLUMN IF NOT EXISTS client_sa_id          TEXT,
  ADD COLUMN IF NOT EXISTS postponed_at          TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS postpone_reason       TEXT;

-- Valid categories: EMERGENCY | ADVISER_UNAVAILABLE | DOUBLE_BOOKING | OTHER
-- Enforced at application layer (edge fn / UI).

-- ── 2. appointment_requests: client_sa_id for future Covey-initiated bookings ─

ALTER TABLE public.appointment_requests
  ADD COLUMN IF NOT EXISTS client_sa_id TEXT;

-- ── 3. RLS: clients can read and cancel their own appointments ────────────────

-- Read
CREATE POLICY "adviser_appts_client_read"
  ON public.adviser_appointments
  FOR SELECT
  TO authenticated
  USING (
    client_sa_id = (
      SELECT sa_id_number FROM public.clients
      WHERE id = auth.uid()::uuid LIMIT 1
    )
  );

-- Cancel (client sets cancelled_at; no category required on client side)
CREATE POLICY "adviser_appts_client_cancel"
  ON public.adviser_appointments
  FOR UPDATE
  TO authenticated
  USING (
    client_sa_id = (
      SELECT sa_id_number FROM public.clients
      WHERE id = auth.uid()::uuid LIMIT 1
    )
  )
  WITH CHECK (
    client_sa_id = (
      SELECT sa_id_number FROM public.clients
      WHERE id = auth.uid()::uuid LIMIT 1
    )
  );

-- ── Notes ─────────────────────────────────────────────────────────────────────
-- Adviser cancellation policy:
--   Advisers MUST supply cancellation_category + cancellation_reason (min 20 chars).
--   Enforced in Calendar.tsx — the Cancel button opens a modal, not a window.confirm.
--   No cancellation proceeds without both fields populated.
--
-- Client cancellation policy:
--   Clients cancel freely from Covey /dashboard — no reason required.
--   Slot re-opens automatically (available=true) when client cancels.
--   The adviser sees the cancellation on /calendar and handles substitutes manually.
