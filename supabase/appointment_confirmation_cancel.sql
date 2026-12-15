-- appointment_confirmation_cancel.sql
-- Run after booking_agent_rls.sql
-- Adds: client attendance confirmation, cancellation tracking, slot linkage

-- ── 1. adviser_appointments: confirmation + cancellation columns ──────────────

ALTER TABLE public.adviser_appointments
  ADD COLUMN IF NOT EXISTS client_confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS confirm_token       UUID         DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS cancelled_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS is_substitute       BOOLEAN      NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS slot_id             UUID;        -- link back to appointment_slots for re-open on cancel

-- Index for fast token lookup (confirm-attendance edge function)
CREATE UNIQUE INDEX IF NOT EXISTS idx_adviser_appts_confirm_token
  ON public.adviser_appointments(confirm_token);

-- ── 2. appointment_requests: store slot_id so we can re-open on cancel ────────

ALTER TABLE public.appointment_requests
  ADD COLUMN IF NOT EXISTS slot_id UUID;

-- ── 3. confirm-attendance: allow anon to update client_confirmed_at via token ─
-- (The edge function uses service role, so no anon policy needed here.)
-- For reference: the edge function matches on confirm_token and sets client_confirmed_at.

-- ── Notes ─────────────────────────────────────────────────────────────────────
-- Confirmation flow:
--   1. Adviser accepts request → adviser_appointments row created with confirm_token
--   2. Adviser copies confirmation link (from /calendar) and sends via WhatsApp
--   3. Client clicks link → confirm-attendance edge fn sets client_confirmed_at
--   4. Calendar shows ✓ Confirmed badge once client_confirmed_at is set
--
-- Cancellation flow (human-led only):
--   1. Adviser clicks Cancel in /calendar
--   2. cancelled_at set on adviser_appointments
--   3. If slot_id present, slot is re-opened (available=true, booked_for=null)
--   4. Booking agent CANNOT fill a re-opened cancelled slot —
--      a human (adviser) must manually assign a substitute via accept flow
