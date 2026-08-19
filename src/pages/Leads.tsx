import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type Lead = {
  sa_id_number: string;
  full_name?: string;
  phone_number?: string;
  email?: string;
  lead_source?: string;
  insurer?: string;
  product?: string;
  status?: string;
  created_at?: string;
};

type CaseStage = { sa_id_number: string; current_stage: string };

const LEAD_SOURCES = [
  'All Sources', 'Referral', 'Social Media', 'Cold Call', 'Walk In',
  'Website', 'WhatsApp Campaign', 'Existing Client', 'Corporate', 'Other',
];

const EARLY_STAGES = ['PROFILE_CREATED', 'INFO_GATHERING'];
const CONVERTED_STAGES = [
  'FNA_IN_PROGRESS', 'FNA_COMPLETE', 'QUOTES_REQUESTED', 'QUOTES_RECEIVED',
  'RECOMMENDATION_PRESENTED', 'SOLUTION_SELECTED', 'DOCUMENTS_SUBMITTED',
  'MEDICALS_REQUESTED', 'MEDICALS_COMPLETE', 'CASE_SUBMITTED', 'UNDERWRITING',
  'UNDERWRITING_DECISION', 'POLICY_ISSUED', 'FIRST_PREMIUM', 'POLICY_ACTIVE',
];

const STAGE_LABELS: Record<string, string> = {
  PROFILE_CREATED: 'Profile Created',
  INFO_GATHERING: 'Info Gathering',
};

const SOURCE_ICONS: Record<string, string> = {
  Referral: '🤝', 'Social Media': '📱', 'Cold Call': '📞',
  'Walk In': '🚶', Website: '🌐', 'WhatsApp Campaign': '💬',
  'Existing Client': '👥', Corporate: '🏢', Other: '📌',
};

