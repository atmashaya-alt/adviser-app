import { useEffect, useState, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

// ── Types ─────────────────────────────────────────────────────────────────────

type LeadClient = {
  sa_id_number: string;
  full_name: string | null;
  phone_number: string | null;
  lead_source: string | null;
  created_at: string | null;
};

type CaseRow = {
  sa_id_number: string;
  current_stage: string;
  full_name: string;
};

type AttentionCategory = 'APPOINTMENT' | 'AUTHENTICATION' | 'UNDERWRITING' | 'QUOTING' | 'SIGNATURE' | 'SUBMISSION' | 'FNA';
type Urgency = 'normal' | 'warning' | 'overdue';

type AttentionItem = {
  id: string;
  category: AttentionCategory;
  clientName: string;
  saId: string | null;
  description: string;
  since: string;
  href: string;
  urgency: Urgency;
};

const URGENCY_RANK: Record<Urgency, number> = { overdue: 0, warning: 1, normal: 2 };
const URGENCY_STYLE: Record<Urgency, { dot: string; label: string }> = {
  overdue: { dot: '#EF4444', label: 'Overdue' },
  warning: { dot: '#F59E0B', label: 'Approaching target' },
  normal:  { dot: '', label: '' },
};

function hoursSince(iso: string) { return (Date.now() - new Date(iso).getTime()) / 3600000; }
function urgencyTier(sinceIso: string, targetHours: number): Urgency {
  const elapsed = hoursSince(sinceIso);
  if (elapsed >= targetHours) return 'overdue';
  if (elapsed >= targetHours * 0.7) return 'warning';
  return 'normal';
}
function fmtElapsed(sinceIso: string): string {
  const h = hoursSince(sinceIso);
  if (h < 24) return `${Math.floor(h)}h`;
  return `${Math.floor(h / 24)}d`;
}

type FollowUp = {
  id: string;
  client_sa_id: string;
  client_name?: string;
  title: string;
  scheduled_at: string;
  response?: 'QUOTING' | 'NOT_READY' | 'NOT_INTERESTED' | null;
  responded_at?: string;
};

// ── Funnel config ─────────────────────────────────────────────────────────────

const FUNNEL = [
  {
    key: 'fact_finding',
    label: 'Fact Find',
    sublabel: '1st Appt',
    color: '#0891B2',
    stages: ['PROFILE_CREATED', 'INFO_GATHERING'],
  },
  {
    key: 'fna',
    label: 'FNA',
    sublabel: 'Analysis',
    color: '#7C3AED',
    stages: ['FNA_IN_PROGRESS', 'FNA_COMPLETE'],
  },
  {
    key: 'quotes',
    label: 'Quotes',
    sublabel: 'Quoting',
    color: '#D97706',
    stages: ['QUOTES_REQUESTED', 'QUOTES_RECEIVED'],
  },
  {
    key: 'presentations',
    label: 'Present',
    sublabel: '2nd Appt',
    color: '#2563EB',
    stages: ['RECOMMENDATION_PRESENTED', 'SOLUTION_SELECTED'],
  },
  {
    key: 'pending',
    label: 'Pending',
    sublabel: 'Submitted',
    color: '#F59E0B',
    stages: [
      'DOCUMENTS_SUBMITTED', 'MEDICALS_REQUESTED', 'MEDICALS_COMPLETE',
      'CASE_SUBMITTED', 'UNDERWRITING', 'UNDERWRITING_DECISION',
    ],
  },
  {
    key: 'sales',
    label: 'Sales',
    sublabel: 'Issued',
    color: '#059669',
    stages: ['POLICY_ISSUED', 'FIRST_PREMIUM', 'POLICY_ACTIVE'],
  },
  {
    key: 'no_sale',
    label: 'No Sale',
    sublabel: 'Closed out',
    color: '#DC2626',
    stages: ['NO_SALE'],
  },
] as const;

const ALL_FUNNEL_STAGES: string[] = FUNNEL.flatMap(f => [...f.stages]);

const STAGE_TO_GROUP: Record<string, typeof FUNNEL[number]> = Object.fromEntries(
  FUNNEL.flatMap(f => (f.stages as readonly string[]).map(s => [s, f]))
);

// ── Monthly goal ──────────────────────────────────────────────────────────────

const MONTHLY_SEEN_GOAL = 100;

// ── Needs Attention meta ──────────────────────────────────────────────────────

const ATTENTION_META: Record<AttentionCategory, { label: string; icon: string; color: string }> = {
  APPOINTMENT:    { label: 'Appointment',    icon: '📅', color: '#0891B2' },
  AUTHENTICATION: { label: 'Authentication', icon: '🔐', color: '#7C3AED' },
  UNDERWRITING:   { label: 'Underwriting',   icon: '🩺', color: '#DC2626' },
  QUOTING:        { label: 'Quoting',        icon: '💬', color: '#D97706' },
  SIGNATURE:      { label: 'Signature',      icon: '✍️', color: '#2563EB' },
  SUBMISSION:     { label: 'Submission',     icon: '📤', color: '#059669' },
  FNA:            { label: 'FNA',            icon: '📊', color: '#6366F1' },
};

// ── Sub-components ────────────────────────────────────────────────────────────

function InitialBubble({ name, color }: { name: string; color: string }) {
  return (
    <div className="w-9 h-9 rounded-full flex items-center justify-center text-sm font-black flex-shrink-0"
      style={{ background: `${color}22`, color, border: `1.5px solid ${color}40` }}>
      {name?.charAt(0)?.toUpperCase() || '?'}
    </div>
  );
}

function PulseCard({ value, label, color, sub, onClick }: {
  value: number | string; label: string; color: string; sub?: string; onClick?: () => void;
}) {
  return (
    <button onClick={onClick}
      className="flex-shrink-0 flex flex-col justify-between p-4 rounded-2xl text-left active:scale-[0.97] transition-transform"
      style={{ background: '#0C1912', border: `1px solid ${color}22`, width: 140, minHeight: 90 }}>
      <div className="text-[32px] font-black leading-none tabular-nums" style={{ color }}>{value}</div>
      <div className="mt-auto pt-2">
        <div className="text-[11px] font-semibold" style={{ color: 'rgba(255,255,255,0.6)' }}>{label}</div>
        {sub && <div className="text-[9px] mt-0.5" style={{ color: 'rgba(255,255,255,0.22)' }}>{sub}</div>}
      </div>
    </button>
  );
}

function PipelineBars({ data }: { data: { key: string; label: string; color: string; count: number }[] }) {
  const active = data.filter(d => d.count > 0);
  const max = Math.max(...active.map(d => d.count), 1);
  const total = active.reduce((s, d) => s + d.count, 0);
  if (total === 0) return null;
  return (
    <div className="card p-4">
      <div className="flex items-baseline justify-between mb-4">
        <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: '#4A6B5E' }}>Pipeline Funnel</span>
        <span className="font-black text-white text-sm tabular-nums">{total}<span className="font-normal text-xs ml-1" style={{ color: 'rgba(255,255,255,0.3)' }}>active</span></span>
      </div>
      <div className="flex items-end gap-2" style={{ height: 72 }}>
        {active.map(d => (
          <div key={d.key} className="flex-1 flex flex-col items-center gap-1">
            <span className="text-[11px] font-black tabular-nums" style={{ color: d.color }}>{d.count}</span>
            <div className="w-full rounded-t-lg transition-all duration-500" style={{
              background: `${d.color}`, height: `${Math.round((d.count / max) * 48) + 4}px`, opacity: 0.85,
            }} />
          </div>
        ))}
      </div>
      <div className="flex items-start gap-2 mt-2">
        {active.map(d => (
          <div key={d.key} className="flex-1 text-center">
            <span className="text-[8px] font-bold uppercase tracking-wide block" style={{ color: 'rgba(255,255,255,0.3)' }}>{d.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ActionPill({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className="flex flex-col items-center gap-1.5 active:scale-95 transition-transform"
      style={{ minWidth: 64 }}>
      <div className="w-12 h-12 rounded-2xl flex items-center justify-center text-xl"
        style={{ background: '#0C1912', border: '1px solid rgba(255,255,255,0.08)' }}>
        {icon}
      </div>
      <span className="text-[9px] font-semibold uppercase tracking-wide" style={{ color: 'rgba(255,255,255,0.4)' }}>{label}</span>
    </button>
  );
}

function PriorityCard({ item, onClick }: { item: AttentionItem; onClick: () => void }) {
  const meta = ATTENTION_META[item.category];
  const isOverdue = item.urgency === 'overdue';
  const accentCol = isOverdue ? '#EF4444' : '#F59E0B';
  const elapsed = fmtElapsed(item.since);
  return (
    <button onClick={onClick}
      className="w-full flex items-start gap-3 p-3.5 rounded-2xl text-left active:scale-[0.98] transition-transform"
      style={{ background: '#0C1912', border: `1px solid ${accentCol}25`, borderLeft: `3px solid ${accentCol}` }}>
      <InitialBubble name={item.clientName} color={meta.color} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 mb-1 flex-wrap">
          <span className="text-[13px] font-bold text-white truncate">{item.clientName}</span>
          <span className="text-[8px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded flex-shrink-0"
            style={{ background: `${meta.color}18`, color: meta.color }}>{meta.label}</span>
        </div>
        <p className="text-[11px] leading-snug mb-1.5" style={{ color: 'rgba(255,255,255,0.45)' }}>{item.description}</p>
        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded"
          style={{ background: `${accentCol}18`, color: accentCol }}>{isOverdue ? `${elapsed} overdue` : 'Due soon'}</span>
      </div>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" className="flex-shrink-0 mt-1">
        <path d="M9 18l6-6-6-6" stroke="rgba(255,255,255,0.18)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </button>
  );
}

function AttentionFeed({ items, onNavigate, expanded, setExpanded }: {
  items: AttentionItem[];
  onNavigate: (href: string) => void;
  expanded: boolean;
  setExpanded: (v: boolean) => void;
}) {
  const visible = expanded ? items : items.slice(0, 6);
  if (items.length === 0) return null;
  return (
    <div className="card overflow-hidden">
      <div className="px-4 pt-4 pb-3 flex items-center justify-between"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: '#4A6B5E' }}>Work Queue</span>
          <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full text-white" style={{ background: '#1A3028' }}>{items.length}</span>
        </div>
        {items.length > 6 && (
          <button onClick={() => setExpanded(!expanded)}
            className="text-[11px] font-semibold"
            style={{ color: '#C9A96E' }}>
            {expanded ? 'Show less' : `+${items.length - 6} more`}
          </button>
        )}
      </div>
      <div>
        {visible.map((item, idx) => {
          const meta = ATTENTION_META[item.category];
          const dot = item.urgency !== 'normal' ? URGENCY_STYLE[item.urgency].dot : meta.color;
          return (
            <button key={item.id} onClick={() => onNavigate(item.href)}
              className="w-full flex items-center gap-3 px-4 py-3.5 text-left active:bg-white/[0.03]"
              style={{ borderBottom: idx < visible.length - 1 ? '1px solid rgba(255,255,255,0.04)' : 'none' }}>
              <InitialBubble name={item.clientName} color={dot} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 mb-0.5">
                  <p className="text-[13px] font-semibold text-white truncate leading-tight">{item.clientName}</p>
                  <span className="text-[8px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded flex-shrink-0"
                    style={{ background: `${meta.color}18`, color: meta.color }}>{meta.label}</span>
                </div>
                <p className="text-[11px] leading-snug truncate" style={{ color: 'rgba(255,255,255,0.38)' }}>{item.description}</p>
              </div>
              <div className="flex flex-col items-end flex-shrink-0 gap-1">
                {item.urgency !== 'normal' && (
                  <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-full"
                    style={{ background: `${dot}18`, color: dot }}>
                    {item.urgency === 'overdue' ? `${fmtElapsed(item.since)} late` : 'Soon'}
                  </span>
                )}
                <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.18)' }}>{fmtElapsed(item.since)}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const navigate = useNavigate();

  const [name, setName]             = useState('');
  const [leads, setLeads]           = useState<LeadClient[]>([]);
  const [cases, setCases]           = useState<CaseRow[]>([]);
  const [attentionItems, setAttentionItems] = useState<AttentionItem[]>([]);
  const [loading, setLoading]       = useState(true);
  const [followUps, setFollowUps]   = useState<FollowUp[]>([]);
  const [attExpanded, setAttExpanded] = useState(false);

  const loadAttentionItems = useCallback(async (uid: string, nameMap: Record<string, string>) => {
    try {
      const [apptRes, consentRes, uwRes, caseRes, sigRes, apptBookedRes] = await Promise.all([
        supabase.from('appointment_requests')
          .select('id,requester_name,requester_sa_id,status,created_at')
          .eq('adviser_id', uid).in('status', ['PENDING', 'RESCHEDULED']),
        supabase.from('consent_requests')
          .select('id,sa_id_number,permissions,status,created_at')
          .eq('adviser_id', uid).eq('status', 'PENDING'),
        supabase.from('underwriting_disclosures')
          .select('id,client_sa_id,disclosure_complete,client_confirmed,disclosure_completed_at,updated_at')
          .eq('adviser_id', uid),
        supabase.from('client_case_status')
          .select('sa_id_number,current_stage,profile_created_at,fna_started_at,fna_complete_at,quotes_requested_at,quotes_received_at,quotes_confirmed_at,recommendation_presented_at,solution_selected_at,documents_submitted_at,medicals_requested_at,medicals_complete_at,case_submitted_at,underwriting_started_at,underwriting_decision_at,policy_issued_at,first_premium_at,policy_active_at'),
        supabase.from('signature_requests')
          .select('id,sa_id_number,client_full_name,title,status,expires_at,created_at')
          .eq('adviser_id', uid).eq('status', 'PENDING'),
        supabase.from('adviser_appointments')
          .select('client_sa_id')
          .eq('adviser_id', uid).neq('status', 'CANCELLED'),
      ]);

      const items: AttentionItem[] = [];
      const myClients = new Set(Object.keys(nameMap));
      const bookedSaIds = new Set((apptBookedRes.data || []).map((a: { client_sa_id: string }) => a.client_sa_id));

      (apptRes.data || []).forEach((a: { id: string; requester_name: string; requester_sa_id: string | null; status: string; created_at: string }) => {
        items.push({
          id: `appt-${a.id}`, category: 'APPOINTMENT',
          clientName: a.requester_name || nameMap[a.requester_sa_id || ''] || 'Unknown',
          saId: a.requester_sa_id,
          description: a.status === 'RESCHEDULED' ? 'Reschedule proposed — needs your confirmation' : 'New appointment request awaiting response',
          since: a.created_at, href: '/calendar', urgency: 'normal',
        });
      });

      (consentRes.data || []).forEach((c: { id: string; sa_id_number: string; permissions: string[] | null; created_at: string }) => {
        const count = (c.permissions || []).length;
        items.push({
          id: `auth-${c.id}`, category: 'AUTHENTICATION',
          clientName: nameMap[c.sa_id_number] || c.sa_id_number, saId: c.sa_id_number,
          description: `Awaiting client response — ${count} consent item${count !== 1 ? 's' : ''}`,
          since: c.created_at, href: '/auth-requests', urgency: 'normal',
        });
      });

      const discByClient = new Map<string, { id: string; disclosure_complete: boolean; client_confirmed: boolean; disclosure_completed_at: string | null; updated_at: string }>();
      (uwRes.data || []).forEach((u: { id: string; client_sa_id: string; disclosure_complete: boolean; client_confirmed: boolean; disclosure_completed_at: string | null; updated_at: string }) => {
        discByClient.set(u.client_sa_id, u);
        if (u.disclosure_complete && !u.client_confirmed) {
          const since = u.disclosure_completed_at || u.updated_at;
          items.push({
            id: `uw-${u.id}`, category: 'UNDERWRITING',
            clientName: nameMap[u.client_sa_id] || u.client_sa_id, saId: u.client_sa_id,
            description: `Disclosures sent ${fmtElapsed(since)} ago — client hasn't confirmed in Covey yet`,
            since, href: `/clients/${u.client_sa_id}`,
            urgency: urgencyTier(since, 3),
          });
        }
      });

      (caseRes.data || []).forEach((c: {
        sa_id_number: string; current_stage: string; profile_created_at: string | null;
        fna_started_at: string | null; fna_complete_at: string | null;
        quotes_requested_at: string | null; quotes_received_at: string | null; quotes_confirmed_at: string | null;
        recommendation_presented_at: string | null; solution_selected_at: string | null;
        documents_submitted_at: string | null; medicals_requested_at: string | null; medicals_complete_at: string | null;
        case_submitted_at: string | null; underwriting_started_at: string | null; underwriting_decision_at: string | null;
        policy_issued_at: string | null; first_premium_at: string | null; policy_active_at: string | null;
      }) => {
        if (!myClients.has(c.sa_id_number)) return;
        const clientName = nameMap[c.sa_id_number] || c.sa_id_number;

        if (c.current_stage === 'PROFILE_CREATED' && c.profile_created_at && !bookedSaIds.has(c.sa_id_number)) {
          const elapsedH = hoursSince(c.profile_created_at);
          if (elapsedH >= 48) {
            items.push({
              id: `fna-appt-${c.sa_id_number}`, category: 'APPOINTMENT', clientName, saId: c.sa_id_number,
              description: `No first appointment booked yet — ${fmtElapsed(c.profile_created_at)} since profile created`,
              since: c.profile_created_at, href: `/clients/${c.sa_id_number}`,
              urgency: urgencyTier(c.profile_created_at, 120),
            });
          }
        }
        if (c.fna_started_at && !c.fna_complete_at) {
          items.push({
            id: `fna-turn-${c.sa_id_number}`, category: 'FNA', clientName, saId: c.sa_id_number,
            description: `FNA in progress — ${fmtElapsed(c.fna_started_at)} since started`,
            since: c.fna_started_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.fna_started_at, 48),
          });
        }
        const disc = discByClient.get(c.sa_id_number);
        if (c.fna_complete_at && !disc?.disclosure_complete) {
          items.push({
            id: `fna-disc-${c.sa_id_number}`, category: 'UNDERWRITING', clientName, saId: c.sa_id_number,
            description: `FNA complete ${fmtElapsed(c.fna_complete_at)} ago — disclosures not yet sent to client`,
            since: c.fna_complete_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.fna_complete_at, 24),
          });
        }
        if (c.quotes_requested_at && !c.quotes_received_at) {
          items.push({
            id: `quote-${c.sa_id_number}`, category: 'QUOTING', clientName, saId: c.sa_id_number,
            description: 'Quotes requested — follow up with insurer(s)',
            since: c.quotes_requested_at, href: `/clients/${c.sa_id_number}`, urgency: 'normal',
          });
        }
        if (c.quotes_received_at && !c.quotes_confirmed_at && !c.recommendation_presented_at) {
          items.push({
            id: `quote-confirm-${c.sa_id_number}`, category: 'QUOTING', clientName, saId: c.sa_id_number,
            description: `Quotes received ${fmtElapsed(c.quotes_received_at)} ago — client hasn't confirmed review yet`,
            since: c.quotes_received_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.quotes_received_at, 72),
          });
        }
        if (c.recommendation_presented_at && !c.solution_selected_at) {
          items.push({
            id: `decision-${c.sa_id_number}`, category: 'QUOTING', clientName, saId: c.sa_id_number,
            description: `Recommendation presented ${fmtElapsed(c.recommendation_presented_at)} ago — awaiting client decision`,
            since: c.recommendation_presented_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.recommendation_presented_at, 72),
          });
        }
        if (c.solution_selected_at && !c.policy_active_at) {
          items.push({
            id: `placement-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `${fmtElapsed(c.solution_selected_at)} since solution selected — target is 15–20 days to policy active`,
            since: c.solution_selected_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.solution_selected_at, 480),
          });
        }
        if (c.documents_submitted_at && !c.case_submitted_at) {
          items.push({
            id: `sub1-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `Documents in ${fmtElapsed(c.documents_submitted_at)} ago — case not yet submitted to insurer`,
            since: c.documents_submitted_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.documents_submitted_at, 24),
          });
        }
        if (c.medicals_requested_at && !c.medicals_complete_at) {
          items.push({
            id: `medicals-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `Medical assessment requested ${fmtElapsed(c.medicals_requested_at)} ago — not yet complete`,
            since: c.medicals_requested_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.medicals_requested_at, 120),
          });
        }
        if (c.case_submitted_at && !c.underwriting_started_at) {
          items.push({
            id: `sub2-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `Case submitted ${fmtElapsed(c.case_submitted_at)} ago — underwriting not yet started`,
            since: c.case_submitted_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.case_submitted_at, 72),
          });
        }
        if (c.underwriting_started_at && !c.underwriting_decision_at) {
          items.push({
            id: `uw-decision-${c.sa_id_number}`, category: 'UNDERWRITING', clientName, saId: c.sa_id_number,
            description: `Underwriting started ${fmtElapsed(c.underwriting_started_at)} ago — no decision yet`,
            since: c.underwriting_started_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.underwriting_started_at, 168),
          });
        }
        if (c.underwriting_decision_at && !c.policy_issued_at) {
          items.push({
            id: `policy-issue-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `Underwriting decision ${fmtElapsed(c.underwriting_decision_at)} ago — policy not yet issued`,
            since: c.underwriting_decision_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.underwriting_decision_at, 72),
          });
        }
        if (c.policy_issued_at && !c.first_premium_at) {
          items.push({
            id: `first-premium-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `Policy issued ${fmtElapsed(c.policy_issued_at)} ago — first premium not yet collected`,
            since: c.policy_issued_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.policy_issued_at, 72),
          });
        }
      });

      (sigRes.data || []).forEach((s: { id: string; sa_id_number: string; client_full_name: string | null; title: string; expires_at: string | null; created_at: string }) => {
        const expiringSoon = !!s.expires_at && new Date(s.expires_at).getTime() - Date.now() < 3 * 24 * 60 * 60 * 1000;
        items.push({
          id: `sig-${s.id}`, category: 'SIGNATURE',
          clientName: s.client_full_name || nameMap[s.sa_id_number] || s.sa_id_number, saId: s.sa_id_number,
          description: expiringSoon ? `${s.title} — signature request expiring soon` : `${s.title} — awaiting client signature`,
          since: s.created_at, href: `/clients/${s.sa_id_number}`,
          urgency: expiringSoon ? 'warning' : 'normal',
        });
      });

      items.sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency] || new Date(a.since).getTime() - new Date(b.since).getTime());
      setAttentionItems(items);
    } catch { /* one of the source tables not yet reachable */ }
  }, []);

  useEffect(() => {
    async function load() {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      const uid = user?.id || '';

      const [leadsRes, casesRes, namesRes] = await Promise.all([
        supabase.from('clients').select('sa_id_number,full_name,phone_number,lead_source,created_at')
          .eq('status', 'LEAD').eq('adviser_id', uid).order('created_at', { ascending: false }),
        supabase.from('client_case_status').select('sa_id_number,current_stage'),
        supabase.from('clients').select('sa_id_number,full_name'),
      ]);
      setName(user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Adviser');
      setLeads((leadsRes.data || []) as LeadClient[]);

      const nameMap: Record<string, string> = {};
      ((namesRes.data || []) as { sa_id_number: string; full_name: string | null }[])
        .forEach(c => { nameMap[c.sa_id_number] = c.full_name || c.sa_id_number; });

      setCases(
        ((casesRes.data || []) as { sa_id_number: string; current_stage: string }[])
          .map(c => ({ ...c, full_name: nameMap[c.sa_id_number] || c.sa_id_number }))
      );

      if (uid) await loadAttentionItems(uid, nameMap);

      try {
        const { data: fuData } = await supabase
          .from('client_notifications')
          .select('id,client_sa_id,title,scheduled_at,response,responded_at')
          .eq('adviser_id', uid)
          .order('scheduled_at', { ascending: false });
        if (fuData) {
          const saIds = [...new Set((fuData as FollowUp[]).map(f => f.client_sa_id))];
          const { data: clientNames } = await supabase
            .from('clients')
            .select('sa_id_number,full_name')
            .in('sa_id_number', saIds);
          const nm: Record<string, string> = {};
          (clientNames ?? []).forEach((c: { sa_id_number: string; full_name: string }) => {
            nm[c.sa_id_number] = c.full_name;
          });
          setFollowUps((fuData as FollowUp[]).map(f => ({ ...f, client_name: nm[f.client_sa_id] ?? f.client_sa_id })));
        }
      } catch { /* table not yet created */ }

      setLoading(false);
    }
    load();
  }, [loadAttentionItems]);

  // ── Computed ───────────────────────────────────────────────────────────────

  const activePipeline = useMemo(
    () => cases.filter(c => ALL_FUNNEL_STAGES.includes(c.current_stage)).length,
    [cases],
  );

  const issuedClients = useMemo(
    () => cases.filter(c => (['POLICY_ISSUED','FIRST_PREMIUM','POLICY_ACTIVE'] as string[]).includes(c.current_stage)),
    [cases],
  );

  const overdueCount = useMemo(
    () => attentionItems.filter(i => i.urgency === 'overdue').length,
    [attentionItems],
  );

  const priorityItems = useMemo(
    () => attentionItems.filter(i => i.urgency === 'overdue' || i.urgency === 'warning').slice(0, 3),
    [attentionItems],
  );

  const funnelData = useMemo(() => {
    const stageCounts: Record<string, number> = {};
    cases.forEach(c => { stageCounts[c.current_stage] = (stageCounts[c.current_stage] || 0) + 1; });
    return FUNNEL.map(f => ({
      ...f,
      count: (f.stages as readonly string[]).reduce((s, st) => s + (stageCounts[st] || 0), 0),
    }));
  }, [cases]);

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const dateStr = now.toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' });
  const firstName = name.split(' ')[0];

  // ── Loading ────────────────────────────────────────────────────────────────

  const goalPct = Math.min((activePipeline / MONTHLY_SEEN_GOAL) * 100, 100);
  const goalColor = activePipeline >= MONTHLY_SEEN_GOAL ? '#34D399' : activePipeline >= MONTHLY_SEEN_GOAL * 0.5 ? '#D97706' : '#C9A96E';

  if (loading) return (
    <div className="px-4 pt-6 max-w-lg mx-auto space-y-4">
      <div className="h-20 rounded-2xl animate-pulse" style={{ background: '#0C1912' }} />
      <div className="flex gap-3 overflow-hidden">
        {[1,2,3,4].map(i => <div key={i} className="h-24 rounded-2xl animate-pulse flex-shrink-0" style={{ background: '#0C1912', width: 140 }} />)}
      </div>
      {[1,2,3].map(i => <div key={i} className="h-20 rounded-2xl animate-pulse" style={{ background: '#0C1912' }} />)}
    </div>
  );

  return (
    <div className="pt-5 pb-16 max-w-lg mx-auto space-y-4">

      {/* ── Greeting ──────────────────────────────────────────────────── */}
      <div className="px-4">
        <p className="text-[10px] font-semibold mb-1 uppercase tracking-widest" style={{ color: '#2D4A3E' }}>{dateStr}</p>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-black tracking-tight leading-snug" style={{ color: 'rgba(255,255,255,0.5)' }}>{greeting},</h1>
            <h1 className="text-[28px] font-black tracking-tight leading-none" style={{ color: '#C9A96E' }}>{firstName}.</h1>
          </div>
          <button onClick={() => navigate('/clients/new')}
            className="flex-shrink-0 text-sm font-bold px-5 py-2.5 rounded-2xl active:scale-95 transition-transform"
            style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: 'white', boxShadow: '0 4px 16px rgba(5,150,105,0.3)' }}>
            + New
          </button>
        </div>
      </div>

      {/* ── Quick actions ─────────────────────────────────────────────── */}
      <div className="px-4 flex gap-5">
        <ActionPill icon="👥" label="Clients"  onClick={() => navigate('/clients')} />
        <ActionPill icon="📅" label="Calendar" onClick={() => navigate('/calendar')} />
        <ActionPill icon="✅" label="Tasks"    onClick={() => navigate('/tasks')} />
        <ActionPill icon="📊" label="Pipeline" onClick={() => navigate('/pipeline')} />
        <ActionPill icon="🔔" label="Inbox"    onClick={() => navigate('/inbox')} />
      </div>

      {/* ── Pulse metrics (horizontal scroll) ────────────────────────── */}
      <div className="flex gap-3 px-4 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
        <PulseCard value={activePipeline} label="Active pipeline" sub="in stages" color="#C9A96E" onClick={() => navigate('/pipeline')} />
        <PulseCard value={overdueCount}   label="Overdue items"   sub="need action" color={overdueCount > 0 ? '#EF4444' : '#34D399'} />
        <PulseCard value={issuedClients.length} label="Protected" sub="policies in force" color="#34D399" onClick={() => navigate('/clients')} />
        <PulseCard value={leads.length}   label="Leads"           sub="not yet seen" color="#60A5FA" onClick={() => navigate('/clients')} />
      </div>

      {/* ── Monthly goal bar ──────────────────────────────────────────── */}
      <div className="mx-4 card p-4">
        <div className="flex items-center justify-between mb-2.5">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-widest mb-0.5" style={{ color: '#4A6B5E' }}>Monthly Goal</p>
            <p className="font-black text-white text-lg leading-none tabular-nums">
              {activePipeline}
              <span className="font-normal text-xs ml-1" style={{ color: 'rgba(255,255,255,0.25)' }}>/ {MONTHLY_SEEN_GOAL}</span>
            </p>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-black tabular-nums" style={{ color: goalColor }}>
              {Math.round(goalPct)}%
            </div>
            <div className="text-[9px]" style={{ color: 'rgba(255,255,255,0.2)' }}>{Math.max(MONTHLY_SEEN_GOAL - activePipeline, 0)} to go</div>
          </div>
        </div>
        <div className="relative h-2.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.05)' }}>
          <div className="h-full rounded-full transition-all duration-700" style={{ width: `${goalPct}%`, background: goalColor }} />
        </div>
      </div>

      {/* ── Needs action ──────────────────────────────────────────────── */}
      {priorityItems.length > 0 && (
        <div className="px-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
            <span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: '#EF4444' }}>
              Needs Action · {priorityItems.length} flagged
            </span>
          </div>
          {priorityItems.map(item => (
            <PriorityCard key={item.id} item={item} onClick={() => navigate(item.href)} />
          ))}
        </div>
      )}

      {/* ── Pipeline funnel bars ──────────────────────────────────────── */}
      <div className="mx-4">
        <PipelineBars data={funnelData} />
      </div>

      {/* ── Work queue / attention feed ───────────────────────────────── */}
      <div className="mx-4">
        <AttentionFeed
          items={attentionItems}
          onNavigate={navigate}
          expanded={attExpanded}
          setExpanded={setAttExpanded}
        />
      </div>

      {/* ── Recent leads ──────────────────────────────────────────────── */}
      <div className="mx-4 card overflow-hidden">
        <div className="px-4 pt-4 pb-3 flex items-center justify-between"
          style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: '#4A6B5E' }}>Leads</span>
            <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full text-white" style={{ background: '#1A3028' }}>{leads.length}</span>
          </div>
          <button onClick={() => navigate('/clients/new')}
            className="text-[11px] font-bold" style={{ color: '#34D399' }}>+ Add</button>
        </div>
        {leads.length === 0 ? (
          <div className="px-4 py-6 text-center text-sm" style={{ color: 'rgba(255,255,255,0.18)' }}>No leads yet</div>
        ) : (
          <div>
            {leads.slice(0, 5).map((l, idx) => (
              <button key={l.sa_id_number} onClick={() => navigate(`/clients/${l.sa_id_number}`)}
                className="w-full flex items-center gap-3 px-4 py-3 text-left active:bg-white/[0.03]"
                style={{ borderBottom: idx < Math.min(leads.length, 5) - 1 ? '1px solid rgba(255,255,255,0.04)' : 'none' }}>
                <InitialBubble name={l.full_name || '?'} color="#60A5FA" />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-white truncate leading-tight">{l.full_name || '—'}</p>
                  <p className="text-[10px] mt-0.5" style={{ color: 'rgba(255,255,255,0.28)' }}>
                    {l.created_at ? new Date(l.created_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }) : '—'}
                    {l.phone_number ? ` · ${l.phone_number}` : ''}
                  </p>
                </div>
                {l.lead_source && (
                  <span className="text-[9px] font-semibold px-2 py-0.5 rounded-lg flex-shrink-0"
                    style={{ background: 'rgba(201,169,110,0.12)', color: '#C9A96E' }}>{l.lead_source}</span>
                )}
              </button>
            ))}
            {leads.length > 5 && (
              <button onClick={() => navigate('/clients')}
                className="w-full py-3 text-[11px] font-semibold"
                style={{ color: '#4A6B5E', borderTop: '1px solid rgba(255,255,255,0.04)' }}>
                +{leads.length - 5} more leads →
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Protected clients ─────────────────────────────────────────── */}
      {issuedClients.length > 0 && (
      <div className="mx-4 card overflow-hidden">
        <div className="px-4 pt-4 pb-3 flex items-center justify-between"
          style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: '#4A6B5E' }}>Protected Clients</span>
            <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399' }}>{issuedClients.length}</span>
          </div>
          <button onClick={() => navigate('/clients')} className="text-[11px] font-semibold" style={{ color: '#34D399' }}>All →</button>
        </div>
        <div>
          {issuedClients.slice(0, 5).map((c, idx) => (
            <button key={c.sa_id_number} onClick={() => navigate(`/clients/${c.sa_id_number}`)}
              className="w-full flex items-center gap-3 px-4 py-3 text-left active:bg-white/[0.03]"
              style={{ borderBottom: idx < Math.min(issuedClients.length, 5) - 1 ? '1px solid rgba(255,255,255,0.04)' : 'none' }}>
              <InitialBubble name={c.full_name} color="#34D399" />
              <span className="text-[13px] font-semibold text-white flex-1 text-left">{c.full_name}</span>
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-lg" style={{ background: 'rgba(52,211,153,0.1)', color: '#34D399' }}>✓ Protected</span>
            </button>
          ))}
          {issuedClients.length > 5 && (
            <button onClick={() => navigate('/clients')}
              className="w-full py-3 text-[11px] font-semibold"
              style={{ color: '#4A6B5E', borderTop: '1px solid rgba(255,255,255,0.04)' }}>
              +{issuedClients.length - 5} more →
            </button>
          )}
        </div>
      </div>
      )}

      {/* ── FNA Follow-up List ────────────────────────────────────────── */}
      {followUps.length > 0 && (() => {
        const quoting       = followUps.filter(f => f.response === 'QUOTING');
        const noResponse    = followUps.filter(f => !f.response && new Date(f.scheduled_at) <= new Date());
        const notReady      = followUps.filter(f => f.response === 'NOT_READY');
        const notInterested = followUps.filter(f => f.response === 'NOT_INTERESTED');
        const groups = [
          { key: 'quoting',       label: 'Requested Quoting',  items: quoting,       color: '#34D399', bg: 'rgba(52,211,153,0.07)',  icon: '✓' },
          { key: 'noResponse',    label: 'No Response',        items: noResponse,    color: '#FBBF24', bg: 'rgba(251,191,36,0.07)',  icon: '⏳' },
          { key: 'notReady',      label: 'Not Ready',          items: notReady,      color: '#F97316', bg: 'rgba(249,115,22,0.07)',  icon: '⏸' },
          { key: 'notInterested', label: 'Not Interested',     items: notInterested, color: '#F87171', bg: 'rgba(248,113,113,0.07)', icon: '✗' },
        ].filter(g => g.items.length > 0);
        return (
          <div className="mx-4 card overflow-hidden">
            <div className="px-4 pt-4 pb-3 flex items-center justify-between"
              style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <div className="flex items-center gap-2">
                <span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: '#4A6B5E' }}>FNA Follow-ups</span>
                {noResponse.length > 0 && <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full" style={{ background: 'rgba(251,191,36,0.15)', color: '#FBBF24' }}>{noResponse.length} no reply</span>}
              </div>
            </div>
            {groups.map(g => (
              <div key={g.key}>
                <div className="px-4 py-1.5 flex items-center gap-2"
                  style={{ borderTop: '1px solid rgba(255,255,255,0.05)', background: g.bg }}>
                  <span className="text-[9px] font-bold uppercase tracking-widest" style={{ color: g.color }}>
                    {g.icon} {g.label} · {g.items.length}
                  </span>
                </div>
                {g.items.map((f, idx) => (
                  <button key={f.id}
                    onClick={() => navigate(`/clients/${f.client_sa_id}`)}
                    className="w-full flex items-center justify-between px-4 py-3 text-left transition-colors active:bg-white/5"
                    style={{ borderBottom: idx < g.items.length - 1 ? '1px solid rgba(255,255,255,0.04)' : 'none' }}>
                    <div>
                      <p className="text-[13px] font-semibold text-white">{f.client_name}</p>
                      <p className="text-[10px] mt-0.5" style={{ color: 'rgba(255,255,255,0.25)' }}>
                        {new Date(f.scheduled_at).toLocaleDateString('en-ZA', { dateStyle: 'medium' })}
                      </p>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-lg flex-shrink-0"
                      style={{ background: g.bg, color: g.color }}>
                      {g.label}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        );
      })()}

    </div>
  );
}
