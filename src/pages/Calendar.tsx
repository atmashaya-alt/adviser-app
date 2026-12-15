import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

type Appointment = {
  id: string;
  client_name: string;
  appointment_type: string;
  start_at: string;
  end_at: string;
  status: string;
  is_referral: boolean;
  referral_name?: string;
  booked_by: string;
  slot_id?: string | null;
  client_confirmed_at?: string | null;
  cancelled_at?: string | null;
  confirm_token?: string | null;
};

type Request = {
  id: string;
  requester_type: string;
  requester_name: string;
  appointment_type: string;
  requested_start: string;
  requested_end: string;
  is_referral: boolean;
  referral_name?: string;
  referral_relationship?: string;
  message?: string;
  status: string;
  created_at: string;
  slot_id?: string | null;
};

const APPT_META: Record<string, { color: string; bg: string; label: string }> = {
  CONSULTATION:        { color: '#34D399', bg: 'rgba(52,211,153,0.12)',  label: 'Consultation'      },
  SECOND_APPOINTMENT:  { color: '#10B981', bg: 'rgba(16,185,129,0.12)',  label: '2nd Appointment'   },
  REVIEW:              { color: '#60A5FA', bg: 'rgba(96,165,250,0.12)',  label: 'Review'            },
  REFERRAL:            { color: '#C9A96E', bg: 'rgba(201,169,110,0.12)', label: 'Referral'          },
  LEAD:                { color: '#A78BFA', bg: 'rgba(167,139,250,0.12)', label: 'Lead'              },
  INTERNAL:            { color: '#94A3B8', bg: 'rgba(148,163,184,0.10)', label: 'Internal'          },
};