function fmt(iso?: string) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function Leads() {
  const navigate = useNavigate();
  const [leads, setLeads]       = useState<Lead[]>([]);
  const [stages, setStages]     = useState<Record<string, string>>({});
  const [allCount, setAllCount] = useState(0);
  const [converted, setConverted] = useState(0);
  const [search, setSearch]     = useState('');
  const [sourceFilter, setSourceFilter] = useState('All Sources');
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    async function load() {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id || '';

      const [leadsRes, stagesRes, allClientsRes] = await Promise.all([
        supabase
          .from('clients')
          .select('sa_id_number,full_name,phone_number,email,lead_source,insurer,product,status,created_at')
          .eq('status', 'LEAD')
          .eq('adviser_id', uid)
          .order('created_at', { ascending: false }),
        supabase
          .from('client_case_status')
          .select('sa_id_number,current_stage')
          .in('current_stage', [...EARLY_STAGES, ...CONVERTED_STAGES]),
        supabase.from('clients').select('sa_id_number,status').eq('adviser_id', uid),
      ]);

      const leadsData = (leadsRes.data as Lead[]) || [];
      setLeads(leadsData);

      const stageMap: Record<string, string> = {};
      ((stagesRes.data as CaseStage[]) || []).forEach(s => { stageMap[s.sa_id_number] = s.current_stage; });
      setStages(stageMap);

      const all = (allClientsRes.data || []).length;
      setAllCount(all);
      const conv = (allClientsRes.data as { status: string }[] || []).filter(c => c.status !== 'LEAD').length;
      setConverted(conv);

      setLoading(false);
    }
    load();
  }, []);

  const conversionRate = allCount > 0 ? Math.round((converted / allCount) * 100) : 0;

  // Source breakdown
  const sourceCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    leads.forEach(l => {
      const src = l.lead_source || 'Other';
      counts[src] = (counts[src] || 0) + 1;
    });
    return counts;
  }, [leads]);
  const topSource = useMemo(
    () => Object.entries(sourceCounts).sort((a, b) => b[1] - a[1])[0],
    [sourceCounts]
  );

  const filtered = useMemo(() => leads.filter(l => {
    const q = search.toLowerCase();
    const matchSearch = !q
      || (l.full_name || '').toLowerCase().includes(q)
      || l.sa_id_number.includes(q)
      || (l.phone_number || '').includes(q);
    const matchSource = sourceFilter === 'All Sources' || l.lead_source === sourceFilter;
    return matchSearch && matchSource;
  }), [leads, search, sourceFilter]);

  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-white text-xl font-bold">Leads</h1>
          <p className="text-[#4A6B5E] text-xs mt-0.5">{leads.length} active leads</p>
        </div>
        <button onClick={() => navigate('/clients/new')}
          className="bg-[#059669] text-white text-xs font-semibold px-3 py-1.5 rounded-lg hover:bg-[#047857] transition-colors">
          + Add Lead
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-3 gap-2 mb-5">
        <div className="card p-3 text-center">
          <div className="text-xl font-bold text-[#C9A96E]">{leads.length}</div>
          <div className="text-[9px] text-[#4A6B5E] font-medium">Active Leads</div>
        </div>
        <div className="card p-3 text-center">
          <div className="text-xl font-bold text-[#059669]">{conversionRate}%</div>
          <div className="text-[9px] text-[#4A6B5E] font-medium">Conversion</div>
        </div>
        <div className="card p-3 text-center">
          <div className="text-lg font-bold text-white leading-tight">
            {topSource ? SOURCE_ICONS[topSource[0]] || '📌' : '—'}
          </div>
          <div className="text-[9px] text-[#4A6B5E] font-medium truncate px-1">
            {topSource ? topSource[0] : 'No data'}
          </div>
        </div>
      </div>

      {/* Source breakdown */}
      {Object.keys(sourceCounts).length > 0 && (
        <div className="card p-4 mb-4">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#4A6B5E] mb-3">By Source</div>
          <div className="space-y-2">
            {Object.entries(sourceCounts)
              .sort((a, b) => b[1] - a[1])
              .map(([src, count]) => (
                <div key={src} className="flex items-center gap-2">
                  <span className="text-xs w-4 text-center">{SOURCE_ICONS[src] || '📌'}</span>
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-xs text-white">{src}</span>
                      <span className="text-xs font-bold text-[#C9A96E]">{count}</span>
                    </div>
                    <div className="h-1 bg-[#2D4A3E] rounded-full overflow-hidden">
                      <div className="h-full bg-[#C9A96E] rounded-full"
                        style={{ width: `${(count / leads.length) * 100}%` }} />
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Search + filter */}
      <input
        type="search" placeholder="Search name, SA ID, phone…"
        value={search} onChange={e => setSearch(e.target.value)}
        className="input mb-3"
      />

      {/* Source filter chips */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-4 scrollbar-hide">
        {LEAD_SOURCES.filter(s => s === 'All Sources' || sourceCounts[s]).map(src => (
          <button
            key={src}
            onClick={() => setSourceFilter(src)}
            className={`flex-shrink-0 text-[10px] font-semibold px-3 py-1.5 rounded-full transition-colors ${
              sourceFilter === src
                ? 'bg-[#059669] text-white'
                : 'bg-[#1A2E26] text-[#4A6B5E] hover:text-white'
            }`}
          >
            {src === 'All Sources' ? src : `${SOURCE_ICONS[src] || ''} ${src}`}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 card animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-4xl mb-3">🎯</div>
          <div className="text-white font-semibold text-sm mb-1">
            {search || sourceFilter !== 'All Sources' ? 'No matches' : 'No leads yet'}
          </div>
          <div className="text-[#4A6B5E] text-xs">
            {search || sourceFilter !== 'All Sources' ? 'Try a different search or filter.' : 'Add your first lead to get started.'}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(lead => {
            const stage = stages[lead.sa_id_number];
            const stageLabel = stage ? (STAGE_LABELS[stage] || stage) : null;
            return (
              <button key={lead.sa_id_number}
                onClick={() => navigate(`/clients/${lead.sa_id_number}`)}
                className="card p-4 w-full text-left hover:border-[#C9A96E]/40 transition-colors active:scale-[0.99]">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-white font-semibold text-sm truncate">
                      {lead.full_name || <span className="text-[#4A6B5E] italic">No name</span>}
                    </div>
                    <div className="text-[#4A6B5E] text-xs font-mono">{lead.sa_id_number}</div>
                  </div>
                  {stageLabel && (
                    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-[#C9A96E]/10 text-[#C9A96E] flex-shrink-0">
                      {stageLabel}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                  {lead.phone_number && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#2D4A3E] text-[10px]">📞</span>
                      <span className="text-[#4A6B5E] text-[10px] truncate">{lead.phone_number}</span>
                    </div>
                  )}
                  {lead.email && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#2D4A3E] text-[10px]">✉️</span>
                      <span className="text-[#4A6B5E] text-[10px] truncate">{lead.email}</span>
                    </div>
                  )}
                  {lead.lead_source && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#2D4A3E] text-[10px]">{SOURCE_ICONS[lead.lead_source] || '📌'}</span>
                      <span className="text-[#4A6B5E] text-[10px]">{lead.lead_source}</span>
                    </div>
                  )}
                  {(lead.insurer || lead.product) && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#2D4A3E] text-[10px]">🏦</span>
                      <span className="text-[#4A6B5E] text-[10px] truncate">
                        {lead.insurer || lead.product}
                      </span>
                    </div>
                  )}
                </div>

                {lead.created_at && (
                  <div className="text-[#2D4A3E] text-[9px] mt-2">Added {fmt(lead.created_at)}</div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
