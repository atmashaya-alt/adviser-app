import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

serve(async (req) => {
  const url   = new URL(req.url);
  const token = url.searchParams.get('token');

  const html = (title: string, body: string, color: string) => new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { background: #071510; color: #fff; font-family: -apple-system, sans-serif;
             display: flex; align-items: center; justify-content: center;
             min-height: 100vh; padding: 24px; }
      .card { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08);
              border-radius: 20px; padding: 32px 28px; max-width: 400px; text-align: center; }
      .icon { font-size: 48px; margin-bottom: 16px; }
      h1 { font-size: 20px; font-weight: 700; color: ${color}; margin-bottom: 8px; }
      p  { font-size: 14px; color: rgba(255,255,255,0.5); line-height: 1.6; }
      .badge { display: inline-block; margin-top: 20px; padding: 8px 20px; border-radius: 999px;
               background: rgba(52,211,153,0.1); color: #34D399; font-size: 12px; font-weight: 600; }
    </style></head>
    <body><div class="card">${body}</div></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );

  if (!token) {
    return html('Invalid Link', '<div class="icon">❌</div><h1 style="color:#F87171">Invalid Link</h1><p>This confirmation link is missing a token. Please contact your adviser for a new link.</p>', '#F87171');
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  // Look up the appointment
  const { data: appt, error } = await supabase
    .from('adviser_appointments')
    .select('id, client_name, appointment_type, start_at, client_confirmed_at, cancelled_at')
    .eq('confirm_token', token)
    .single();

  if (error || !appt) {
    return html('Not Found', '<div class="icon">🔍</div><h1 style="color:#F87171">Link Not Found</h1><p>This confirmation link is no longer valid. Please contact your adviser.</p>', '#F87171');
  }

  if (appt.cancelled_at) {
    return html('Cancelled', '<div class="icon">📅</div><h1 style="color:#FBBF24">Appointment Cancelled</h1><p>This appointment has been cancelled. Your adviser will be in touch to reschedule.</p>', '#FBBF24');
  }

  if (appt.client_confirmed_at) {
    const when = new Date(appt.start_at).toLocaleString('en-ZA', {
      timeZone: 'Africa/Johannesburg', weekday: 'long',
      day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false,
    });
    return html('Already Confirmed', `<div class="icon">✅</div><h1>Already Confirmed</h1><p>You have already confirmed your attendance for <strong>${when} SAST</strong>.</p><div class="badge">See you there!</div>`, '#34D399');
  }

  // Set confirmed
  await supabase
    .from('adviser_appointments')
    .update({ client_confirmed_at: new Date().toISOString() })
    .eq('id', appt.id);

  const when = new Date(appt.start_at).toLocaleString('en-ZA', {
    timeZone: 'Africa/Johannesburg', weekday: 'long',
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false,
  });

  return html('Attendance Confirmed', `
    <div class="icon">✅</div>
    <h1>Attendance Confirmed</h1>
    <p>Thank you, <strong>${appt.client_name}</strong>.<br>We look forward to seeing you on</p>
    <p style="margin-top:12px;font-size:16px;font-weight:700;color:#fff">${when} SAST</p>
    <div class="badge">Your adviser has been notified</div>
    <p style="margin-top:16px;font-size:12px">Please save the date. If you need to reschedule, contact your adviser directly.</p>
  `, '#34D399');
});
