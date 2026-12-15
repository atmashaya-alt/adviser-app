import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Daily booking limits per appointment type
const DAILY_LIMITS: Record<string, number> = {
  CONSULTATION:        3,
  SECOND_APPOINTMENT:  3,
  REVIEW:              2,
};

// ── SA public holiday helpers ──────────────────────────────────────────────────

function getEaster(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day   = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, month - 1, day));
}

function isSAHoliday(date: Date): boolean {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();

  // Fixed SA public holidays
  const fixed = [
    [1,  1],  // New Year's Day
    [3,  21], // Human Rights Day
    [4,  27], // Freedom Day
    [5,  1],  // Workers Day
    [6,  16], // Youth Day
    [8,  9],  // National Women's Day
    [9,  24], // Heritage Day
    [12, 16], // Day of Reconciliation
    [12, 25], // Christmas Day
    [12, 26], // Day of Goodwill
  ];

  for (const [hm, hd] of fixed) {
    if (m === hm && d === hd) return true;
    // If holiday falls on Sunday, the Monday is observed
    if (m === hm && d === hd + 1) {
      const h = new Date(Date.UTC(y, hm - 1, hd));
      if (h.getUTCDay() === 0) return true;
    }
  }

  // Easter-based holidays
  const easter    = getEaster(y);
  const goodFri   = new Date(easter); goodFri.setUTCDate(goodFri.getUTCDate() - 2);
  const familyDay = new Date(easter); familyDay.setUTCDate(familyDay.getUTCDate() + 1);

  if (m === goodFri.getUTCMonth() + 1   && d === goodFri.getUTCDate())   return true;
  if (m === familyDay.getUTCMonth() + 1 && d === familyDay.getUTCDate()) return true;

  return false;
}

function isWorkingDay(date: Date): boolean {
  const dow = date.getUTCDay();
  return dow !== 0 && dow !== 6 && !isSAHoliday(date);
}

// Returns the date that is `n` SA working days after `from`
function addWorkingDays(from: Date, n: number): Date {
  const result = new Date(from);
  let added = 0;
  while (added < n) {
    result.setUTCDate(result.getUTCDate() + 1);
    if (isWorkingDay(result)) added++;
  }
  return result;
}

// ── Handler ────────────────────────────────────────────────────────────────────

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS });
  }

  try {
    const body = await req.json();
    const { adviser_id, slot_id, requester_name, requester_phone, appointment_type, message } = body;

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

    // ── Validate the slot ────────────────────────────────────────────────────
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

    // ── Minimum 2 SA working days from now ──────────────────────────────────
    const earliest = addWorkingDays(new Date(), 2);
    earliest.setUTCHours(0, 0, 0, 0);

    if (new Date(slot.slot_start) < earliest) {
      const earliestDisplay = earliest.toLocaleDateString('en-ZA', {
        timeZone: 'Africa/Johannesburg',
        weekday: 'long', day: 'numeric', month: 'long',
      });
      return new Response(
        JSON.stringify({
          error: `Appointments must be booked at least 2 working days in advance. The earliest available date is ${earliestDisplay}.`,
          earliest_date: earliest.toISOString(),
        }),
        { status: 422, headers: { ...CORS, 'Content-Type': 'application/json' } },
      );
    }

    // ── Daily cap check ──────────────────────────────────────────────────────
    const limit = DAILY_LIMITS[appointment_type];
    if (limit !== undefined) {
      const slotDate = new Date(slot.slot_start);
      const dayStart = new Date(slotDate); dayStart.setUTCHours(0, 0, 0, 0);
      const dayEnd   = new Date(dayStart); dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

      const { count: confirmedCount } = await supabase
        .from('adviser_appointments')
        .select('id', { count: 'exact', head: true })
        .eq('adviser_id', adviser_id)
        .eq('appointment_type', appointment_type)
        .is('cancelled_at', null)
        .gte('start_at', dayStart.toISOString())
        .lt('start_at', dayEnd.toISOString());

      const { count: pendingCount } = await supabase
        .from('appointment_requests')
        .select('id', { count: 'exact', head: true })
        .eq('adviser_id', adviser_id)
        .eq('appointment_type', appointment_type)
        .in('status', ['PENDING', 'ACCEPTED'])
        .gte('requested_start', dayStart.toISOString())
        .lt('requested_start', dayEnd.toISOString());

      const total = (confirmedCount ?? 0) + (pendingCount ?? 0);

      if (total >= limit) {
        const typeLabel: Record<string, string> = {
          CONSULTATION:       'first appointments',
          SECOND_APPOINTMENT: 'second appointments',
          REVIEW:             'reviews',
        };
        return new Response(
          JSON.stringify({
            error: `The diary is full for ${typeLabel[appointment_type] ?? appointment_type} on this day (max ${limit}). Please choose a different date.`,
            daily_limit: limit,
            current_count: total,
          }),
          { status: 409, headers: { ...CORS, 'Content-Type': 'application/json' } },
        );
      }
    }

    // ── Insert appointment request (with slot linkage) ───────────────────────
    const { data: request, error: reqErr } = await supabase
      .from('appointment_requests')
      .insert({
        adviser_id,
        slot_id,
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

    // ── Soft-lock slot ───────────────────────────────────────────────────────
    await supabase
      .from('appointment_slots')
      .update({ available: false, booked_for: requester_name })
      .eq('id', slot_id);

    // ── Adviser display name ─────────────────────────────────────────────────
    const { data: profile } = await supabase
      .from('adviser_profiles')
      .select('display_name')
      .eq('adviser_id', adviser_id)
      .maybeSingle();

    const adviserName = profile?.display_name ?? 'your adviser';

    return new Response(
      JSON.stringify({
        success: true,
        request_id: request.id,
        adviser_name: adviserName,
        slot_start: slot.slot_start,
        slot_end:   slot.slot_end,
        message: `Your appointment request with ${adviserName} on ${new Date(slot.slot_start).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false })} (SAST) has been submitted. ${adviserName} will confirm shortly. You will receive a link to confirm your attendance once the appointment is accepted.`,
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
