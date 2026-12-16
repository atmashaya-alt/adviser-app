import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type Client = {
  sa_id_number: string;
  full_name?: string;
  phone_number?: string;
  adviser_name?: string;
  insurer?: string;
  status?: string;
  next_review_date?: string;
  avatar_url?: string;
  wellness_score?: number;
};

type CaseStage = { sa_id_number: string; current_stage: string };
type HealthRow = { sa_id_number: string; health_score: number; health_status: 'green' | 'amber' | 'red' };

type Filter = 'all' | 'active' | 'inactive' | 'attention' | 'review';

const STAGE_LABEL: Record<string, string> = {
  PROFILE_CREATED:         'Profile Created',
  INFO_GATHERING:          'Fact Finding',
  FNA_IN_PROGRESS:         'FNA In Progress',
  FNA_COMPLETE:            'FNA Complete',
  QUOTES_REQUESTED:        'Quotes Requested',
  QUOTES_RECEIVED:         'Quotes Received',
  RECOMMENDATION_PRESENTED:'Presented',
  SOLUTION_SELECTED:       'Solution Selected',
  DOCUMENTS_SUBMITTED:     'Docs Submitted',
  MEDICALS_REQUESTED:      'Medicals',
  MEDICALS_COMPLETE:       'Medicals Done',
  CASE_SUBMITTED:          'Submitted',
  UNDERWRITING:            'Underwriting',
  UNDERWRITING_DECISION:   'UW Decision',
  POLICY_ISSUED:           'Policy Issued',
  FIRST_PREMIUM:           'First Premium',
  POLICY_ACTIVE:           'Active',
  NO_SALE:                 'No Sale',
};

const STAGE_COLOR: Record<string, { bg: string; text: string }> = {
  POLICY_ACTIVE:  { bg: 'rgba(5,150,105,0.15)',  text: '#34D399' },
  NO_SALE:        { bg: 'rgba(220,38,38,0.12)',   text: '#F87171' },
  POLICY_ISSUED:  { bg: 'rgba(5,150,105,0.10)',   text: '#6EE7B7' },
  FIRST_PREMIUM:  { bg: 'rgba(5,150,105,0.10)',   text: '#6EE7B7' },
  UNDERWRITING:   { bg: 'rgba(245,158,11,0.12)',  text: '#FCD34D' },
  UNDERWRITING_DECISION: { bg: 'rgba(245,158,11,0.12)', text: '#FCD34D' },
  CASE_SUBMITTED: { bg: 'rgba(245,158,11,0.12)',  text: '#FCD34D' },
  DOCUMENTS_SUBMITTED:   { bg: 'rgba(245,158,11,0.10)', text: '#FCD34D' },
  MEDICALS_REQUESTED:    { bg: 'rgba(245,158,11,0.10)', text: '#FCD34D' },
  MEDICALS_COMPLETE:     { bg: 'rgba(245,158,11,0.10)', text: '#FCD34D' },
  RECOMMENDATION_PRESENTED: { bg: 'rgba(37,99,235,0.12)', text: '#93C5FD' },
  SOLUTION_SELECTED:        { bg: 'rgba(37,99,235,0.12)', text: '#93C5FD' },
  QUOTES_REQUESTED: { bg: 'rgba(217,119,6,0.12)', text: '#FDE68A' },
  QUOTES_RECEIVED:  { bg: 'rgba(217,119,6,0.12)', text: '#FDE68A' },
  FNA_IN_PROGRESS:  { bg: 'rgba(124,58,237,0.12)', text: '#C4B5FD' },
  FNA_COMPLETE:     { bg: 'rgba(124,58,237,0.12)', text: '#C4B5FD' },
  INFO_GATHERING:   { bg: 'rgba(8,145,178,0.12)',  text: '#67E8F9' },
  PROFILE_CREATED:  { bg: 'rgba(8,145,178,0.10)',  text: '#67E8F9' },
};

const defaultColor = { bg: 'rgba(255,255,255,0.07)', text: 'rgba(255,255,255,0.4)' };

