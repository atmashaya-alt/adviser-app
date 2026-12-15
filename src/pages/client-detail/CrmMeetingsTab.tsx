import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

type Meeting = {
  id: string;
  title: string;
  scheduled_at: string;
  duration_minutes: number;
  notes?: string;
  action_points: string[];
  status: 'scheduled' | 'completed' | 'cancelled';
};

const STATUS_COLOR = { scheduled: '#60A5FA', completed: '#34D399', cancelled: '#6B7280' };

const EMPTY = { title: '', scheduled_at: '', duration_minutes: 60, notes: '', action_points_raw: '' };

export default function CrmMeetingsTab({ saId }: { saId: string }) {
  const [meetings, setMeetings]  = useState<Meeting[]>([]);
  const [loading,  setLoading]   = useState(true);
  const [showForm, setShowForm]  = useState(false);
  const [form,     setForm]      = useState(EMPTY);
  const [saving,   setSaving]    = useState(false);
  const [expanded, setExpanded]  = useState<string | null>(null);

  useEffect(() => { load(); }, [saId]);

  async function load() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    const { data } = await supabase.from('crm_meetings').select('*')
      .eq('client_sa_id', saId).eq('adviser_id', user.id)
      .order('scheduled_at', { ascending: false });
    setMeetings((data as Meeting[]) || []);
    setLoading(false);
  }

  async function logMeeting() {
    if (!form.title.trim() || !form.scheduled_at) return;
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    await supabase.from('crm_meetings').insert({
      client_sa_id: saId, adviser_id: user.id,
      title: form.title, scheduled_at: form.scheduled_at,
      duration_minutes: form.duration_minutes, notes: form.notes || null,
      action_points: form.action_points_raw.split('\n').map(s => s.trim()).filter(Boolean),
      status: 'completed',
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

  if (loading) return <div className="space-y-2">{Array.from({ length: 2 }).map((_, i) => <div key={i} className="h-10 card animate-pulse" />)}</div>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="label">Meetings</span>
        <button onClick={() => setShowForm(s => !s)}
          className="text-xs px-3 py-1 bg-[#059669] text-white rounded-lg font-semibold hover:bg-[#047857]">
          + Log
        </button>
      </div>

      {showForm && (
        <div className="card p-3 space-y-2">
          <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}
            className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none"
            placeholder="Meeting title…" autoFocus />
          <div className="grid grid-cols-2 gap-2">
            <input type="datetime-local" value={form.scheduled_at} onChange={e => setForm({ ...form, scheduled_at: e.target.value })}
              className="bg-[#111E18] border border-[#2D4A3E] text-white text-xs px-2 py-1.5 rounded-lg focus:outline-none" />
            <input type="number" value={form.duration_minutes} onChange={e => setForm({ ...form, duration_minutes: Number(e.target.value) })}
              placeholder="Duration (min)"
              className="bg-[#111E18] border border-[#2D4A3E] text-white text-xs px-2 py-1.5 rounded-lg focus:outline-none" />
          </div>
          <textarea value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} rows={2}
            placeholder="Notes…"
            className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-xs px-3 py-2 rounded-xl focus:outline-none resize-none" />
          <textarea value={form.action_points_raw} onChange={e => setForm({ ...form, action_points_raw: e.target.value })} rows={2}
            placeholder="Action points (one per line)…"
            className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-xs px-3 py-2 rounded-xl focus:outline-none resize-none" />
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowForm(false)} className="text-xs text-[#4A6B5E] border border-[#2D4A3E] rounded-lg px-3 py-1.5">Cancel</button>
            <button onClick={logMeeting} disabled={saving || !form.title.trim() || !form.scheduled_at}
              className="text-xs bg-[#059669] text-white rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40">
              {saving ? '…' : 'Log'}
            </button>
          </div>
        </div>
      )}

      {meetings.length === 0 && !showForm && (
        <div className="card p-6 text-center text-[#4A6B5E] text-sm">No meetings logged</div>
      )}

      {meetings.map(m => {
        const col = STATUS_COLOR[m.status];
        const isExp = expanded === m.id;
        return (
          <div key={m.id} className="card overflow-hidden">
            <div className="flex items-center gap-2 p-3 cursor-pointer" onClick={() => setExpanded(isExp ? null : m.id)}>
              <div className="flex-1 min-w-0">
                <div className="text-white text-sm font-medium">{m.title}</div>
                <div className="text-[#4A6B5E] text-[10px] mt-0.5">
                  {new Date(m.scheduled_at).toLocaleDateString('en-ZA')} · {m.duration_minutes}min
                </div>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                  style={{ color: col, background: col + '22', border: `1px solid ${col}40` }}>
                  {m.status}
                </span>
                {m.status === 'scheduled' && (
                  <button onClick={e => { e.stopPropagation(); updateStatus(m.id, 'completed'); }}
                    className="text-[10px] px-1.5 py-0.5 rounded text-[#34D399]/80 border border-[#34D399]/20">
                    Done
                  </button>
                )}
              </div>
            </div>
            {isExp && (m.notes || m.action_points.length > 0) && (
              <div className="px-3 pb-3 border-t border-[#2D4A3E] pt-2 space-y-2">
                {m.notes && <p className="text-white/60 text-xs">{m.notes}</p>}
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
      })}
    </div>
  );
}
