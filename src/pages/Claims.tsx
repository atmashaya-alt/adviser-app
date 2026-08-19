import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type Claim = {
  id: string;
  sa_id_number: string;
  claim_type: string;
  current_stage: string;
  notes?: string;
  created_at: string;
};

type ClientName = { sa_id_number: string; full_name?: string };

const STAGE_META: Record<string, { label: string; color: string }> = {
  CLAIM_RECEIVED:     { label: 'Received',        color: '#4A6B5E' },
  DOCS_REQUESTED:     { label: 'Docs Requested',  color: '#D97706' },
  DOCS_RECEIVED:      { label: 'Docs Received',   color: '#2563EB' },
  SUBMITTED_INSURER:  { label: 'At Insurer',      color: '#5B21B6' },
  UNDER_ASSESSMENT:   { label: 'Assessing',       color: '#D97706' },
  ASSESSMENT_DONE:    { label: 'Assessed',        color: '#0891B2' },
  APPROVED:           { label: 'Approved',        color: '#059669' },
  PAID:               { label: 'Paid',            color: '#059669' },
  DECLINED:           { label: 'Declined',        color: '#DC2626' },
  APPEAL_LODGED:      { label: 'Appeal Lodged',   color: '#D97706' },
  CLOSED:             { label: 'Closed',          color: '#374151' },
};

const CLAIM_TYPE_LABELS: Record<string, string> = {
  LIFE:           'Life / Death',
  DISABILITY:     'Disability',
  INCOME_PROT:    'Income Protection',
  DREAD_DISEASE:  'Dread Disease',
  RETRENCHMENT:   'Retrenchment',
  FUNERAL:        'Funeral',
  SHORT_TERM:     'Short-term',
  MEDICAL_AID:    'Medical Aid',
  OTHER:          'Other',
};

export default function Claims() {
  const [claims, setClaims]     = useState<Claim[]>([]);
  const [names, setNames]       = useState<Record<string, string>>({});
  const [loading, setLoading]   = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    async function load() {
      const { data: claimData } = await supabase
        .from('claims_tracker')
        .select('id,sa_id_number,claim_type,current_stage,notes,created_at')
        .order('created_at', { ascending: false });

      const claims = (claimData as Claim[]) || [];
      setClaims(claims);

      if (claims.length > 0) {
        const ids = [...new Set(claims.map(c => c.sa_id_number))];
        const { data: clientData } = await supabase
          .from('clients')
          .select('sa_id_number,full_name')
          .in('sa_id_number', ids);
        const nameMap: Record<string, string> = {};
        ((clientData as ClientName[]) || []).forEach(c => {
          nameMap[c.sa_id_number] = c.full_name || c.sa_id_number;
        });
        setNames(nameMap);
      }
      setLoading(false);
    }
    load();
  }, []);

  function fmtDate(iso: string) {
    return new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  const open   = claims.filter(c => !['PAID','CLOSED','DECLINED'].includes(c.current_stage));
  const closed = claims.filter(c => ['PAID','CLOSED','DECLINED'].includes(c.current_stage));

  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">
      <div className="mb-5">
        <h1 className="text-white text-xl font-bold">Claims</h1>
        <p className="text-[#4A6B5E] text-xs mt-0.5">{open.length} open · {closed.length} closed</p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 card animate-pulse" />)}
        </div>
      ) : claims.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-4xl mb-3">⚖️</div>
          <div className="text-white font-semibold text-sm mb-1">No claims on record</div>
          <div className="text-[#4A6B5E] text-xs">Claims submitted by clients via the portal will appear here.</div>
        </div>
      ) : (
        <>
          {open.length > 0 && (
            <div className="mb-5">
              <div className="label mb-3">Open Claims</div>
              <div className="space-y-3">
                {open.map(claim => {
                  const sm = STAGE_META[claim.current_stage] || { label: claim.current_stage, color: '#4A6B5E' };
                  return (
                    <button key={claim.id}
                      onClick={() => navigate(`/clients/${claim.sa_id_number}`)}
                      className="card p-4 w-full text-left hover:border-[#059669]/40 transition-colors">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="text-white font-semibold text-sm">
                          {names[claim.sa_id_number] || claim.sa_id_number}
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                          style={{ color: sm.color, background: sm.color + '20' }}>
                          {sm.label}
                        </span>
                      </div>
                      <div className="text-[#4A6B5E] text-xs">
                        {CLAIM_TYPE_LABELS[claim.claim_type] || claim.claim_type}
                      </div>
                      {claim.notes && (
                        <div className="text-[#4A6B5E] text-xs mt-1 truncate">{claim.notes}</div>
                      )}
                      <div className="text-[#2D4A3E] text-[10px] mt-2">{fmtDate(claim.created_at)}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {closed.length > 0 && (
            <div>
              <div className="label mb-3">Closed / Finalised</div>
              <div className="space-y-3">
                {closed.map(claim => {
                  const sm = STAGE_META[claim.current_stage] || { label: claim.current_stage, color: '#4A6B5E' };
                  return (
                    <div key={claim.id} className="card p-4 opacity-60">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="text-white font-semibold text-sm">
                          {names[claim.sa_id_number] || claim.sa_id_number}
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
                          style={{ color: sm.color, background: sm.color + '20' }}>
                          {sm.label}
                        </span>
                      </div>
                      <div className="text-[#4A6B5E] text-xs">
                        {CLAIM_TYPE_LABELS[claim.claim_type] || claim.claim_type} · {fmtDate(claim.created_at)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