// Daily booking caps enforced by the booking agent (book-appointment edge function)
// Shown here for adviser awareness only — not enforced client-side
export const DAILY_CAPS: Record<string, number> = {
  CONSULTATION:       3,
  SECOND_APPOINTMENT: 3,
  REVIEW:             2,
};

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', hour12: false });
}
function fmtFull(iso: string) {
  return new Date(iso).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function weekStart(d: Date): Date {
  const x = new Date(d);
  const dow = x.getDay();
  x.setDate(x.getDate() - (dow === 0 ? 6 : dow - 1));
  x.setHours(0,0,0,0);
  return x;
}
function isoDate(d: Date) { return d.toISOString().slice(0,10); }

const CARD: React.CSSProperties = {
  background: 'rgba(255,255,255,0.03)',
  border: '1px solid rgba(255,255,255,0.07)',
  borderRadius: 14,
  padding: '14px 16px',
};
const INPUT_S: React.CSSProperties = {
  background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 9, color: '#fff', padding: '8px 12px', fontSize: 13, outline: 'none', width: '100%',
};

const DAY_ABBR = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

export default function Calendar() {
  const [adviserId, setAdviserId]       = useState('');
  const [week, setWeek]                 = useState(weekStart(new Date()));
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [requests, setRequests]         = useState<Request[]>([]);
  const [loading, setLoading]           = useState(true);
  const [saving, setSaving]             = useState(false);
  const [activeTab, setActiveTab]       = useState<'week'|'requests'>('week');
  const [proposeModal, setProposeModal] = useState<Request | null>(null);
  const [propStart, setPropStart]       = useState('');
  const [propEnd, setPropEnd]           = useState('');
  const [copiedToken, setCopiedToken]   = useState<string | null>(null);
  const [manageModal, setManageModal]   = useState<Appointment | null>(null);
  const [manageTab, setManageTab]       = useState<'reschedule'|'postpone'|'cancel'>('reschedule');
  // reschedule
  const [rescheduleStart, setRescheduleStart] = useState('');
  const [rescheduleNote, setRescheduleNote]   = useState('');
  // postpone
  const [postponeReason, setPostponeReason]   = useState('');
  // cancel
  const [cancelCategory, setCancelCategory]   = useState('');
  const [cancelReason, setCancelReason]       = useState('');
  const [manageError, setManageError]         = useState('');

  useEffect(() => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) { setAdviserId(user.id); loadAll(user.id); }
    });
  }, []);

  useEffect(() => { if (adviserId) loadAppointments(adviserId); }, [week, adviserId]);

  async function loadAll(uid: string) {
    setLoading(true);
    await Promise.all([loadAppointments(uid), loadRequests(uid)]);
    setLoading(false);
  }

  async function loadAppointments(uid: string) {
    const from = isoDate(week);
    const to   = isoDate(addDays(week, 7));
    const { data } = await supabase.from('adviser_appointments')
      .select('id,client_name,appointment_type,start_at,end_at,status,is_referral,referral_name,booked_by,slot_id,client_confirmed_at,cancelled_at,confirm_token')
      .eq('adviser_id', uid).gte('start_at', from).lt('start_at', to).order('start_at');
    setAppointments((data as Appointment[]) || []);
  }

  async function loadRequests(uid: string) {
    const { data } = await supabase.from('appointment_requests')
      .select('id,requester_type,requester_name,appointment_type,requested_start,requested_end,is_referral,referral_name,referral_relationship,message,status,created_at,slot_id')
      .eq('adviser_id', uid).eq('status', 'PENDING').order('created_at', { ascending: false });
    setRequests((data as Request[]) || []);
  }

  async function accept(req: Request) {
    setSaving(true);
    await supabase.from('appointment_requests').update({ status: 'ACCEPTED', responded_at: new Date().toISOString() }).eq('id', req.id);
    await supabase.from('adviser_appointments').insert({
      adviser_id: adviserId,
      client_name: req.is_referral ? req.referral_name : req.requester_name,
      appointment_type: req.appointment_type,
      start_at: req.requested_start, end_at: req.requested_end,
      is_referral: req.is_referral, referral_name: req.referral_name,
      referral_relationship: req.referral_relationship,
      booked_by: req.requester_type === 'CLIENT' ? 'CLIENT' : 'AGENT',
      request_id: req.id, status: 'CONFIRMED',
      slot_id: (req as Request & { slot_id?: string | null }).slot_id ?? null,
    });
    setRequests(p => p.filter(r => r.id !== req.id));
    await loadAppointments(adviserId);
    setSaving(false);
  }

  async function decline(req: Request) {
    setSaving(true);
    await supabase.from('appointment_requests').update({ status: 'DECLINED', responded_at: new Date().toISOString() }).eq('id', req.id);
    setRequests(p => p.filter(r => r.id !== req.id));
    setSaving(false);
  }

  async function propose() {
    if (!proposeModal || !propStart || !propEnd) return;
    setSaving(true);
    await supabase.from('appointment_requests').update({
      status: 'RESCHEDULED', proposed_new_start: propStart, proposed_new_end: propEnd, responded_at: new Date().toISOString(),
    }).eq('id', proposeModal.id);
    setRequests(p => p.filter(r => r.id !== proposeModal.id));
    setProposeModal(null);
    setSaving(false);
  }

  function openManage(appt: Appointment, tab: 'reschedule'|'postpone'|'cancel' = 'reschedule') {
    setManageModal(appt);
    setManageTab(tab);
    setRescheduleStart(''); setRescheduleNote('');
    setPostponeReason('');
    setCancelCategory(''); setCancelReason('');
    setManageError('');
  }

  async function submitManage() {
    if (!manageModal) return;
    setManageError('');

    if (manageTab === 'reschedule') {
      if (!rescheduleStart) { setManageError('Please choose a new date and time.'); return; }
      const newStart = new Date(rescheduleStart);
      if (newStart <= new Date()) { setManageError('New time must be in the future.'); return; }
      setSaving(true);
      const newEnd = new Date(newStart.getTime() + 60 * 60 * 1000);
      await supabase.from('adviser_appointments').update({
        start_at: newStart.toISOString(), end_at: newEnd.toISOString(),
        status: 'RESCHEDULED', client_confirmed_at: null,
      }).eq('id', manageModal.id);
      if (manageModal.slot_id) {
        await supabase.from('appointment_slots')
          .update({ available: true, booked_for: null }).eq('id', manageModal.slot_id);
      }

    } else if (manageTab === 'postpone') {
      setSaving(true);
      await supabase.from('adviser_appointments').update({
        postponed_at: new Date().toISOString(),
        postpone_reason: postponeReason.trim() || null,
        status: 'POSTPONED', client_confirmed_at: null,
      }).eq('id', manageModal.id);
      if (manageModal.slot_id) {
        await supabase.from('appointment_slots')
          .update({ available: true, booked_for: null }).eq('id', manageModal.slot_id);
      }

    } else {
      if (!cancelCategory) { setManageError('Please select a reason category.'); return; }
      if (cancelReason.trim().length < 20) { setManageError('Please describe the reason (at least 20 characters).'); return; }
      setSaving(true);
      await supabase.from('adviser_appointments').update({
        cancelled_at: new Date().toISOString(), status: 'CANCELLED',
        cancellation_category: cancelCategory, cancellation_reason: cancelReason.trim(),
      }).eq('id', manageModal.id);
      if (manageModal.slot_id) {
        await supabase.from('appointment_slots')
          .update({ available: true, booked_for: null }).eq('id', manageModal.slot_id);
      }
    }

    setManageModal(null);
    await loadAppointments(adviserId);
    setSaving(false);
  }

  function copyConfirmLink(token: string) {
    const url = `https://aebsqfrfqovyfztmdnkw.supabase.co/functions/v1/confirm-attendance?token=${token}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 3000);
    });
  }

  async function openScrap3Calendar() {
    const { data: { session } } = await supabase.auth.getSession();
    const base = 'https://scrap3-xi.vercel.app';
    const hash = session
      ? `access_token=${session.access_token}&refresh_token=${session.refresh_token}&token_type=bearer&expires_in=3600`
      : null;
    window.open(hash ? `${base}/calendar#${hash}` : `${base}/login`, '_blank');
  }

  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const byDay: Record<string, Appointment[]> = {};
  for (const d of weekDays) {
    const k = isoDate(d);
    byDay[k] = appointments.filter(a => a.start_at.slice(0,10) === k);
  }
  const today = isoDate(new Date());

  return (
    <div className="p-5 max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-lg font-bold text-white">My Calendar</h1>
          <p className="text-xs mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>Upcoming appointments &amp; requests</p>
        </div>
        <div className="flex items-center gap-2">
          {requests.length > 0 && (
            <button onClick={() => setActiveTab('requests')}
              className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl"
              style={{ background: 'rgba(251,191,36,0.12)', color: '#FBBF24', border: '1px solid rgba(251,191,36,0.25)' }}>
              ⏳ {requests.length}
            </button>
          )}
          <button onClick={openScrap3Calendar}
            className="text-xs font-semibold px-3 py-1.5 rounded-xl flex items-center gap-1"
            style={{ background: 'rgba(52,211,153,0.10)', color: '#34D399', border: '1px solid rgba(52,211,153,0.2)' }}>
            Full Calendar ↗
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4">
        {([['week', 'This Week'], ['requests', `Requests${requests.length ? ` (${requests.length})` : ''}`]] as const).map(([t, l]) => (
          <button key={t} onClick={() => setActiveTab(t)}
            className="px-4 py-1.5 rounded-xl text-sm font-medium"
            style={activeTab === t
              ? { background: 'rgba(52,211,153,0.12)', color: '#34D399', border: '1px solid rgba(52,211,153,0.2)' }
              : { background: 'rgba(255,255,255,0.03)', color: 'rgba(255,255,255,0.35)', border: '1px solid rgba(255,255,255,0.06)' }}>
            {l}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="w-5 h-5 border-2 border-green-500 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {activeTab === 'week' && (
            <div>
              {/* Week nav */}
              <div className="flex items-center gap-2 mb-4">
                <button onClick={() => setWeek(w => addDays(w, -7))}
                  className="px-3 py-1 text-xs rounded-lg"
                  style={{ background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.5)', border: '1px solid rgba(255,255,255,0.08)' }}>← Prev</button>
                <span className="text-xs font-semibold text-white flex-1 text-center">
                  {week.toLocaleDateString('en-ZA', { day:'numeric', month:'short' })} –{' '}
                  {addDays(week,6).toLocaleDateString('en-ZA', { day:'numeric', month:'short', year:'numeric' })}
                </span>
                <button onClick={() => setWeek(w => addDays(w, 7))}
                  className="px-3 py-1 text-xs rounded-lg"
                  style={{ background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.5)', border: '1px solid rgba(255,255,255,0.08)' }}>Next →</button>
                <button onClick={() => setWeek(weekStart(new Date()))}
                  className="px-3 py-1 text-xs rounded-lg"
                  style={{ background: 'rgba(52,211,153,0.08)', color: '#34D399', border: '1px solid rgba(52,211,153,0.15)' }}>Today</button>
              </div>

              {/* Days */}
              <div className="space-y-2">
                {weekDays.map(day => {
                  const key   = isoDate(day);
                  const appts = byDay[key] || [];
                  const isToday = key === today;
                  return (
                    <div key={key} style={{
                      ...CARD,
                      borderColor: isToday ? 'rgba(52,211,153,0.25)' : 'rgba(255,255,255,0.06)',
                      background: isToday ? 'rgba(52,211,153,0.04)' : 'rgba(255,255,255,0.02)',
                    }}>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-[10px] uppercase tracking-wider font-bold"
                          style={{ color: isToday ? '#34D399' : 'rgba(255,255,255,0.3)' }}>
                          {DAY_ABBR[day.getDay()]} {day.getDate()}
                        </span>
                        {isToday && <span className="text-[9px] px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(52,211,153,0.1)', color: '#34D399' }}>Today</span>}
                        {appts.length > 0 && (
                          <span className="ml-auto text-[10px]" style={{ color: 'rgba(255,255,255,0.25)' }}>
                            {appts.filter(a => a.status !== 'CANCELLED').length} appt{appts.filter(a => a.status !== 'CANCELLED').length !== 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                      {appts.length === 0 ? (
                        <div className="text-[11px]" style={{ color: 'rgba(255,255,255,0.15)' }}>No appointments</div>
                      ) : (
                        <div className="space-y-1.5">
                          {appts.map(a => {
                            const meta = APPT_META[a.appointment_type] || APPT_META.CONSULTATION;
                            const cancelled = a.status === 'CANCELLED';
                            return (
                              <div key={a.id}
                                style={{
                                  background: cancelled ? 'rgba(71,85,105,0.08)' : meta.bg,
                                  borderLeft: `2px solid ${cancelled ? '#475569' : meta.color}`,
                                  borderRadius: 8, padding: '8px 10px',
                                  opacity: cancelled ? 0.5 : 1,
                                }}>
                                <div className="flex items-center gap-2.5">
                                  <div className="text-[11px] font-mono font-bold" style={{ color: cancelled ? '#94A3B8' : meta.color, minWidth: 44 }}>
                                    {fmtTime(a.start_at)}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <div className="text-[12px] font-semibold text-white truncate">
                                      {a.is_referral && a.referral_name ? a.referral_name : a.client_name}
                                    </div>
                                    <div className="flex flex-wrap gap-1.5 mt-0.5">
                                      <span className="text-[9px]" style={{ color: cancelled ? '#475569' : meta.color }}>
                                        {cancelled ? 'Cancelled' : meta.label}
                                      </span>
                                      {/* Confirmation status */}
                                      {!cancelled && (
                                        a.client_confirmed_at
                                          ? <span className="text-[9px] px-1.5 rounded-full" style={{ background: 'rgba(52,211,153,0.12)', color: '#34D399' }}>✓ Confirmed</span>
                                          : <span className="text-[9px] px-1.5 rounded-full" style={{ background: 'rgba(251,191,36,0.12)', color: '#FBBF24' }}>Awaiting confirmation</span>
                                      )}
                                      {a.booked_by !== 'ADVISER' && !cancelled && (
                                        <span className="text-[9px] px-1.5 rounded-full"
                                          style={{ background: 'rgba(201,169,110,0.12)', color: '#C9A96E' }}>
                                          {a.booked_by === 'CLIENT' ? 'Client booked' : 'Agent booked'}
                                        </span>
                                      )}
                                      {a.is_referral && !cancelled && (
                                        <span className="text-[9px] px-1.5 rounded-full"
                                          style={{ background: 'rgba(167,139,250,0.12)', color: '#A78BFA' }}>Referral</span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                {/* Action row: copy confirm link + manage */}
                                {!cancelled && (
                                  <div className="flex gap-1.5 mt-2">
                                    {a.confirm_token && !a.client_confirmed_at && (
                                      <button onClick={() => copyConfirmLink(a.confirm_token!)}
                                        className="text-[9px] font-semibold px-2.5 py-1 rounded-lg"
                                        style={{ background: 'rgba(251,191,36,0.08)', color: '#FBBF24', border: '1px solid rgba(251,191,36,0.15)' }}>
                                        {copiedToken === a.confirm_token ? '✓ Copied' : '📋 Confirm link'}
                                      </button>
                                    )}
                                    <button onClick={() => openManage(a, 'reschedule')}
                                      disabled={saving}
                                      className="text-[9px] font-semibold px-2.5 py-1 rounded-lg disabled:opacity-30 ml-auto"
                                      style={{ background: 'rgba(96,165,250,0.08)', color: '#60A5FA', border: '1px solid rgba(96,165,250,0.15)' }}>
                                      Manage →
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'requests' && (
            <div className="space-y-3">
              {requests.length === 0 ? (
                <div className="text-center py-16" style={{ color: 'rgba(255,255,255,0.2)' }}>
                  <div className="text-4xl mb-2">✅</div>
                  <p className="text-sm">No pending requests</p>
                </div>
              ) : requests.map(req => {
                const isRef = req.is_referral;
                return (
                  <div key={req.id} style={{ ...CARD, borderColor: 'rgba(251,191,36,0.2)' }}>
                    <div className="mb-2">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-sm font-bold text-white">
                          {isRef ? req.referral_name : req.requester_name}
                        </span>
                        {isRef && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded-full"
                            style={{ background: 'rgba(167,139,250,0.12)', color: '#A78BFA' }}>
                            via {req.requester_name}
                          </span>
                        )}
                        <span className="text-[9px] px-1.5 py-0.5 rounded-full"
                          style={{ background: 'rgba(201,169,110,0.12)', color: '#C9A96E' }}>
                          {req.requester_type}
                        </span>
                      </div>
                      <div className="text-xs" style={{ color: 'rgba(255,255,255,0.4)' }}>
                        {fmtFull(req.requested_start)} · {fmtTime(req.requested_start)} – {fmtTime(req.requested_end)}
                      </div>
                      {isRef && req.referral_relationship && (
                        <div className="text-[11px]" style={{ color: 'rgba(255,255,255,0.3)' }}>
                          Relationship: {req.referral_relationship}
                        </div>
                      )}
                      {req.message && (
                        <div className="text-[11px] italic mt-1" style={{ color: 'rgba(255,255,255,0.3)' }}>
                          "{req.message}"
                        </div>
                      )}
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      <button onClick={() => accept(req)} disabled={saving}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40"
                        style={{ background: 'rgba(52,211,153,0.12)', color: '#34D399', border: '1px solid rgba(52,211,153,0.2)' }}>
                        ✓ Accept
                      </button>
                      <button
                        onClick={() => { setProposeModal(req); setPropStart(req.requested_start.slice(0,16)); setPropEnd(req.requested_end.slice(0,16)); }}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold"
                        style={{ background: 'rgba(96,165,250,0.09)', color: '#60A5FA', border: '1px solid rgba(96,165,250,0.2)' }}>
                        📅 New Slot
                      </button>
                      <button onClick={() => decline(req)} disabled={saving}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-40"
                        style={{ background: 'rgba(239,68,68,0.07)', color: '#F87171', border: '1px solid rgba(239,68,68,0.18)' }}>
                        ✕ Decline
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ── Manage appointment modal (Reschedule / Postpone / Cancel) ── */}
      {manageModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(8px)' }}>
          <div className="w-full max-w-lg rounded-t-3xl pb-10"
            style={{ background: '#071510', border: '1px solid rgba(255,255,255,0.08)', borderBottom: 'none', padding: '24px 20px 40px' }}>

            {/* Header */}
            <div className="flex items-start justify-between mb-4">
              <div>
                <div className="font-bold text-white text-base">Manage Appointment</div>
                <div className="text-[11px] mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>
                  {manageModal.client_name} · {new Date(manageModal.start_at).toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' })}
                </div>
              </div>
              <button onClick={() => setManageModal(null)} className="w-8 h-8 flex items-center justify-center rounded-full text-lg"
                style={{ background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.4)' }}>×</button>
            </div>

            {/* Tab selector */}
            <div className="grid grid-cols-3 gap-1.5 mb-4">
              {([
                ['reschedule', '📅 Reschedule', '#60A5FA', 'rgba(96,165,250,0.12)', 'rgba(96,165,250,0.3)'],
                ['postpone',   '⏸ Postpone',   '#FBBF24', 'rgba(251,191,36,0.12)', 'rgba(251,191,36,0.3)'],
                ['cancel',     '✕ Cancel',      '#F87171', 'rgba(248,113,113,0.12)','rgba(248,113,113,0.3)'],
              ] as const).map(([tab, label, color, bg, border]) => (
                <button key={tab} onClick={() => { setManageTab(tab); setManageError(''); }}
                  className="py-2.5 rounded-2xl text-[11px] font-bold"
                  style={manageTab === tab ? { background: bg, color, border: `1px solid ${border}` }
                    : { background: 'rgba(255,255,255,0.03)', color: 'rgba(255,255,255,0.3)', border: '1px solid rgba(255,255,255,0.06)' }}>
                  {label}
                </button>
              ))}
            </div>

            {/* ── Reschedule tab ── */}
            {manageTab === 'reschedule' && (
              <div className="space-y-3">
                <div className="rounded-2xl p-3 text-xs" style={{ background: 'rgba(96,165,250,0.06)', border: '1px solid rgba(96,165,250,0.15)', color: '#93C5FD' }}>
                  Pick a new date and time. The slot will re-open and the client's confirmation is reset — resend the confirmation link after saving.
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest mb-1.5" style={{ color: '#4A6B5E' }}>New date &amp; time (SAST) *</div>
                  <input type="datetime-local" value={rescheduleStart} onChange={e => { setRescheduleStart(e.target.value); setManageError(''); }} style={INPUT_S} />
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest mb-1.5" style={{ color: '#4A6B5E' }}>Note to client (optional)</div>
                  <input type="text" value={rescheduleNote} onChange={e => setRescheduleNote(e.target.value)}
                    placeholder="e.g. Moving to a quieter slot" style={INPUT_S} />
                </div>
              </div>
            )}

            {/* ── Postpone tab ── */}
            {manageTab === 'postpone' && (
              <div className="space-y-3">
                <div className="rounded-2xl p-3 text-xs" style={{ background: 'rgba(251,191,36,0.06)', border: '1px solid rgba(251,191,36,0.15)', color: '#FDE68A' }}>
                  The appointment is deferred — no new date is set now. The slot re-opens and you follow up with the client to rebook.
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest mb-1.5" style={{ color: '#4A6B5E' }}>Reason (optional)</div>
                  <textarea value={postponeReason} onChange={e => setPostponeReason(e.target.value)}
                    placeholder="e.g. Awaiting client documents before proceeding…" rows={3}
                    className="w-full rounded-2xl px-4 py-3 text-sm text-white resize-none outline-none"
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }} />
                </div>
              </div>
            )}

            {/* ── Cancel tab ── */}
            {manageTab === 'cancel' && (
              <div className="space-y-3">
                <div className="rounded-2xl p-3 text-xs" style={{ background: 'rgba(248,113,113,0.07)', border: '1px solid rgba(248,113,113,0.2)', color: '#FCA5A5' }}>
                  ⚠️ Adviser cancellations are for emergencies or valid operational reasons only. A mandatory written reason is required.
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest mb-2" style={{ color: '#4A6B5E' }}>Reason category *</div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { value: 'EMERGENCY',          label: '🚨 Emergency',           sub: 'Personal / family emergency' },
                      { value: 'ADVISER_UNAVAILABLE', label: '🤒 Unavailable',         sub: 'Illness or travel'          },
                      { value: 'DOUBLE_BOOKING',      label: '📅 Scheduling conflict', sub: 'Double booking / overlap'   },
                      { value: 'OTHER',               label: '📝 Other',               sub: 'Describe below'             },
                    ].map(opt => (
                      <button key={opt.value} onClick={() => setCancelCategory(opt.value)}
                        className="rounded-2xl px-3 py-2.5 text-left"
                        style={{
                          background: cancelCategory === opt.value ? 'rgba(248,113,113,0.12)' : 'rgba(255,255,255,0.03)',
                          border: `1px solid ${cancelCategory === opt.value ? 'rgba(248,113,113,0.4)' : 'rgba(255,255,255,0.07)'}`,
                        }}>
                        <div className="text-[12px] font-semibold text-white">{opt.label}</div>
                        <div className="text-[9px] mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>{opt.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-widest mb-1.5" style={{ color: '#4A6B5E' }}>
                    Written reason * <span style={{ color: 'rgba(255,255,255,0.2)', fontWeight: 400 }}>(min 20 chars)</span>
                  </div>
                  <textarea value={cancelReason} onChange={e => { setCancelReason(e.target.value); setManageError(''); }}
                    placeholder="Describe the reason for cancellation…" rows={3}
                    className="w-full rounded-2xl px-4 py-3 text-sm text-white resize-none outline-none"
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }} />
                  <div className="text-[10px] mt-1 text-right" style={{ color: cancelReason.length >= 20 ? '#34D399' : 'rgba(255,255,255,0.2)' }}>
                    {cancelReason.length} / 20 min
                  </div>
                </div>
              </div>
            )}

            {manageError && <p className="text-[11px] mt-3" style={{ color: '#F87171' }}>{manageError}</p>}

            <button onClick={submitManage} disabled={saving}
              className="mt-4 w-full py-3.5 rounded-2xl font-bold text-sm disabled:opacity-40"
              style={{
                background: manageTab === 'reschedule' ? 'rgba(96,165,250,0.15)' : manageTab === 'postpone' ? 'rgba(251,191,36,0.15)' : 'rgba(248,113,113,0.15)',
                color:      manageTab === 'reschedule' ? '#60A5FA' : manageTab === 'postpone' ? '#FBBF24' : '#F87171',
                border:     manageTab === 'reschedule' ? '1px solid rgba(96,165,250,0.3)' : manageTab === 'postpone' ? '1px solid rgba(251,191,36,0.3)' : '1px solid rgba(248,113,113,0.3)',
              }}>
              {saving ? 'Saving…' : manageTab === 'reschedule' ? 'Confirm Reschedule' : manageTab === 'postpone' ? 'Confirm Postpone' : 'Confirm Cancellation'}
            </button>
          </div>
        </div>
      )}

      {/* Propose modal */}
      {proposeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.75)' }}>
          <div style={{ ...CARD, maxWidth: 380, width: '90%' }}>
            <h3 className="text-sm font-bold text-white mb-3">Propose New Slot</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs mb-1 block" style={{ color: 'rgba(255,255,255,0.4)' }}>New start</label>
                <input type="datetime-local" value={propStart} onChange={e => setPropStart(e.target.value)} style={INPUT_S} />
              </div>
              <div>
                <label className="text-xs mb-1 block" style={{ color: 'rgba(255,255,255,0.4)' }}>New end</label>
                <input type="datetime-local" value={propEnd} onChange={e => setPropEnd(e.target.value)} style={INPUT_S} />
              </div>
            </div>
            <div className="flex gap-2 mt-4">
              <button onClick={propose} disabled={!propStart || !propEnd || saving}
                className="flex-1 py-2 rounded-xl text-sm font-semibold disabled:opacity-40"
                style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
                {saving ? 'Sending…' : 'Send'}
              </button>
              <button onClick={() => setProposeModal(null)} style={{ ...INPUT_S, width: 'auto', padding: '8px 16px', cursor: 'pointer' }}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
