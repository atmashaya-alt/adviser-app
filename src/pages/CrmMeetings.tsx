import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type Meeting = {
  id: string; client_sa_id: string; title: string; scheduled_at: string;
  duration_minutes: number; notes?: string; ai_summary?: string;
  action_points: string[]; status: 'scheduled' | 'completed' | 'cancelled';
  client_name?: string;
};

type Client = { sa_id_number: string; full_name: string };

const STATUS_COLOR = { scheduled: '#60A5FA', completed: '#34D399', cancelled: '#6B7280' };

const EMPTY = {
  client_sa_id: '', title: '', scheduled_at: '', duration_minutes: 60,
  notes: '', action_points_raw: '',
};

export default function CrmMeetings() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [clients,  setClients]  = useState<Client[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form,     setForm]     = useState(EMPTY);
  const [saving,   setSaving]   = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    const [mRes, cRes] = await Promise.all([
      supabase.from('crm_meetings').select('*').eq('adviser_id', user.id)
        .order('scheduled_at', { ascending: false }).limit(50),
      supabase.from('clients').select('sa_id_number,full_name').order('full_name').limit(500),
    ]);
    const clientMap: Record<string, string> = {};
    (cRes.data || []).forEach((c: Client) => { clientMap[c.sa_id_number] = c.full_name; });
    setMeetings((mRes.data || []).map((m: Meeting) => ({ ...m, client_name: clientMap[m.client_sa_id] })));
    setClients((cRes.data as Client[]) || []);
    setLoading(false);
  }

  async function logMeeting() {
    if (!form.title.trim() || !form.scheduled_at) return;
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    await supabase.from('crm_meetings').insert({
      client_sa_id:     form.client_sa_id || null,
      adviser_id:       user.id,
      title:            form.title,
      scheduled_at:     form.scheduled_at,
      duration_minutes: form.duration_minutes,
      notes:            form.notes || null,
      action_points:    form.action_points_raw.split('\n').map(s => s.trim()).filter(Boolean),
      status:           'completed',
    });
    setSaving(false);
    setShowForm(false);
    setForm(EMPTY);
    load();
  }

  async function updateStatus(id: string, status: Meeting['status']) {
    await supabase.from('crm_meetings').update({ status }).eq('id', id);
    setMeetings(ms => ms.map(m => m.id === id ? { ...m, status } : m));
  }

  if (loading) return (
    <div className="px-4 pt-4 max-w-lg mx-auto space-y-3">
      {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-16 card animate-pulse" />)}
    </div>
  );

  const upcoming = meetings.filter(m => m.status === 'scheduled' && new Date(m.scheduled_at) >= new Date());
  const past     = meetings.filter(m => m.status !== 'scheduled' || new Date(m.scheduled_at) < new Date());

  return (
    <div className="px-4 pt-4 pb-6 max-w-lg mx-auto">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-white font-bold text-lg">Meetings</h2>
          <p className="text-[#4A6B5E] text-xs">Client meeting log</p>
        </div>
        <button onClick={() => setShowForm(true)}
          className="text-xs px-3 py-1.5 bg-[#059669] text-white rounded-lg font-semibold hover:bg-[#047857] transition-colors">
          + Log Meeting
        </button>
      </div>

      {upcoming.length > 0 && (
        <div className="mb-5">
          <div className="label mb-3">Upcoming</div>
          <div className="space-y-2">
            {upcoming.map(m => <MeetingCard key={m.id} m={m} onStatus={updateStatus} expanded={expanded} setExpanded={setExpanded} navigate={navigate} />)}
          </div>
        </div>
      )}

      {past.length > 0 && (
        <div>
          <div className="label mb-3">Past</div>
          <div className="space-y-2">
            {past.map(m => <MeetingCard key={m.id} m={m} onStatus={updateStatus} expanded={expanded} setExpanded={setExpanded} navigate={navigate} />)}
          </div>
        </div>
      )}

      {meetings.length === 0 && (
        <div className="card p-10 text-center">
          <div className="text-3xl mb-2">📅</div>
          <div className="text-[#4A6B5E] text-sm">No meetings logged yet</div>
        </div>
      )}

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.6)' }}>
          <div className="w-full max-w-lg bg-[#111E18] border-t border-[#2D4A3E] rounded-t-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-4 border-b border-[#2D4A3E] flex items-center justify-between">
              <span className="text-white font-semibold text-sm">Log Meeting</span>
              <button onClick={() => { setShowForm(false); setForm(EMPTY); }} className="text-[#4A6B5E] hover:text-white text-xl">×</button>
            </div>
            <div className="p-4 space-y-3">
              <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}
                className="w-full bg-[#1A2E26] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none focus:border-[#059669]"
                placeholder="Meeting title…" />
              <select value={form.client_sa_id} onChange={e => setForm({ ...form, client_sa_id: e.target.value })}
                className="w-full bg-[#1A2E26] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none">
                <option value="">No client linked</option>
                {clients.map(c => <option key={c.sa_id_number} value={c.sa_id_number}>{c.full_name} · {c.sa_id_number}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="datetime-local" value={form.scheduled_at} onChange={e => setForm({ ...form, scheduled_at: e.target.value })}
                  className="bg-[#1A2E26] border border-[#2D4A3E] text-white text-xs px-2 py-2 rounded-xl focus:outline-none" />
                <input type="number" value={form.duration_minutes} onChange={e => setForm({ ...form, duration_minutes: Number(e.target.value) })}
                  className="bg-[#1A2E26] border border-[#2D4A3E] text-white text-xs px-2 py-2 rounded-xl focus:outline-none" placeholder="Duration (min)" />
              </div>
              <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2}
                className="w-full bg-[#1A2E26] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none resize-none"
                placeholder="Notes…" />
              <textarea value={form.action_points_raw} onChange={e => setForm({ ...form, action_points_raw: e.target.value })} rows={2}
                className="w-full bg-[#1A2E26] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none resize-none"
                placeholder="Action points (one per line)…" />
            </div>
            <div className="p-4 border-t border-[#2D4A3E] flex gap-2">
              <button onClick={() => { setShowForm(false); setForm(EMPTY); }}
                className="flex-1 py-2.5 text-sm border border-[#2D4A3E] rounded-xl text-[#4A6B5E]">Cancel</button>
              <button onClick={logMeeting} disabled={saving || !form.title.trim() || !form.scheduled_at}
                className="flex-1 py-2.5 text-sm font-semibold bg-[#059669] text-white rounded-xl disabled:opacity-40">
                {saving ? 'Saving…' : 'Log Meeting'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MeetingCard({ m, onStatus, expanded, setExpanded, navigate }: {
  m: Meeting; onStatus: (id: string, s: Meeting['status']) => void;
  expanded: string | null; setExpanded: (id: string | null) => void;
  navigate: ReturnType<typeof useNavigate>;
}) {
  const col = STATUS_COLOR[m.status];
  const isExp = expanded === m.id;
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-2 p-3 cursor-pointer" onClick={() => setExpanded(isExp ? null : m.id)}>
        <div className="flex-1 min-w-0">
          <div className="text-white text-sm font-medium">{m.title}</div>
          <div className="flex gap-2 mt-0.5">
            {m.client_sa_id && (
              <button onClick={e => { e.stopPropagation(); navigate(`/clients/${m.client_sa_id}`); }}
                className="text-[10px] text-[#60A5FA] hover:underline">
                {m.client_name || m.client_sa_id}
              </button>
            )}
            <span className="text-[10px] text-[#4A6B5E]">
              {new Date(m.scheduled_at).toLocaleDateString('en-ZA')} · {m.duration_minutes}min
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
            style={{ color: col, background: col + '22', border: `1px solid ${col}40` }}>
            {m.status}
          </span>
          {m.status === 'scheduled' && (
            <button onClick={e => { e.stopPropagation(); onStatus(m.id, 'completed'); }}
              className="text-[10px] px-1.5 py-0.5 rounded text-[#34D399]/80 border border-[#34D399]/20">
              Done
            </button>
          )}
        </div>
      </div>
      {isExp && (m.notes || m.action_points.length > 0) && (
        <div className="px-3 pb-3 border-t border-[#2D4A3E] pt-2 space-y-2">
          {m.notes && <p className="text-white/60 text-xs leading-relaxed">{m.notes}</p>}
          {m.action_points.length > 0 && (
            <ul className="space-y-1">
              {m.action_points.map((ap, i) => (
                <li key={i} className="flex items-start gap-1.5 text-xs text-white/55">
                  <span className="text-[#34D399] flex-shrink-0">→</span>{ap}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
