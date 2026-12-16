import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

import ProfileTab from './client-detail/ProfileTab';
import InfoTab from './client-detail/InfoTab';
import FnaTab from './client-detail/FnaTab';
import DisclosureTab from './client-detail/DisclosureTab';
import QuotesTab from './client-detail/QuotesTab';
import UnderwritingTab from './client-detail/UnderwritingTab';
import InvestmentTab from './client-detail/InvestmentTab';
import IntakeTab from './client-detail/IntakeTab';
import FamilyTab from './client-detail/FamilyTab';
import TasksTab from './client-detail/TasksTab';
import CrmMeetingsTab from './client-detail/CrmMeetingsTab';
import ShieldTab from './client-detail/ShieldTab';
import CommsTab from './client-detail/CommsTab';
import type {
  Client, RefEvent, FnaRecord, CaseStatus, Tab,
  InvestmentProfile, InvestmentRec, InvChangeLog, IntakeProfile, FamilyMember,
} from './client-detail/types';

const STAGE_LABELS: Record<string, string> = {
  PROFILE_CREATED: 'Profile Created', INFO_GATHERING: 'Information Gathering',
  FNA_IN_PROGRESS: 'Financial Needs Analysis', FNA_COMPLETE: 'FNA Complete',
  QUOTES_REQUESTED: 'Quotes Requested', QUOTES_RECEIVED: 'Quotes Received',
  RECOMMENDATION_PRESENTED: 'Recommendation Presented', SOLUTION_SELECTED: 'Solution Selected',
  DOCUMENTS_SUBMITTED: 'Documents Submitted', MEDICALS_REQUESTED: 'Medical Assessment',
  MEDICALS_COMPLETE: 'Medicals Complete', CASE_SUBMITTED: 'Case Submitted',
  UNDERWRITING: 'Underwriting', UNDERWRITING_DECISION: 'Underwriting Decision',
  POLICY_ISSUED: 'Policy Issued', FIRST_PREMIUM: 'First Premium', POLICY_ACTIVE: 'Policy Active',
};

