import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type FnaOption = { id: string; client_sa_id: string; updated_at: string; client_name?: string };
type Meeting   = { id: string; client_sa_id: string; title: string; scheduled_at: string; notes?: string; ai_summary?: string; action_points: string[]; client_name?: string };

export default function GenerateDocs() {
  const [fnaOptions, setFnaOptions] = useState<FnaOption[]>([]);
  const [meetings,   setMeetings]   = useState<Meeting[]>([]);
  const [selFna,     setSelFna]     = useState('');
  const [selMeeting, setSelMeeting] = useState('');
  const [loading,    setLoading]    = useState(true);
  const [printMeeting, setPrintMeeting] = useState<Meeting | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }
      const [fRes, mRes, cRes] = await Promise.all([
        supabase.from('fna_records').select('id,client_sa_id,updated_at').order('updated_at', { ascending: false }).limit(100),
        supabase.from('crm_meetings').select('*').eq('adviser_id', user.id).eq('status', 'completed')
          .order('scheduled_at', { ascending: false }).limit(50),
        supabase.from('clients').select('sa_id_number,full_name').limit(500),
      ]);
      const clientMap: Record<string, string> = {};
      (cRes.data || []).forEach((c: { sa_id_number: string; full_name: string }) => { clientMap[c.sa_id_number] = c.full_name; });
      setFnaOptions((fRes.data || []).map((f: FnaOption) => ({ ...f, client_name: clientMap[f.client_sa_id] })));
      setMeetings((mRes.data || []).map((m: Meeting) => ({ ...m, client_name: clientMap[m.client_sa_id] })));
      setLoading(false);
    }
    load();
  }, []);

  function handleGenerate(type: string) {
    if (type === 'roa' || type === 'replacement_roa') {
      if (selFna) navigate(`/roa/${selFna}`);
    } else if (type === 'fais_disclosure') {
      const fna = fnaOptions.find(f => f.id === selFna);
      if (fna) navigate(`/clients/${fna.client_sa_id}/disclosure/${selFna}`);
    } else if (type === 'meeting_summary') {
      const m = meetings.find(m => m.id === selMeeting);
      if (m) setPrintMeeting(m);
    }
  }

  const DOC_TYPES = [
    { id: 'roa',            icon: '📄', label: 'Record of Advice', desc: 'Generate RoA from a completed FNA.', color: '#34D399', needsFna: true  },
    { id: 'replacement_roa',icon: '🔄', label: 'Replacement RoA',  desc: 'RoA for policy replacement.',       color: '#FBBF24', needsFna: true  },
    { id: 'fais_disclosure', icon: '📋', label: 'FAIS Disclosure',  desc: 'Underwriting disclosure form.',     color: '#60A5FA', needsFna: true  },
    { id: 'meeting_summary', icon: '🗒️', label: 'Meeting Summary', desc: 'Print summary of a meeting.',      color: '#C4B5FD', needsFna: false },
  ];

  if (loading) return (
    <div className="px-4 pt-4 max-w-lg mx-auto space-y-3">
      {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 card animate-pulse" />)}
    </div>
  );

  if (printMeeting) {
    return (
      <div className="px-4 pt-4 max-w-lg mx-auto pb-6">
        <div className="flex items-center justify-between mb-4">
          <button onClick={() => setPrintMeeting(null)} className="text-[#4A6B5E] hover:text-white text-sm">← Back</button>
          <button onClick={() => window.print()}
            className="text-xs px-3 py-1.5 bg-[#059669] text-white rounded-lg font-semibold">
            🖨 Print
          </button>
        </div>
        <div className="card p-5 space-y-4">
          <div>
            <div className="text-white font-bold text-lg">{printMeeting.title}</div>
            <div className="text-[#4A6B5E] text-xs mt-0.5">
              {new Date(printMeeting.scheduled_at).toLocaleDateString('en-ZA', { dateStyle: 'long' })}
              {printMeeting.client_name && ` · ${printMeeting.client_name}`}
            </div>
          </div>
          {printMeeting.ai_summary && (
            <div>
              <div className="label mb-1">Summary</div>
              <p className="text-white/70 text-sm leading-relaxed">{printMeeting.ai_summary}</p>
            </div>
          )}
          {printMeeting.notes && (
            <div>
              <div className="label mb-1">Notes</div>
              <p className="text-white/60 text-sm leading-relaxed whitespace-pre-wrap">{printMeeting.notes}</p>
            </div>
          )}
          {printMeeting.action_points.length > 0 && (
            <div>
              <div className="label mb-2">Action Points</div>
              <ul className="space-y-2">
                {printMeeting.action_points.map((ap, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <span className="w-5 h-5 rounded-full bg-[#2D4A3E] flex items-center justify-center text-[9px] font-bold text-white flex-shrink-0 mt-0.5">{i + 1}</span>
                    <span className="text-white/70">{ap}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 pt-4 pb-6 max-w-lg mx-auto space-y-5">
      <div>
        <h2 className="text-white font-bold text-lg">Generate Documents</h2>
        <p className="text-[#4A6B5E] text-xs">Create compliant documents from client data</p>
      </div>

      <div className="card p-4">
        <div className="label mb-2">Select FNA (for RoA & Disclosure)</div>
        <select value={selFna} onChange={e => setSelFna(e.target.value)}
          className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none focus:border-[#059669]">
          <option value="">Choose an FNA…</option>
          {fnaOptions.map(f => (
            <option key={f.id} value={f.id}>
              {f.client_name || f.client_sa_id} · {new Date(f.updated_at).toLocaleDateString('en-ZA')}
            </option>
          ))}
        </select>
      </div>

      <div className="card p-4">
        <div className="label mb-2">Select Meeting (for Meeting Summary)</div>
        <select value={selMeeting} onChange={e => setSelMeeting(e.target.value)}
          className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none focus:border-[#059669]">
          <option value="">Choose a completed meeting…</option>
          {meetings.map(m => (
            <option key={m.id} value={m.id}>
              {m.client_name ? `${m.client_name} · ` : ''}{m.title} · {new Date(m.scheduled_at).toLocaleDateString('en-ZA')}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-3">
        {DOC_TYPES.map(dt => {
          const disabled = dt.needsFna ? !selFna : !selMeeting;
          return (
            <div key={dt.id} className={`card p-4 flex items-center gap-4 ${disabled ? 'opacity-50' : ''}`}>
              <div className="text-2xl flex-shrink-0">{dt.icon}</div>
              <div className="flex-1 min-w-0">
                <div className="text-white font-semibold text-sm">{dt.label}</div>
                <div className="text-[#4A6B5E] text-xs mt-0.5">{dt.desc}</div>
              </div>
              <button onClick={() => handleGenerate(dt.id)} disabled={disabled}
                className="flex-shrink-0 text-xs px-3 py-1.5 rounded-lg font-semibold transition-colors disabled:cursor-not-allowed"
                style={disabled ? { color: '#4A6B5E', border: '1px solid #2D4A3E' } : {
                  color: dt.color, background: dt.color + '18', border: `1px solid ${dt.color}40`,
                }}>
                Generate
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
