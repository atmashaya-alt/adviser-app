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
    const url = new URL(req.url);
    const adviser_id = url.searchParams.get('adviser_id');
    const days       = Math.min(parseInt(url.searchParams.get('days') ?? '14'), 30);

    if (!adviser_id) {
      return new Response(
        JSON.stringify({ error: 'adviser_id query param is required.' }),
        { status: 400, headers: { ...CORS, 'Content-Type': 'application/json' } },
      );
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const now = new Date();
    const cap = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    const { data: slots, error } = await supabase
      .from('appointment_slots')
      .select('id, slot_start, slot_end')
      .eq('adviser_id', adviser_id)
      .eq('available', true)
      .gte('slot_start', now.toISOString())
      .lte('slot_start', cap.toISOString())
      .order('slot_start', { ascending: true });

    if (error) throw error;

    // Format slots for agent consumption: human-readable + ISO
    const formatted = (slots ?? []).map(s => ({
      id:          s.id,
      slot_start:  s.slot_start,
      slot_end:    s.slot_end,
      display:     new Date(s.slot_start).toLocaleString('en-ZA', {
        timeZone: 'Africa/Johannesburg',
        weekday:  'long',
        day:      'numeric',
        month:    'long',
        hour:     '2-digit',
        minute:   '2-digit',
        hour12:   false,
      }) + ' SAST',
    }));

    // Fetch adviser display name
    const { data: profile } = await supabase
      .from('adviser_profiles')
      .select('display_name')
      .eq('adviser_id', adviser_id)
      .maybeSingle();

    return new Response(
      JSON.stringify({
        adviser_id,
        adviser_name: profile?.display_name ?? null,
        available_slots: formatted,
        count: formatted.length,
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