// A client "needs attention" if their wellness score is in the red zone, or
// they haven't opened Covey in 30+ days despite having an FNA on file — the
// same signal ClientReadinessBrief surfaces per-client, aggregated here
// across the whole book so outreach can be prioritised rather than
// discovered one client detail page at a time.
const INACTIVITY_DAYS = 30;

export default function ClientList() {
  const [clients, setClients] = useState<Client[]>([]);
  const [stages,  setStages]  = useState<Record<string, string>>({});
  const [lastActive, setLastActive] = useState<Record<string, string>>({});
  const [healthScores, setHealthScores] = useState<Record<string, HealthRow>>({});
  const [search,  setSearch]  = useState('');
  const [filter,  setFilter]  = useState<Filter>('all');
  const [sortLowestWellness, setSortLowestWellness] = useState(false);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }
      const [cRes, sRes] = await Promise.all([
        supabase.from('clients')
          .select('sa_id_number,full_name,phone_number,adviser_name,insurer,status,next_review_date,avatar_url,wellness_score')
          .eq('adviser_id', user.id)
          .order('created_at', { ascending: false }),
        supabase.from('client_case_status')
          .select('sa_id_number,current_stage'),
      ]);
      const clientRows = (cRes.data as Client[]) || [];
      setClients(clientRows);
      const map: Record<string, string> = {};
      ((sRes.data as CaseStage[]) || []).forEach(s => { map[s.sa_id_number] = s.current_stage; });
      setStages(map);
      setLoading(false);

      // Health scores from view — best-effort; view may not exist yet
      try {
        const { data: hRows } = await supabase
          .from('client_health_scores')
          .select('sa_id_number,health_score,health_status')
          .eq('adviser_id', user.id);
        const hMap: Record<string, HealthRow> = {};
        ((hRows as HealthRow[]) || []).forEach(h => { hMap[h.sa_id_number] = h; });
        setHealthScores(hMap);
      } catch { /* view not yet created */ }

      // Last Covey activity per client — reduced client-side rather than a
      // server-side aggregate, since a single adviser's book is small enough
      // that this is cheap and avoids a new view/RPC just for this.
      const saIds = clientRows.map(c => c.sa_id_number);
      if (saIds.length > 0) {
        const { data: events } = await supabase
          .from('covey_engagement_events')
          .select('client_sa_id, occurred_at')
          .in('client_sa_id', saIds)
          .order('occurred_at', { ascending: false })
          .limit(2000);
        const seen: Record<string, string> = {};
        (events || []).forEach((e: { client_sa_id: string; occurred_at: string }) => {
          if (!seen[e.client_sa_id]) seen[e.client_sa_id] = e.occurred_at;
        });
        setLastActive(seen);
      }
    }
    load();
  }, []);

  function daysSince(iso?: string): number | null {
    if (!iso) return null;
    return Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24));
  }

  function needsAttention(c: Client): boolean {
    const hs = healthScores[c.sa_id_number];
    if (hs?.health_status === 'red') return true;
    if (!hs && c.wellness_score != null && c.wellness_score < 34) return true;
    const d = daysSince(lastActive[c.sa_id_number]);
    if (d !== null && d > INACTIVITY_DAYS) return true;
    return false;
  }

  const filtered = useMemo(() => {
    const byFilter = clients.filter(c => {
      const stage = stages[c.sa_id_number];
      if (filter === 'active')    return stage === 'POLICY_ACTIVE';
      if (filter === 'inactive')  return stage === 'NO_SALE' || (!stage && c.status === 'INACTIVE');
      if (filter === 'attention') return needsAttention(c);
      if (filter === 'review') {
        if (!c.next_review_date) return false;
        const d = new Date(c.next_review_date);
        return d >= thisMonthStart && d <= thisMonthEnd;
      }
      return true;
    });
    const q = search.toLowerCase();
    const searched = byFilter.filter(c => !q
      || (c.full_name    || '').toLowerCase().includes(q)
      || c.sa_id_number.includes(q)
      || (c.phone_number || '').includes(q)
      || (c.insurer      || '').toLowerCase().includes(q));
    if (!sortLowestWellness) return searched;
    return [...searched].sort((a, b) => {
      const ha = healthScores[a.sa_id_number]?.health_score ?? a.wellness_score ?? 101;
      const hb = healthScores[b.sa_id_number]?.health_score ?? b.wellness_score ?? 101;
      return ha - hb;
    });
  }, [clients, stages, filter, search, sortLowestWellness, lastActive]);

  const now = new Date();
  const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const thisMonthEnd   = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  const counts = useMemo(() => ({
    all:       clients.length,
    active:    clients.filter(c => stages[c.sa_id_number] === 'POLICY_ACTIVE').length,
    inactive:  clients.filter(c => stages[c.sa_id_number] === 'NO_SALE' || (!stages[c.sa_id_number] && c.status === 'INACTIVE')).length,
    attention: clients.filter(needsAttention).length,
    review:    clients.filter(c => {
      if (!c.next_review_date) return false;
      const d = new Date(c.next_review_date);
      return d >= thisMonthStart && d <= thisMonthEnd;
    }).length,
  }), [clients, stages, lastActive]);

  const TABS: { key: Filter; label: string }[] = [
    { key: 'all',       label: 'All'       },
    { key: 'attention', label: 'Attention' },
    { key: 'active',    label: 'Active'    },
    { key: 'inactive',  label: 'Inactive'  },
    { key: 'review',    label: 'Review Due'},
  ];

  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">

      {/* Header */}
      <div className="mb-4">
        <h1 className="text-2xl font-black text-white tracking-tight">Clients</h1>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 gap-2 mb-4">
        {[
          { label: 'Total',      value: counts.all,       color: 'rgba(255,255,255,0.7)' },
          { label: 'Active',     value: counts.active,    color: '#34D399' },
          { label: 'Attention',  value: counts.attention, color: '#F97316' },
          { label: 'Review Due', value: counts.review,    color: '#60A5FA' },
        ].map(({ label, value, color }) => (
          <div key={label} className="card py-3 px-4">
            <div className="text-2xl font-black tabular-nums" style={{ color }}>{value}</div>
            <div className="text-[10px] mt-0.5" style={{ color: 'rgba(255,255,255,0.3)' }}>{label}</div>
          </div>
        ))}
      </div>

      {/* Search */}
      <div className="relative mb-3">
        <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-30" width="15" height="15" viewBox="0 0 24 24" fill="none">
          <circle cx="11" cy="11" r="7" stroke="white" strokeWidth="2"/>
          <path d="M16.5 16.5L21 21" stroke="white" strokeWidth="2" strokeLinecap="round"/>
        </svg>
        <input
          type="search" placeholder="Name, SA ID, phone, insurer…"
          value={search} onChange={e => setSearch(e.target.value)}
          className="input pl-9"
        />
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 mb-3 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
        {TABS.map(t => (
          <button key={t.key} onClick={() => setFilter(t.key)}
            className="flex-shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap"
            style={filter === t.key
              ? { background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.25)' }
              : { background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.4)', border: '1px solid rgba(255,255,255,0.07)' }
            }>
            {t.label}
            <span className="text-[9px] font-black px-1.5 py-0.5 rounded-md"
              style={filter === t.key
                ? { background: 'rgba(52,211,153,0.2)', color: '#34D399' }
                : { background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.35)' }
              }>
              {counts[t.key]}
            </span>
          </button>
        ))}
      </div>

      {/* Sort */}
      <button onClick={() => setSortLowestWellness(s => !s)}
        className="flex items-center gap-1.5 mb-4 text-[11px] font-semibold transition-colors"
        style={{ color: sortLowestWellness ? '#34D399' : 'rgba(255,255,255,0.35)' }}>
        <span>{sortLowestWellness ? '✓' : '↕'}</span>
        Sort by lowest health score first
      </button>

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-20 card animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-4xl mb-3">👥</div>
          <p className="text-sm" style={{color:'rgba(255,255,255,0.3)'}}>
            {search ? 'No clients match your search.' : `No ${filter === 'all' ? '' : filter} clients yet.`}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map(c => {
            const stage = stages[c.sa_id_number];
            const label = stage ? (STAGE_LABEL[stage] || stage.replace(/_/g, ' ')) : 'Lead';
            const color = stage ? (STAGE_COLOR[stage] || defaultColor) : defaultColor;
            return (
              <button key={c.sa_id_number}
                onClick={() => navigate(`/clients/${c.sa_id_number}`)}
                className="card w-full text-left active:scale-[0.99] transition-transform"
                style={{padding:'14px 16px'}}>
                <div className="flex items-start gap-3">
                  {/* Avatar */}
                  <div className="w-10 h-10 rounded-full overflow-hidden flex-shrink-0 mt-0.5"
                    style={{background:'rgba(52,211,153,0.12)', border:'1px solid rgba(52,211,153,0.15)'}}>
                    {c.avatar_url ? (
                      <img src={c.avatar_url} alt={c.full_name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[13px] font-bold"
                        style={{color:'#34D399'}}>
                        {c.full_name ? c.full_name.split(' ').slice(0,2).map((w: string)=>w[0]).join('') : '?'}
                      </div>
                    )}
                  </div>

                  {/* Left */}
                  <div className="flex-1 min-w-0">
                    <p className="text-[14px] font-semibold text-white leading-snug truncate">
                      {c.full_name || <span style={{color:'rgba(255,255,255,0.3)', fontStyle:'italic'}}>No name</span>}
                    </p>
                    <p className="text-[11px] mt-0.5 font-mono" style={{color:'rgba(255,255,255,0.28)'}}>
                      {c.sa_id_number}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      {c.phone_number && (
                        <span className="text-[11px]" style={{color:'rgba(255,255,255,0.38)'}}>{c.phone_number}</span>
                      )}
                      {c.adviser_name && (
                        <>
                          {c.phone_number && <span style={{color:'rgba(255,255,255,0.15)'}}>·</span>}
                          <span className="text-[11px]" style={{color:'rgba(255,255,255,0.38)'}}>{c.adviser_name}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Right */}
                  <div className="flex flex-col items-end gap-1.5 flex-shrink-0 ml-auto">
                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg"
                      style={{background: color.bg, color: color.text}}>
                      {label}
                    </span>
                    {(() => {
                      const hs = healthScores[c.sa_id_number];
                      const score = hs?.health_score ?? c.wellness_score;
                      if (score == null) return null;
                      const col = score >= 70 ? '#34D399' : score >= 40 ? '#F59E0B' : '#EF4444';
                      const dot = score >= 70 ? '🟢' : score >= 40 ? '🟡' : '🔴';
                      return (
                        <div className="flex items-center gap-1">
                          <span className="text-[10px]">{dot}</span>
                          <span className="text-[10px] font-bold tabular-nums" style={{ color: col }}>{score}</span>
                          <span className="text-[9px]" style={{ color: 'rgba(255,255,255,0.25)' }}>{hs ? 'health' : 'wellness'}</span>
                        </div>
                      );
                    })()}
                    {(() => {
                      const d = daysSince(lastActive[c.sa_id_number]);
                      if (d === null) return null;
                      return (
                        <span className="text-[10px]" style={{ color: d > INACTIVITY_DAYS ? '#F59E0B' : 'rgba(255,255,255,0.28)' }}>
                          Active {d === 0 ? 'today' : `${d}d ago`}
                        </span>
                      );
                    })()}
                    {c.insurer && (
                      <span className="text-[10px]" style={{color:'rgba(255,255,255,0.28)'}}>{c.insurer}</span>
                    )}
                    {c.next_review_date && (
                      <span className="text-[10px]" style={{color:'rgba(201,169,110,0.7)'}}>
                        Review {new Date(c.next_review_date).toLocaleDateString('en-ZA', {day:'numeric', month:'short', year:'2-digit'})}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
