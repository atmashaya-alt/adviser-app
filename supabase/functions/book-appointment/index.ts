import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS });
  }

  try {
    const body = await req.json();
    const { adviser_id, slot_id, requester_name, requester_phone, appointment_type, message } = body;

    // ── Validate required fields ───────────────────────────────────────────────
    if (!adviser_id || !slot_id || !requester_name || !appointment_type) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: adviser_id, slot_id, requester_name, appointment_type' }),
        { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } },
      );
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // ── Validate the slot ──────────────────────────────────────────────────────
    const { data: slot, error: slotErr } = await supabase
      .from('appointment_slots')
      .select('id, slot_start, slot_end, available, adviser_id')
      .eq('id', slot_id)
      .eq('adviser_id', adviser_id)
      .single();

    if (slotErr || !slot) {
      return new Response(
        JSON.stringify({ error: 'Slot not found for this adviser.' }),
        { status: 404, headers: { ...CORS, 'Content-Type': 'application/json' } },
      );
    }

    if (!slot.available) {
      return new Response(
        JSON.stringify({ error: 'This slot has already been booked. Please choose another time.' }),
        { status: 409, headers: { ...CORS, 'Content-Type': 'application/json' } },
      );
    }

    if (new Date(slot.slot_start) <= new Date()) {
      return new Response(
        JSON.stringify({ error: 'This slot is in the past.' }),
        { status: 410, headers: { ...CORS, 'Content-Type': 'application/json' } },
      );
    }

    // ── Insert appointment request ─────────────────────────────────────────────
    const { data: request, error: reqErr } = await supabase
      .from('appointment_requests')
      .insert({
        adviser_id,
        requester_type:    'PROSPECT',
        requester_name,
        requester_phone:   requester_phone ?? null,
        appointment_type,
        requested_start:   slot.slot_start,
        requested_end:     slot.slot_end,
        is_referral:       false,
        message:           message ?? null,
        status:            'PENDING',
      })
      .select('id')
      .single();

    if (reqErr) {
      return new Response(
        JSON.stringify({ error: 'Failed to create booking request.', detail: reqErr.message }),
        { status: 500, headers: { ...CORS, 'Content-Type': 'application/json' } },
      );
    }

    // ── Mark slot unavailable (soft-lock until adviser accepts/declines) ───────
    await supabase
      .from('appointment_slots')
      .update({ available: false, booked_for: requester_name })
      .eq('id', slot_id);

    // ── Fetch adviser display name for the confirmation message ───────────────
    const { data: profile } = await supabase
      .from('adviser_profiles')
      .select('display_name')
      .eq('adviser_id', adviser_id)
      .maybeSingle();

    const adviserName = profile?.display_name ?? 'your adviser';

    // ── Return confirmation ────────────────────────────────────────────────────
    return new Response(
      JSON.stringify({
        success: true,
        request_id: request.id,
        adviser_name: adviserName,
        slot_start: slot.slot_start,
        slot_end:   slot.slot_end,
        message: `Your appointment request with ${adviserName} on ${new Date(slot.slot_start).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false })} (SAST) has been submitted. ${adviserName} will confirm shortly.`,
      }),
      { status: 200, headers: { ...CORS, 'Content-Type': 'application/json' } },
    );

  } catch (err) {
    return new Response(
      JSON.stringify({ error: 'Unexpected error.', detail: String(err) }),
      { status: 500, headers: { ...CORS, 'Content-Type': 'application/json' } },
    );
  }
});