export default function ClientDetail() {
  const { saId } = useParams<{ saId: string }>();
  const navigate = useNavigate();
  const [client, setClient]   = useState<Client | null>(null);
  const [cs, setCs]           = useState<CaseStatus | null>(null);
  const [loading,      setLoading]      = useState(true);
  const [tab,          setTab]          = useState<Tab>('profile');
  const [refEvents,    setRefEvents]    = useState<RefEvent[]>([]);
  const [fnaRecord,    setFnaRecord]    = useState<FnaRecord | null>(null);
  const [clientDocs,   setClientDocs]   = useState<{document_type: string; status: string}[]>([]);
  const [benefitsFiles,setBenefitsFiles]= useState<{name: string}[]>([]);
  const [family,       setFamily]       = useState<FamilyMember[]>([]);
  const [healthScore,  setHealthScore]  = useState<{ score: number; status: string } | null>(null);

  // Intake profile tab data
  const [intakeProfile, setIntakeProfile] = useState<IntakeProfile | null>(null);

  // Investment tab initial fetch data (editing state lives inside InvestmentTab)
  const [invProfile,    setInvProfile]   = useState<InvestmentProfile | null>(null);
  const [invRec,        setInvRec]       = useState<InvestmentRec>({});
  const [invLog,        setInvLog]       = useState<InvChangeLog[]>([]);
  const [invDisclosure, setInvDisclosure] = useState<{ inv_fatca_us_person: boolean | null; inv_crs_other_residency: boolean | null } | null>(null);

  useEffect(() => {
    async function load() {
      if (!saId) return;
      const { data: { user: currentUser } } = await supabase.auth.getUser();
      if (!currentUser) { setLoading(false); return; }
      const [cRes, sRes, rRes, invPRes, invRecRes, invLogRes, fnaRes, invDiscRes, famRes] = await Promise.all([
        // No .eq('adviser_id', ...) here — RLS on `clients` already scopes this
        // correctly: PRACTICE_PRINCIPAL/ADMIN see any client in the practice,
        // everyone else only their own (see adviser_full_clients policy). An
        // explicit adviser_id filter on top of that needlessly 404s a
        // principal opening a client that isn't directly assigned to them —
        // the exact bug that made this page unreachable for real practice-wide
        // clients.
        supabase.from('clients').select('*').eq('sa_id_number', saId).maybeSingle(),
        supabase.from('client_case_status').select('*').eq('sa_id_number', saId).single(),
        supabase.from('referral_events').select('event_type,created_at,metadata').eq('referrer_sa_id', saId).order('created_at', { ascending: false }).limit(10),
        supabase.from('investment_profiles').select('*').eq('sa_id_number', saId).maybeSingle(),
        supabase.from('investment_recommendations').select('*').eq('sa_id_number', saId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('investment_change_log').select('*').eq('sa_id_number', saId).order('logged_at', { ascending: false }).limit(20),
        supabase.from('fna_records').select('id,status,current_step,adviser_signed_off,lc_existing_cover,employer_group_life,lc_adviser_recommendation,dd_existing_cover,dd_adviser_recommendation,ret_system_gap,ret_target_capital,ef_existing_liquid_savings,ef_monthly_essential_expenses,ef_months_target,est_adviser_notes,lc_adviser_motivation,dd_adviser_motivation,cd_adviser_motivation,tip_adviser_motivation,pip_adviser_motivation,inv_adviser_motivation,ret_adviser_notes,updated_at,sti_vehicles_insured,sti_buildings_insured,sti_contents_insured,sti_portables_insured,sti_total_monthly,sti_uninsured_flag,sti_underinsured_flag,sti_referral_required,health_has_gap_cover,health_gap_flag,health_uninsured_flag,gross_monthly_income,inv_tfsa_lifetime_used,tax_ra_annual_contribution,inv_total_current_value,inv_offshore_exists,inv_offshore_value_zar,gap_analysis_sent_at').eq('client_sa_id', saId).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('underwriting_disclosures').select('inv_fatca_us_person,inv_crs_other_residency').eq('client_sa_id', saId).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
        supabase.from('client_family_members').select('*').eq('client_sa_id', saId),
      ]);
      const c = cRes.data as Client | null;
      if (!c) { setLoading(false); return; }
      setClient(c);
      setCs(sRes.data as CaseStatus);
      if (rRes.data) setRefEvents(rRes.data as RefEvent[]);
      if (invPRes.data) setInvProfile(invPRes.data as InvestmentProfile);
      if (fnaRes.data) setFnaRecord(fnaRes.data as FnaRecord);
      if (invDiscRes.data) setInvDisclosure(invDiscRes.data as { inv_fatca_us_person: boolean | null; inv_crs_other_residency: boolean | null });
      if (invRecRes.data) {
        setInvRec(invRecRes.data as InvestmentRec);
      }
      if (invLogRes.data) setInvLog(invLogRes.data as InvChangeLog[]);
      if (famRes.data) setFamily(famRes.data as FamilyMember[]);

      // Fetch intake profile (linked via phone number)
      if (c?.phone_number) {
        const { data: ipData } = await supabase
          .from('client_intake_profiles')
          .select(`
            q1_answer, q2_answer, q3_answer,
            complexity_score, recommended_tier, assigned_tier,
            override_triggered, override_reason,
            intake_completed_at, intake_incomplete
          `)
          .eq('client_sa_id', saId)
          .order('intake_completed_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        // Also pull estate/tax/prior flags from fna_records if available
        const { data: fnaFlags } = await supabase
          .from('fna_records')
          .select('estate_planning_flag,tax_specialist_flag,prior_adviser_flag')
          .eq('client_sa_id', saId)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (ipData) {
          setIntakeProfile({
            ...ipData,
            estate_planning_flag: fnaFlags?.estate_planning_flag ?? false,
            tax_specialist_flag:  fnaFlags?.tax_specialist_flag  ?? false,
            prior_adviser_flag:   fnaFlags?.prior_adviser_flag   ?? false,
            assigned_adviser_name: null,
          });
        }
      }

      // Fetch client documents for FNA reference panel
      const { data: docsData } = await supabase
        .from('client_documents')
        .select('document_type,status')
        .eq('sa_id_number', saId);
      if (docsData) setClientDocs(docsData as {document_type: string; status: string}[]);

      // Fetch calculated health score from view (best-effort; view may not exist yet)
      try {
        const { data: hsData } = await supabase
          .from('client_health_scores')
          .select('health_score,health_status')
          .eq('sa_id_number', saId)
          .maybeSingle();
        if (hsData) setHealthScore({ score: hsData.health_score, status: hsData.health_status });
      } catch { /* view not yet created */ }

      // Fetch benefits statement files uploaded by client
      const { data: filesData } = await supabase.storage
        .from('benefits-statements')
        .list(saId);
      if (filesData) setBenefitsFiles(filesData.filter(f => f.name !== '.emptyFolderPlaceholder'));

      setLoading(false);
    }
    load();
  }, [saId]);

  if (loading) return (
    <div className="px-4 pt-6 max-w-lg mx-auto space-y-4">
      {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-28 card animate-pulse" />)}
    </div>
  );

  if (!client) return (
    <div className="px-4 pt-6 max-w-lg mx-auto">
      <div className="card p-8 text-center">
        <div className="text-[#4A6B5E] text-sm">Client not found.</div>
        <button onClick={() => navigate('/pipeline')} className="btn-ghost mt-3">← Back</button>
      </div>
    </div>
  );

  const stage = cs?.current_stage;
  const stageLabel = stage ? (STAGE_LABELS[stage] || stage) : 'Not started';

  const TABS: { key: Tab; label: string }[] = [
    { key: 'profile',      label: 'Profile' },
    { key: 'info',         label: 'Info' },
    { key: 'intake',       label: 'Intake' },
    { key: 'fna',          label: 'FNA' },
    { key: 'disclosure',   label: 'Disclosure' },
    { key: 'quotes',       label: 'Quotes' },
    { key: 'underwriting', label: 'UW' },
    { key: 'investment',   label: 'Invest' },
    { key: 'family',    label: 'Family' },
    { key: 'tasks',     label: 'Tasks' },
    { key: 'meetings',  label: 'Meet' },
    { key: 'shield',    label: '🛡 Shield' },
    { key: 'comms',     label: '💬 Comms' },
  ];

  return (
    <div className="px-4 pt-4 pb-4 max-w-lg mx-auto">
      {/* Back + actions */}
      <div className="flex items-center justify-between mb-4">
        <button onClick={() => navigate(-1)} className="text-[#4A6B5E] hover:text-white text-sm transition-colors">
          ← Back
        </button>
        <div className="flex gap-2">
          <button onClick={() => navigate(`/clients/${saId}/activity`)}
            className="text-xs px-3 py-1.5 border border-[#2D4A3E] rounded-lg text-[#4A6B5E] hover:text-white hover:border-[#059669] transition-colors">
            Log Activity
          </button>
          <button onClick={() => navigate(`/clients/${saId}/stage`)}
            className="text-xs px-3 py-1.5 bg-[#059669] rounded-lg text-white font-semibold hover:bg-[#047857] transition-colors">
            Update Stage
          </button>
        </div>
      </div>

      {/* Name + stage banner */}
      <div className="card p-5 mb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-white font-bold text-lg leading-snug">
              {client.full_name || <span className="text-[#4A6B5E] italic">No name captured</span>}
            </div>
            <div className="text-[#4A6B5E] text-xs font-mono mt-0.5">{client.sa_id_number}</div>
          </div>
          {(healthScore || client.wellness_score != null) && (() => {
            const s = healthScore?.score ?? client.wellness_score!;
            const col = s >= 70 ? '#34D399' : s >= 40 ? '#F59E0B' : '#EF4444';
            const r = 20, cx = 26, cy = 26, sw = 5;
            const circ = 2 * Math.PI * r;
            return (
              <div className="flex-shrink-0 flex flex-col items-center gap-0.5 px-3 py-2 rounded-xl"
                style={{background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.07)'}}>
                <svg viewBox="0 0 52 52" className="w-12 h-12">
                  <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={sw} />
                  <circle cx={cx} cy={cy} r={r} fill="none"
                    stroke={col} strokeWidth={sw} strokeLinecap="round"
                    strokeDasharray={`${(s / 100) * circ} ${circ}`}
                    strokeDashoffset={circ * 0.25} />
                  <text x={cx} y={cy + 4} textAnchor="middle" fontSize="10" fontWeight="800"
                    fontFamily="-apple-system,sans-serif" fill={col}>{s}</text>
                </svg>
                <div className="text-[8px] font-bold uppercase tracking-wide" style={{color:'rgba(255,255,255,0.3)'}}>
                  {healthScore ? 'Health' : 'Wellness'}
                </div>
              </div>
            );
          })()}
        </div>
        <div className="mt-3 pt-3 border-t border-[#2D4A3E] flex items-center justify-between">
          <div>
            <div className="label mb-0.5">Current Stage</div>
            <div className="font-semibold text-sm text-[#34D399]">{stageLabel}</div>
          </div>
          {cs?.policy_number && (
            <div className="text-right">
              <div className="label mb-0.5">Policy #</div>
              <div className="text-white text-sm font-mono">{cs.policy_number}</div>
            </div>
          )}
        </div>
      </div>

      {/* Tab strip */}
      <div className="flex gap-1 mb-4 bg-[#1A2E26] rounded-xl p-1 overflow-x-auto">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex-shrink-0 py-2 px-2.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              tab === t.key ? 'bg-[#059669] text-white' : 'text-[#4A6B5E] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {tab === 'profile' && (
        <ProfileTab
          client={client}
          saId={saId!}
          refEvents={refEvents}
          onClientSaved={updated => setClient(c => c ? { ...c, ...updated } as Client : c)}
        />
      )}

      {tab === 'info' && (
        <InfoTab
          saId={saId!}
          fnaRecord={fnaRecord}
          clientDocs={clientDocs}
          benefitsFiles={benefitsFiles}
        />
      )}

      {tab === 'fna' && (
        <FnaTab
          saId={saId!}
          client={client}
          cs={cs}
          fnaRecord={fnaRecord}
        />
      )}

      {tab === 'disclosure' && (
        <DisclosureTab saId={saId!} fnaRecord={fnaRecord} />
      )}

      {tab === 'quotes' && (
        <QuotesTab cs={cs} client={client} />
      )}

      {tab === 'underwriting' && (
        <UnderwritingTab cs={cs} />
      )}

      {tab === 'investment' && (
        <InvestmentTab
          saId={saId!}
          client={client}
          invProfile={invProfile}
          initialInvRec={invRec}
          initialInvLog={invLog}
          fnaRecord={fnaRecord}
          invDisclosure={invDisclosure}
        />
      )}

      {tab === 'intake' && (
        <IntakeTab intakeProfile={intakeProfile} />
      )}

      {tab === 'family' && (
        <FamilyTab
          family={family}
          clientSaId={saId!}
          clientName={client?.full_name ?? ''}
          adviserName={client?.adviser_name ?? ''}
        />
      )}

      {tab === 'tasks' && <TasksTab saId={saId!} />}

      {tab === 'meetings' && <CrmMeetingsTab saId={saId!} />}

      {tab === 'shield' && (
        <ShieldTab
          clientSaId={saId!}
          clientId={client.id!}
          willDocumentUrl={client.will_document_url}
        />
      )}

      {tab === 'comms' && (
        <CommsTab clientSaId={saId!} clientId={client.id!} />
      )}
    </div>
  );
}
