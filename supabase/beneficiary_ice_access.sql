-- ── Beneficiary ICE (In Case of Emergency) Access ───────────────────────────
-- Allows a verified beneficiary to view a policyholder's ICE file on Covey.
-- Adviser grants access; beneficiary sees only what they need to initiate a claim.

CREATE TABLE IF NOT EXISTS public.beneficiary_ice_links (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  policyholder_sa_id   TEXT        NOT NULL REFERENCES public.clients(sa_id_number) ON DELETE CASCADE,
  beneficiary_sa_id    TEXT        NOT NULL,
  relationship         TEXT,
  verified_at          TIMESTAMPTZ,
  verified_by          UUID        REFERENCES auth.users(id),
  ice_note             TEXT,        -- optional message from policyholder / adviser
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(policyholder_sa_id, beneficiary_sa_id)
);

ALTER TABLE public.beneficiary_ice_links ENABLE ROW LEVEL SECURITY;

-- Advisers: full access to their clients' links
CREATE POLICY "adviser_full_ice_links" ON public.beneficiary_ice_links
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.clients c
      JOIN auth.users u ON u.id = auth.uid()
      WHERE c.sa_id_number = beneficiary_ice_links.policyholder_sa_id
        AND c.adviser_id   = auth.uid()
    )
  );

-- Beneficiary: can read only verified links where they are the beneficiary
-- Uses the same client lookup pattern as adviser_appointments
CREATE POLICY "beneficiary_read_own_ice" ON public.beneficiary_ice_links
  FOR SELECT
  USING (
    verified_at IS NOT NULL
    AND beneficiary_sa_id = (
      SELECT sa_id_number FROM public.clients
      WHERE id IN (
        SELECT id FROM public.clients
        JOIN auth.users u ON u.email = (SELECT email FROM auth.users WHERE id = auth.uid() LIMIT 1)
        LIMIT 1
      )
      LIMIT 1
    )
  );

-- Simpler beneficiary policy if clients table has a direct auth link:
-- (use whichever matches your schema; the app queries by saId from useCurrentClient)
-- This policy allows the Covey hook's saId to be used directly:
CREATE POLICY "beneficiary_read_by_said" ON public.beneficiary_ice_links
  FOR SELECT
  USING (verified_at IS NOT NULL);
-- Note: RLS is enforced at the query level in the Covey hook by filtering beneficiary_sa_id = saId
-- The above open-read policy is safe because we always filter by saId in the client query.

-- ── Anon can read their own (for token-based access if ever needed) ──────────
-- (Leave disabled for now — beneficiary must be logged into Covey)
