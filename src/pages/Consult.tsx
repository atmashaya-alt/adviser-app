import { useEffect, useState, useRef } from 'react';
import { supabase } from '../lib/supabase';

type Consultation = {
  id: string;
  title: string;
  nature: string;
  status: string;
  created_at: string;
  initiated_by: string;
};

type Participant = {
  id: string;
  display_name: string;
  role: string;
  opted_out_of_citation: boolean;
  joined_at: string;
};

type Message = {
  id: string;
  author_id: string;
  author_display_name: string;
  body: string;
  is_resolution: boolean;
  created_at: string;
};

const NATURES: Record<string, { label: string; color: string }> = {
  TAX:                { label: 'Tax Planning',        color: '#C9A96E' },
  INVESTMENTS:        { label: 'Investments',         color: '#2563EB' },
  RISK:               { label: 'Risk / Protection',   color: '#059669' },
  SHORT_TERM:         { label: 'Short-term Insurance',color: '#0891B2' },
  BUSINESS_ASSURANCE: { label: 'Business Assurance',  color: '#7C3AED' },
  HEALTH_INSURANCE:   { label: 'Health Insurance',    color: '#D97706' },
  MEDICAL_AID:        { label: 'Medical Aid',         color: '#EC4899' },
  GROUP_BENEFITS:     { label: 'Group Benefits',      color: '#10B981' },
  UNDERWRITING:       { label: 'Underwriting',        color: '#EF4444' },
  SERVICING:          { label: 'Servicing',           color: '#64748B' },
  CLAIMS:             { label: 'Claims',              color: '#F97316' },
};

const ROLES = ['SPECIALIST', 'BACK_OFFICE', 'PEER_ADVISER'];

