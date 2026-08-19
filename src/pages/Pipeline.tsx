import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type Client = {
  sa_id_number: string;
  full_name?: string;
  phone_number?: string;
  adviser_name?: string;
  insurer?: string;
};

type CaseStage = { sa_id_number: string; current_stage: string };

const PIPELINE_STAGES = [
  'PROFILE_CREATED', 'INFO_GATHERING', 'FNA_IN_PROGRESS', 'FNA_COMPLETE',
  'QUOTES_REQUESTED', 'QUOTES_RECEIVED', 'RECOMMENDATION_PRESENTED',
  'SOLUTION_SELECTED', 'DOCUMENTS_SUBMITTED', 'MEDICALS_REQUESTED',
  'MEDICALS_COMPLETE', 'CASE_SUBMITTED', 'UNDERWRITING',
  'UNDERWRITING_DECISION', 'POLICY_ISSUED', 'FIRST_PREMIUM',
];

const STAGE_SHORT: Record<string, string> = {
  PROFILE_CREATED:          'Profile Created',
  INFO_GATHERING:           'Info Gathering',
  FNA_IN_PROGRESS:          'FNA In Progress',
  FNA_COMPLETE:             'FNA Complete',
  QUOTES_REQUESTED:         'Quotes Requested',
  QUOTES_RECEIVED:          'Quotes In',
  RECOMMENDATION_PRESENTED: 'Recommended',
  SOLUTION_SELECTED:        'Selected',
  DOCUMENTS_SUBMITTED:      'Docs Submitted',
  MEDICALS_REQUESTED:       'Medicals',
  MEDICALS_COMPLETE:        'Medicals Done',
  CASE_SUBMITTED:           'Submitted',
  UNDERWRITING:             'Underwriting',
  UNDERWRITING_DECISION:    'UW Decision',
  POLICY_ISSUED:            'Policy Issued',
  FIRST_PREMIUM:            'First Premium',
};

const STAGE_COLOR: Record<string, string> = {
  PROFILE_CREATED: '#4A6B5E', INFO_GATHERING: '#4A6B5E',
  FNA_IN_PROGRESS: '#92400E', FNA_COMPLETE: '#D97706',
  QUOTES_REQUESTED: '#1D4ED8', QUOTES_RECEIVED: '#2563EB',
  RECOMMENDATION_PRESENTED: '#5B21B6', SOLUTION_SELECTED: '#7C3AED',
  DOCUMENTS_SUBMITTED: '#0369A1', MEDICALS_REQUESTED: '#0891B2',
  MEDICALS_COMPLETE: '#0891B2', CASE_SUBMITTED: '#059669',
  UNDERWRITING: '#D97706', UNDERWRITING_DECISION: '#D97706',
  POLICY_ISSUED: '#059669', FIRST_PREMIUM: '#059669',
};

export default function Pipeline() {
  const [clients, setClients] = useState<Client[]>([]);
  const [stages, setStages]   = useState<Record<string, string>>({});
  const [search, setSearch]   = useState('');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    async function load() {
      const [cRes, sRes] = await Promise.all([
        supabase.from('clients').select('sa_id_number,full_name,phone_number,adviser_name,insurer').order('created_at', { ascending: false }),
        supabase.from('client_case_status').select('sa_id_number,current_stage').in('current_stage', PIPELINE_STAGES),
      ]);
      const stageMap: Record<string, string> = {};
      ((sRes.data as CaseStage[]) || []).forEach(s => { stageMap[s.sa_id_number] = s.current_stage; });
      setStages(stageMap);

      // Only clients in the pipeline (not POLICY_ACTIVE)
      const pipelineIds = new Set(Object.keys(stageMap));
      const pipelineClients = ((cRes.data as Client[]) || []).filter(c => pipelineIds.has(c.sa_id_number));
      setClients(pipelineClients);
      setLoading(false);
    }
    load();
  }, []);

  const filtered = clients.filter(c => {
    const q = search.toLowerCase();
    return !q || (c.full_name || '').toLowerCase().includes(q) || c.sa_id_number.includes(q);
  });

  // Summary counts by broad group
  const counts = {
    profiling: filtered.filter(c => ['PROFILE_CREATED','INFO_GATHERING'].includes(stages[c.sa_id_number])).length,
    fna:       filtered.filter(c => ['FNA_IN_PROGRESS','FNA_COMPLETE'].includes(stages[c.sa_id_number])).length,
    quotes:    filtered.filter(c => ['QUOTES_REQUESTED','QUOTES_RECEIVED','RECOMMENDATION_PRESENTED','SOLUTION_SELECTED'].includes(stages[c.sa_id_number])).length,
    underwriting: filtered.filter(c => ['DOCUMENTS_SUBMITTED','MEDICALS_REQUESTED','MEDICALS_COMPLETE','CASE_SUBMITTED','UNDERWRITING','UNDERWRITING_DECISION','POLICY_ISSUED','FIRST_PREMIUM'].includes(stages[c.sa_id_number])).length,
  };

  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">
      <div className="mb-5">
        <h1 className="text-white text-xl font-bold">New Business</h1>
        <p className="text-[#4A6B5E] text-xs mt-0.5">{filtered.length} in pipeline</p>
      </div>

      {/* Stage summary */}
      <div className="grid grid-cols-4 gap-2 mb-5">
        {[
          { label: 'Profiling', count: counts.profiling, color: '#4A6B5E' },
          { label: 'FNA',       count: counts.fna,       color: '#D97706' },
          { label: 'Quotes',    count: counts.quotes,    color: '#2563EB' },
          { label: 'UW',        count: counts.underwriting, color: '#059669' },
        ].map(({ label, count, color }) => (
          <div key={label} className="card p-2.5 text-center">
            <div className="text-xl font-bold" style={{ color }}>{count}</div>
            <div className="text-[#4A6B5E] text-[9px] font-medium">{label}</div>
          </div>
        ))}
      </div>

      <input
        type="search" placeholder="Search name or SA ID…"
        value={search} onChange={e => setSearch(e.target.value)}
        className="input mb-4"
      />

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-20 card animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-8 text-center">
          <div className="text-4xl mb-3">📋</div>
          <div className="text-[#4A6B5E] text-sm">
            {search ? 'No matches.' : 'No new business in pipeline. Add a client to get started.'}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(c => {
            const stage = stages[c.sa_id_number];
            const stageLabel = STAGE_SHORT[stage] || stage;
            const color = STAGE_COLOR[stage] || '#4A6B5E';
            return (
              <button key={c.sa_id_number} onClick={() => navigate(`/clients/${c.sa_id_number}`)}
                className="card p-4 w-full text-left hover:border-[#059669]/40 transition-colors active:scale-[0.99]">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-white font-semibold text-sm truncate">
                      {c.full_name || <span className="text-[#4A6B5E] italic">No name</span>}
                    </div>
                    <div className="text-[#4A6B5E] text-xs mt-0.5 font-mono">{c.sa_id_number}</div>
                    {c.adviser_name && <div className="text-[#4A6B5E] text-xs mt-1">{c.adviser_name}</div>}
                  </div>
                  <div className="flex-shrink-0">
                    <span className="text-[10px] font-bold px-2 py-1 rounded-full"
                      style={{ color, background: color + '20' }}>
                      {stageLabel}
                    </span>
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
