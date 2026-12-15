import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

type ContactRequest = {
  id: string;
  message: string | null;
  channel: string;
  status: 'unread' | 'read';
  created_at: string;
};

type Insight = {
  id: string;
  pillar: string | null;
  title: string;
  content: string;
  cta_type: string;
  created_at: string;
  acknowledged_at: string | null;
};

const PILLAR_OPTIONS = [
  { key: 'LC',     label: 'Life Cover' },
  { key: 'DD',     label: 'Disability' },
  { key: 'EF',     label: 'Emergency Fund' },
  { key: 'RET',    label: 'Retirement' },
  { key: 'STI',    label: 'Short-term' },
  { key: 'HEALTH', label: 'Health' },
  { key: 'INV',    label: 'Investment' },
  { key: 'TAX',    label: 'Tax' },
  { key: 'ESTATE', label: 'Estate / Wills' },
  { key: 'GENERAL',label: 'General' },
];

const PILLAR_COLOR: Record<string, string> = {
  LC: '#059669', DD: '#7C3AED', EF: '#0891B2', RET: '#D97706',
  STI: '#2563EB', HEALTH: '#DC2626', INV: '#B45309', TAX: '#6366F1',
  ESTATE: '#78350F', GENERAL: '#4A6B5E',
};

const EMPTY_INSIGHT = { pillar: 'GENERAL', title: '', content: '', cta_type: 'acknowledge' };