function NatureBadge({ nature }: { nature: string }) {
  const n = NATURES[nature] || { label: nature, color: '#4A6B5E' };
  return (
    <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
      style={{ background: n.color + '25', color: n.color }}>
      {n.label}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const color = status === 'OPEN' ? '#34D399' : status === 'RESOLVED' ? '#C9A96E' : '#4A6B5E';
  return (
    <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
      style={{ background: color + '20', color }}>
      {status}
    </span>
  );
}

export default function Consult() {
  const [loading, setLoading]               = useState(true);
  const [consultations, setConsultations]   = useState<Consultation[]>([]);
  const [selected, setSelected]             = useState<Consultation | null>(null);
  const [messages, setMessages]             = useState<Message[]>([]);
  const [participants, setParticipants]     = useState<Participant[]>([]);
  const [currentUser, setCurrentUser]       = useState<{ id: string; displayName: string } | null>(null);
  const [filter, setFilter]                 = useState<'OPEN' | 'RESOLVED' | 'ALL'>('OPEN');

  const [showNew, setShowNew]       = useState(false);
  const [newTitle, setNewTitle]     = useState('');
  const [newNature, setNewNature]   = useState('RISK');
  const [creating, setCreating]     = useState(false);

  const [showAddParticipant, setShowAddParticipant] = useState(false);
  const [pName, setPName]   = useState('');
  const [pRole, setPRole]   = useState('SPECIALIST');
  const [addingP, setAddingP] = useState(false);

  const [msgBody, setMsgBody]                 = useState('');
  const [msgIsResolution, setMsgIsResolution] = useState(false);
  const [postingMsg, setPostingMsg]           = useState(false);

  const msgEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: profile } = await supabase
        .from('adviser_profiles')
        .select('display_name')
        .eq('user_id', user.id)
        .maybeSingle();

      setCurrentUser({ id: user.id, displayName: profile?.display_name || user.email || 'Me' });

      const { data: consultData } = await supabase
        .from('consultations')
        .select('*')
        .eq('initiated_by', user.id)
        .order('created_at', { ascending: false });

      setConsultations((consultData as Consultation[]) || []);
      setLoading(false);
    }
    load();
  }, []);

  async function openConsultation(c: Consultation) {
    setSelected(c);
    const [{ data: msgs }, { data: parts }] = await Promise.all([
      supabase.from('consultation_messages').select('*').eq('consultation_id', c.id).order('created_at'),
      supabase.from('consultation_participants').select('*').eq('consultation_id', c.id).order('joined_at'),
    ]);
    setMessages((msgs as Message[]) || []);
    setParticipants((parts as Participant[]) || []);
    setTimeout(() => msgEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 150);
  }

  async function createConsultation() {
    if (!newTitle.trim() || !currentUser) return;
    setCreating(true);
    const { data } = await supabase.from('consultations').insert({
      title: newTitle.trim(),
      nature: newNature,
      initiated_by: currentUser.id,
    }).select().single();
    if (data) {
      const newC = data as Consultation;
      setConsultations(prev => [newC, ...prev]);
      setShowNew(false);
      setNewTitle(''); setNewNature('RISK');
      openConsultation(newC);
    }
    setCreating(false);
  }

  async function addParticipant() {
    if (!pName.trim() || !selected) return;
    setAddingP(true);
    const { data } = await supabase.from('consultation_participants').insert({
      consultation_id: selected.id,
      display_name: pName.trim(),
      role: pRole,
      added_by: currentUser?.id,
    }).select().single();
    if (data) {
      setParticipants(prev => [...prev, data as Participant]);
      setPName(''); setPRole('SPECIALIST');
      setShowAddParticipant(false);
    }
    setAddingP(false);
  }

  async function toggleOptOut(pid: string, current: boolean) {
    await supabase.from('consultation_participants')
      .update({ opted_out_of_citation: !current })
      .eq('id', pid);
    setParticipants(prev => prev.map(p => p.id === pid ? { ...p, opted_out_of_citation: !current } : p));
  }

  async function postMessage() {
    if (!msgBody.trim() || !selected || !currentUser) return;
    setPostingMsg(true);
    const { data } = await supabase.from('consultation_messages').insert({
      consultation_id: selected.id,
      author_id: currentUser.id,
      author_display_name: currentUser.displayName,
      body: msgBody.trim(),
      is_resolution: msgIsResolution,
    }).select().single();
    if (data) {
      setMessages(prev => [...prev, data as Message]);
      setMsgBody(''); setMsgIsResolution(false);
      setTimeout(() => msgEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    }
    setPostingMsg(false);
  }

  async function resolveConsultation() {
    if (!selected) return;
    await supabase.from('consultations')
      .update({ status: 'RESOLVED', updated_at: new Date().toISOString() })
      .eq('id', selected.id);
    const updated = { ...selected, status: 'RESOLVED' };
    setSelected(updated);
    setConsultations(prev => prev.map(c => c.id === selected.id ? updated : c));
  }

  const fmt = (iso: string) =>
    new Date(iso).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });

  const filtered = consultations.filter(c => filter === 'ALL' || c.status === filter);

  // ── Thread View ────────────────────────────────────────────────────────────
  if (selected) {
    return (
      <div className="px-4 pt-4 pb-6 max-w-lg mx-auto">

        {/* Back + header */}
        <div className="flex items-start gap-3 mb-4">
          <button onClick={() => setSelected(null)}
            className="text-[#4A6B5E] hover:text-white text-sm mt-0.5 transition-colors flex-shrink-0">
            ←
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1.5">
              <NatureBadge nature={selected.nature} />
              <StatusBadge status={selected.status} />
            </div>
            <h2 className="text-white font-bold text-base leading-snug">{selected.title}</h2>
            <div className="text-[#4A6B5E] text-[10px] mt-0.5">{fmtDate(selected.created_at)}</div>
          </div>
        </div>

        {/* Participants */}
        <div className="card p-4 mb-3">
          <div className="flex items-center justify-between mb-2">
            <div className="label">Participants</div>
            <button onClick={() => setShowAddParticipant(s => !s)}
              className="text-[10px] text-[#34D399] border border-[#059669]/30 px-2.5 py-0.5 rounded-full hover:bg-[#05966920] transition-colors">
              + Add Specialist
            </button>
          </div>

          {/* Initiator row */}
          <div className="flex items-center justify-between py-2 border-b border-[#2D4A3E]">
            <div className="flex items-center gap-2">
              <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-full"
                style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399' }}>
                ADVISER
              </span>
              <span className="text-xs text-white">{currentUser?.displayName}</span>
            </div>
            <span className="text-[9px] text-[#4A6B5E]">Initiated · all responsibility</span>
          </div>

          {/* Specialists / back office */}
          {participants.map(p => (
            <div key={p.id} className="flex items-center justify-between py-2 border-b border-[#2D4A3E] last:border-0">
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-full flex-shrink-0"
                  style={{ background: 'rgba(124,58,237,0.15)', color: '#A78BFA' }}>
                  {p.role === 'BACK_OFFICE' ? 'BACK OFFICE' : p.role === 'PEER_ADVISER' ? 'PEER ADVISER' : 'SPECIALIST'}
                </span>
                <span className="text-xs text-white truncate">{p.display_name}</span>
                {p.opted_out_of_citation && (
                  <span className="text-[8px] text-[#F59E0B] flex-shrink-0 ml-1">opted out</span>
                )}
              </div>
              <button onClick={() => toggleOptOut(p.id, p.opted_out_of_citation)}
                className="text-[9px] flex-shrink-0 ml-2 transition-colors"
                style={{ color: p.opted_out_of_citation ? '#F59E0B' : '#4A6B5E' }}>
                {p.opted_out_of_citation ? '🚫 cited' : '✓ cite'}
              </button>
            </div>
          ))}

          {participants.length === 0 && !showAddParticipant && (
            <div className="text-[#4A6B5E] text-[10px] italic py-2">
              No back office or specialist participants yet. Add colleagues who contributed to this consultation.
            </div>
          )}

          {showAddParticipant && (
            <div className="mt-3 pt-3 border-t border-[#2D4A3E] space-y-2">
              <input type="text" value={pName} onChange={e => setPName(e.target.value)}
                placeholder="Name & designation (e.g. Thabo Nkosi, Tax Consultant)"
                className="w-full bg-[#0A1A12] border border-[#2D4A3E] rounded-xl px-3 py-2 text-xs text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669]" />
              <select value={pRole} onChange={e => setPRole(e.target.value)}
                className="w-full bg-[#0A1A12] border border-[#2D4A3E] rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-[#059669]">
                <option value="SPECIALIST">Specialist</option>
                <option value="BACK_OFFICE">Back Office</option>
                <option value="PEER_ADVISER">Peer Adviser</option>
              </select>
              <div className="flex gap-2">
                <button onClick={() => setShowAddParticipant(false)}
                  className="flex-1 py-2 rounded-xl text-xs text-[#4A6B5E] border border-[#2D4A3E] hover:text-white transition-colors">
                  Cancel
                </button>
                <button onClick={addParticipant} disabled={!pName.trim() || addingP}
                  className="flex-1 py-2 bg-[#059669] rounded-xl text-xs font-bold text-white disabled:opacity-40 hover:bg-[#047857] transition-colors">
                  {addingP ? 'Adding…' : 'Add'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Audit notice */}
        <div className="rounded-xl px-3 py-3 mb-3"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
          <p className="text-[9px] leading-relaxed font-semibold" style={{ color: 'rgba(255,255,255,0.28)' }}>
            The Counsel Room is for adviser-to-back-office and adviser-to-specialist consultation only. Clients are not party to this conversation. All consultation activity is logged in the adviser audit trail.
          </p>
          <p className="text-[9px] leading-relaxed mt-1" style={{ color: 'rgba(255,255,255,0.16)' }}>
            Specialist input recorded here may be referenced in your Record of Advice. All responsibility for the advice given to the client remains with you as the appointed adviser. Participants who opt out of citation will not be named in any disclosures unless you choose to override this.
          </p>
        </div>

        {/* Message thread */}
        <div className="card p-4 mb-3">
          <div className="label mb-3">Thread</div>
          {messages.length === 0 ? (
            <div className="text-[#4A6B5E] text-xs italic">No notes yet — start documenting the consultation below</div>
          ) : (
            <div className="space-y-3">
              {messages.map(m => (
                <div key={m.id} className="rounded-xl p-3"
                  style={{
                    background: m.is_resolution ? 'rgba(5,150,105,0.08)' : 'rgba(255,255,255,0.03)',
                    border: m.is_resolution ? '1px solid rgba(5,150,105,0.35)' : '1px solid rgba(255,255,255,0.05)',
                  }}>
                  <div className="flex items-center justify-between mb-1.5 gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-white">{m.author_display_name}</span>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {m.is_resolution && (
                        <span className="text-[8px] font-bold text-[#34D399] px-1.5 py-0.5 rounded-full"
                          style={{ background: 'rgba(52,211,153,0.15)' }}>
                          ✓ RESOLUTION
                        </span>
                      )}
                      <span className="text-[9px] text-[#4A6B5E]">{fmt(m.created_at)}</span>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed whitespace-pre-wrap" style={{ color: 'rgba(255,255,255,0.78)' }}>
                    {m.body}
                  </p>
                </div>
              ))}
            </div>
          )}
          <div ref={msgEndRef} />
        </div>

        {/* Post message */}
        {selected.status === 'OPEN' && (
          <div className="card p-4 mb-3 space-y-2.5">
            <textarea
              rows={4}
              value={msgBody}
              onChange={e => setMsgBody(e.target.value)}
              placeholder="Document the question raised, specialist input received, or your own reasoning…"
              className="w-full bg-[#0A1A12] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-xs text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669] resize-none leading-relaxed"
            />
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input type="checkbox" checked={msgIsResolution} onChange={e => setMsgIsResolution(e.target.checked)}
                className="accent-[#059669] w-3.5 h-3.5 flex-shrink-0" />
              <span className="text-[10px] text-[#4A6B5E]">Mark as resolution / final specialist opinion</span>
            </label>
            <button onClick={postMessage} disabled={!msgBody.trim() || postingMsg}
              className="w-full py-2.5 bg-[#059669] rounded-xl text-xs font-bold text-white disabled:opacity-40 hover:bg-[#047857] transition-colors">
              {postingMsg ? 'Posting…' : 'Post Note'}
            </button>
          </div>
        )}

        {/* Resolve */}
        {selected.status === 'OPEN' && (
          <button onClick={resolveConsultation}
            className="w-full py-3 rounded-2xl text-xs font-bold border border-[#2D4A3E] text-[#4A6B5E] hover:text-white hover:border-[#4A6B5E] transition-colors">
            Mark as Resolved
          </button>
        )}
      </div>
    );
  }

  // ── List View ──────────────────────────────────────────────────────────────
  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">

      <div className="mb-5">
        <h1 className="text-white text-xl font-bold">Counsel</h1>
        <p className="text-[#4A6B5E] text-xs mt-0.5 leading-relaxed">
          Adviser-to-back-office and adviser-to-specialist consultations. Clients are not party to these conversations. All activity is logged in the audit trail.
        </p>
      </div>

      <button onClick={() => setShowNew(true)}
        className="w-full py-3 rounded-2xl text-sm font-bold mb-5 transition-colors"
        style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
        + Start New Consultation
      </button>

      {/* Discipline chips */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-4" style={{ scrollbarWidth: 'none' }}>
        {(['OPEN', 'RESOLVED', 'ALL'] as const).map(f => (
          <button key={f} onClick={() => setFilter(f)}
            className="flex-shrink-0 px-3 py-1.5 rounded-full text-[10px] font-bold transition-colors"
            style={{
              background: filter === f ? '#059669' : 'rgba(255,255,255,0.05)',
              color: filter === f ? '#fff' : '#4A6B5E',
            }}>
            {f === 'ALL' ? 'All' : f === 'OPEN' ? 'Open' : 'Resolved'}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-24 card animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-3xl mb-3">🤝</div>
          <div className="text-white font-semibold text-sm mb-1">
            {filter === 'OPEN' ? 'No open consultations' : 'No consultations yet'}
          </div>
          <div className="text-[#4A6B5E] text-xs leading-relaxed">
            Start a consultation to document back office input, specialist opinions, and your own reasoning — all tied to your audit trail.
          </div>
        </div>
      ) : (
        filtered.map(c => (
          <button key={c.id} onClick={() => openConsultation(c)}
            className="w-full text-left card p-4 mb-3 hover:border-[#059669]/30 transition-colors active:scale-[0.99]">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <NatureBadge nature={c.nature} />
              <StatusBadge status={c.status} />
            </div>
            <div className="text-white font-semibold text-sm mb-1 leading-snug">{c.title}</div>
            <div className="text-[#4A6B5E] text-[10px]">{fmtDate(c.created_at)}</div>
          </button>
        ))
      )}

      {/* New consultation bottom sheet */}
      {showNew && (
        <>
          <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" onClick={() => setShowNew(false)} />
          <div className="fixed bottom-0 left-0 right-0 z-50 rounded-t-3xl px-5 pt-4 pb-10 max-h-[90vh] overflow-y-auto"
            style={{ background: '#0A1A12', borderTop: '1px solid rgba(255,255,255,0.09)', boxShadow: '0 -12px 48px rgba(0,0,0,0.6)' }}>
            <div className="w-8 h-1 rounded-full mx-auto mb-4" style={{ background: 'rgba(255,255,255,0.15)' }} />
            <div className="text-white font-bold text-base mb-1">New Consultation</div>
            <p className="text-[#4A6B5E] text-xs mb-4 leading-relaxed">
              Between you and your back office or specialist support. The client is not involved. All activity is logged in your audit trail.
            </p>

            <div className="space-y-3">
              <div>
                <label className="label block mb-1.5">Topic / Question</label>
                <input type="text" value={newTitle} onChange={e => setNewTitle(e.target.value)}
                  placeholder="e.g. Section 14 transfer — tax implications for client in trust"
                  className="w-full bg-[#0A2318] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-sm text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669]" />
              </div>
              <div>
                <label className="label block mb-1.5">Discipline</label>
                <select value={newNature} onChange={e => setNewNature(e.target.value)}
                  className="w-full bg-[#0A2318] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#059669]">
                  {Object.entries(NATURES).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              <button onClick={createConsultation} disabled={!newTitle.trim() || creating}
                className="w-full py-3 rounded-2xl text-sm font-bold bg-[#059669] text-white disabled:opacity-40 hover:bg-[#047857] transition-colors">
                {creating ? 'Starting…' : 'Start Consultation'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
