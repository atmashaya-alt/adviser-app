-- booking_agent_rls.sql
-- Run in Supabase SQL editor AFTER adviser_messages.sql
-- Enables the booking agent to read available slots and submit appointment requests
-- without requiring adviser authentication.

-- ── 1. appointment_slots: allow anon to read available future slots ───────────

-- (The table already exists with RLS enabled.)
-- Anon can only SELECT; no insert/update/delete.
CREATE POLICY "slots_public_read"
  ON public.appointment_slots
  FOR SELECT
  TO anon, authenticated
  USING (available = true AND slot_start > NOW());

-- ── 2. appointment_requests: add phone column for booking-agent context ────────

ALTER TABLE public.appointment_requests
  ADD COLUMN IF NOT EXISTS requester_phone TEXT;

-- ── 3. adviser_appointments: add booked_by default for agent-created rows ─────
-- (booked_by is already TEXT in the table; no schema change needed — the
--  Edge Function will pass 'booking_agent' as the value.)

-- ── Notes ─────────────────────────────────────────────────────────────────────
-- appointment_requests itself is NOT publicly writable.
-- The Edge Function (book-appointment) uses the service role key to insert,
-- then marks the slot available=false. The adviser still accepts/declines via /calendar.