export default function CommsTab({ clientSaId, clientId }: { clientSaId: string; clientId: string }) {
  const [messages,  setMessages]  = useState<ContactRequest[]>([]);
  const [insights,  setInsights]  = useState<Insight[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [showForm,  setShowForm]  = useState(false);
  const [form,      setForm]      = useState(EMPTY_INSIGHT);
  const [saving,    setSaving]    = useState(false);

  useEffect(() => { load(); }, [clientSaId]);

  async function load() {
    setLoading(true);
    const [msgRes, insRes] = await Promise.all([
      supabase.from('contact_requests')
        .select('id,message,channel,status,created_at')
        .eq('client_sa_id', clientSaId)
        .order('created_at', { ascending: false }),
      supabase.from('client_insights')
        .select('id,pillar,title,content,cta_type,created_at,acknowledged_at')
        .eq('client_sa_id', clientSaId)
        .order('created_at', { ascending: false }),
    ]);
    setMessages((msgRes.data as ContactRequest[]) || []);
    setInsights((insRes.data as Insight[]) || []);

    // mark all unread messages as read now that adviser has seen this tab
    const unreadIds = ((msgRes.data as ContactRequest[]) || [])
      .filter(m => m.status === 'unread').map(m => m.id);
    if (unreadIds.length > 0) {
      await supabase.from('contact_requests').update({ status: 'read' }).in('id', unreadIds);
    }
    setLoading(false);
  }

  async function sendInsight() {
    if (!form.title.trim() || !form.content.trim()) return;
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    await supabase.from('client_insights').insert({
      adviser_id: user?.id,
      client_sa_id: clientSaId,
      pillar: form.pillar,
      title: form.title,
      content: form.content,
      cta_type: form.cta_type,
    });
    setSaving(false);
    setShowForm(false);
    setForm(EMPTY_INSIGHT);
    load();
  }

  if (loading) return (
    <div className="space-y-2">
      {[1,2,3].map(i => <div key={i} className="h-14 card animate-pulse" />)}
    </div>
  );

  const unreadCount = messages.filter(m => m.status === 'unread').length;

  return (
    <div className="space-y-5">

      {/* ── Messages from client ──────────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <span className="label">Messages from Client</span>
            {unreadCount > 0 && (
              <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full"
                style={{ background: '#EF4444', color: '#fff' }}>{unreadCount} new</span>
            )}
          </div>
        </div>

        {messages.length === 0 ? (
          <div className="card p-5 text-center text-[#4A6B5E] text-sm">No messages yet</div>
        ) : (
          <div className="space-y-2">
            {messages.map(msg => (
              <div key={msg.id}
                className="card p-3"
                style={{ borderLeft: `3px solid ${msg.status === 'unread' ? '#EF4444' : '#2D4A3E'}` }}>
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className="text-[10px] font-bold uppercase tracking-wide"
                    style={{ color: msg.channel === 'whatsapp' ? '#25D366' : '#4A6B5E' }}>
                    {msg.channel === 'whatsapp' ? '💬 WhatsApp' : '📨 Portal'}
                  </span>
                  <span className="text-[10px] text-[#4A6B5E] flex-shrink-0">
                    {new Date(msg.created_at).toLocaleDateString('en-ZA', { day: '2-digit', month: 'short' })}{' '}
                    {new Date(msg.created_at).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-sm text-white leading-snug">{msg.message || <span className="italic text-[#4A6B5E]">No message text</span>}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Insights sent to client ───────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="label">Insights Sent to Client</span>
          <button
            onClick={() => setShowForm(s => !s)}
            className="text-xs font-semibold px-3 py-1 bg-[#059669] text-white rounded-lg hover:bg-[#047857]">
            + Send Insight
          </button>
        </div>

        {showForm && (
          <div className="card p-3 mb-3 space-y-2">
            <div className="text-xs font-semibold text-white/70">New Insight for Client</div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={form.pillar}
                onChange={e => setForm({ ...form, pillar: e.target.value })}
                className="bg-[#111E18] border border-[#2D4A3E] text-white text-xs px-2 py-1.5 rounded-xl focus:outline-none col-span-1">
                {PILLAR_OPTIONS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
              </select>
              <select
                value={form.cta_type}
                onChange={e => setForm({ ...form, cta_type: e.target.value })}
                className="bg-[#111E18] border border-[#2D4A3E] text-white text-xs px-2 py-1.5 rounded-xl focus:outline-none">
                <option value="acknowledge">Acknowledge</option>
                <option value="book_call">Book a Call</option>
              </select>
            </div>

            <input
              value={form.title}
              onChange={e => setForm({ ...form, title: e.target.value })}
              placeholder="Insight title *"
              className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none"
            />
            <textarea
              value={form.content}
              onChange={e => setForm({ ...form, content: e.target.value })}
              rows={3}
              placeholder="Your insight message to the client…"
              className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-xs px-3 py-2 rounded-xl focus:outline-none resize-none"
            />
            <div className="flex gap-2 justify-end">
              <button onClick={() => { setShowForm(false); setForm(EMPTY_INSIGHT); }}
                className="text-xs text-[#4A6B5E] border border-[#2D4A3E] rounded-lg px-3 py-1.5">Cancel</button>
              <button
                onClick={sendInsight}
                disabled={saving || !form.title.trim() || !form.content.trim()}
                className="text-xs bg-[#059669] text-white rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40">
                {saving ? 'Sending…' : 'Send to Client'}
              </button>
            </div>
          </div>
        )}

        {insights.length === 0 && !showForm ? (
          <div className="card p-5 text-center text-[#4A6B5E] text-sm">No insights sent yet</div>
        ) : (
          <div className="space-y-2">
            {insights.map(ins => {
              const col = PILLAR_COLOR[ins.pillar || 'GENERAL'] || '#4A6B5E';
              return (
                <div key={ins.id} className="card p-3">
                  <div className="flex items-start gap-2.5">
                    <div className="w-1 h-full rounded-full flex-shrink-0 self-stretch" style={{ background: col, minHeight: 36 }} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                        <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded"
                          style={{ background: `${col}18`, color: col }}>
                          {PILLAR_OPTIONS.find(p => p.key === ins.pillar)?.label || ins.pillar}
                        </span>
                        {ins.acknowledged_at ? (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                            style={{ background: '#05966918', color: '#34D399' }}>✓ Acknowledged</span>
                        ) : (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                            style={{ background: '#FBBF2415', color: '#FBBF24' }}>Pending</span>
                        )}
                        <span className="text-[10px] text-[#4A6B5E] ml-auto flex-shrink-0">
                          {new Date(ins.created_at).toLocaleDateString('en-ZA', { day: '2-digit', month: 'short' })}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-white mb-0.5">{ins.title}</div>
                      <p className="text-xs text-white/50 leading-snug">{ins.content}</p>
                      {ins.cta_type === 'book_call' && (
                        <span className="text-[9px] font-semibold mt-1 inline-block" style={{ color: '#60A5FA' }}>CTA: Book a Call</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

    </div>
  );
}
