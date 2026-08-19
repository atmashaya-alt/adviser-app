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
    label: 'Fact Finding',
    sublabel: '1st Appointment',
    color: '#0891B2',
    stages: ['PROFILE_CREATED', 'INFO_GATHERING'],
  },
  {
    key: 'fna',
    label: 'FNA',
    sublabel: 'Needs Analysis',
    color: '#7C3AED',
    stages: ['FNA_IN_PROGRESS', 'FNA_COMPLETE'],
  },
  {
    key: 'quotes',
    label: 'Quotes',
    sublabel: 'Quotes done',
    color: '#D97706',
    stages: ['QUOTES_REQUESTED', 'QUOTES_RECEIVED'],
  },
  {
    key: 'presentations',
    label: 'Presentations',
    sublabel: '2nd Appointment',
    color: '#2563EB',
    stages: ['RECOMMENDATION_PRESENTED', 'SOLUTION_SELECTED'],
  },
  {
    key: 'pending',
    label: 'Pending',
    sublabel: 'Submitted cases',
    color: '#F59E0B',
    stages: [
      'DOCUMENTS_SUBMITTED', 'MEDICALS_REQUESTED', 'MEDICALS_COMPLETE',
      'CASE_SUBMITTED', 'UNDERWRITING', 'UNDERWRITING_DECISION',
    ],
  },
  {
    key: 'sales',
    label: 'Sales',
    sublabel: 'Issued business',
    color: '#059669',
    stages: ['POLICY_ISSUED', 'FIRST_PREMIUM', 'POLICY_ACTIVE'],
  },
  {
    key: 'no_sale',
    label: 'No Sale',
    sublabel: 'Not closed',
    color: '#DC2626',
    stages: ['NO_SALE'],
  },
] as const;

const ALL_FUNNEL_STAGES: string[] = FUNNEL.flatMap(f => [...f.stages]);

const STAGE_TO_GROUP: Record<string, typeof FUNNEL[number]> = Object.fromEntries(
  FUNNEL.flatMap(f => (f.stages as readonly string[]).map(s => [s, f]))
);

// ── Activity ring ─────────────────────────────────────────────────────────────

const MONTHLY_SEEN_GOAL = 100;

function arcPath(cx: number, cy: number, r: number, pct: number) {
  const c = Math.min(pct, 0.9999);
  const angle = (deg: number) => {
    const rad = (deg - 90) * Math.PI / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  };
  const s = angle(0), e = angle(c * 360);
  return `M ${s.x} ${s.y} A ${r} ${r} 0 ${c > 0.5 ? 1 : 0} 1 ${e.x} ${e.y}`;
}

function ActivityRing({ seen, goal }: { seen: number; goal: number }) {
  const pct = seen / goal;
  const col = pct >= 0.67 ? '#059669' : pct >= 0.33 ? '#D97706' : '#C9A96E';
  const cx = 44, cy = 44, r = 32, sw = 7;
  return (
    <svg width="88" height="88" viewBox="0 0 88 88" className="flex-shrink-0">
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="#1A2E26" strokeWidth={sw} />
      {seen > 0 && <path d={arcPath(cx, cy, r, pct)} fill="none" stroke={col} strokeWidth={sw} strokeLinecap="round" />}
      <text x={cx} y={cy - 4} textAnchor="middle" fill="white" fontSize="16" fontWeight="bold" fontFamily="sans-serif">
        {seen}
      </text>
      <text x={cx} y={cy + 10} textAnchor="middle" fill="#4A6B5E" fontSize="7" fontFamily="sans-serif">
        seen
      </text>
      <text x={cx} y={cy + 21} textAnchor="middle" fill={col} fontSize="7" fontWeight="bold" fontFamily="sans-serif">
        / {goal} goal
      </text>
    </svg>
  );
}

// ── Pipeline bar ──────────────────────────────────────────────────────────────

type PipelineGroup = {
  key: string;
  label: string;
  sublabel: string;
  color: string;
  clients: CaseRow[];
};

function PipelineBar({ groups, total, onClient }: {
  groups: PipelineGroup[];
  total: number;
  onClient: (saId: string) => void;
}) {
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const toggle = (key: string) => setActiveKey(prev => prev === key ? null : key);

  // Build hard-stop gradient
  const stops: string[] = [];
  let cum = 0;
  groups.forEach(g => {
    const pct0 = total > 0 ? (cum / total * 100).toFixed(2) : '0.00';
    cum += g.clients.length;
    const pct1 = total > 0 ? (cum / total * 100).toFixed(2) : '100.00';
    stops.push(`${g.color} ${pct0}%`);
    stops.push(`${g.color} ${pct1}%`);
  });
  const gradient = `linear-gradient(to right,${stops.join(',')})`;

  if (total === 0) return null;

  return (
    <div className="space-y-2.5">
      {/* Bar card */}
      <div className="card p-4">
        <div className="flex items-baseline justify-between mb-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{color:'#4A6B5E'}}>Pipeline</p>
            <p className="text-white text-xl font-black leading-none">
              {total}
              <span className="text-sm font-normal ml-1.5" style={{color:'rgba(255,255,255,0.35)'}}>active prospects</span>
            </p>
          </div>
        </div>

        {/* Gradient bar */}
        <div
          className="w-full rounded-full cursor-pointer mb-3.5"
          style={{height:10, background: gradient}}
        />

        {/* Legend */}
        <div className="flex flex-wrap gap-x-3 gap-y-1.5">
          {groups.map(g => (
            <button
              key={g.key}
              onClick={() => toggle(g.key)}
              className="flex items-center gap-1.5"
            >
              <div className="w-2 h-2 rounded-full flex-shrink-0" style={{background: g.color}} />
              <span className="text-[10px] font-semibold" style={{color: activeKey === g.key ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.4)'}}>
                {g.label}
              </span>
              <span className="text-[10px] font-black tabular-nums" style={{color: activeKey === g.key ? '#34D399' : 'rgba(255,255,255,0.65)'}}>
                {g.clients.length}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Expandable stage rows */}
      <div className="card overflow-hidden">
        {groups.map((g, idx) => (
          <div key={g.key} style={{borderBottom: idx < groups.length - 1 ? '1px solid rgba(255,255,255,0.05)' : 'none'}}>
            <button
              className="w-full flex items-center justify-between px-4 py-3.5 transition-colors active:bg-white/5"
              style={{background: activeKey === g.key ? 'rgba(255,255,255,0.03)' : 'transparent'}}
              onClick={() => toggle(g.key)}
            >
              <div className="flex items-center gap-3">
                <div className="w-0.5 h-6 rounded-full flex-shrink-0" style={{background: g.color}} />
                <div className="text-left">
                  <p className="text-[12px] font-bold" style={{color:'rgba(255,255,255,0.82)'}}>{g.label}</p>
                  <p className="text-[9px] font-medium mt-0.5" style={{color:'rgba(255,255,255,0.28)'}}>{g.sublabel}</p>
                </div>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-lg font-black tabular-nums" style={{color: g.color}}>{g.clients.length}</span>
                <span
                  className="text-[10px] transition-transform duration-200 inline-block"
                  style={{color:'rgba(255,255,255,0.2)', transform: activeKey === g.key ? 'rotate(180deg)' : 'rotate(0deg)'}}>
                  ▾
                </span>
              </div>
            </button>

            {/* Expanded clients */}
            {activeKey === g.key && (
              <div className="px-4 pb-3 space-y-1.5">
                {g.clients.map(c => (
                  <button
                    key={c.sa_id_number}
                    onClick={() => onClient(c.sa_id_number)}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-left active:bg-white/5 transition-colors"
                    style={{background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.06)'}}>
                    <span className="text-[12px] font-semibold" style={{color:'rgba(255,255,255,0.75)'}}>{c.full_name}</span>
                    <span className="text-[11px]" style={{color:'rgba(255,255,255,0.18)'}}>›</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Needs Attention meta ─────────────────────────────────────────────────────

const ATTENTION_META: Record<AttentionCategory, { label: string; icon: string; color: string }> = {
  APPOINTMENT:    { label: 'Appointment',    icon: '📅', color: '#0891B2' },
  AUTHENTICATION: { label: 'Authentication', icon: '🔐', color: '#7C3AED' },
  UNDERWRITING:   { label: 'Underwriting',   icon: '🩺', color: '#DC2626' },
  QUOTING:        { label: 'Quoting',        icon: '💬', color: '#D97706' },
  SIGNATURE:      { label: 'Signature',      icon: '✍️', color: '#2563EB' },
  SUBMISSION:     { label: 'Submission',     icon: '📤', color: '#059669' },
  FNA:            { label: 'FNA',            icon: '📊', color: '#6366F1' },
};

// ── Main ──────────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const navigate = useNavigate();

  const [name, setName]             = useState('');
  const [leads, setLeads]           = useState<LeadClient[]>([]);
  const [cases, setCases]           = useState<CaseRow[]>([]);
  const [attentionItems, setAttentionItems] = useState<AttentionItem[]>([]);
  const [loading, setLoading]       = useState(true);
  const [followUps, setFollowUps]   = useState<FollowUp[]>([]);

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
      const myClients = new Set(Object.keys(nameMap)); // clients table is RLS-scoped to this adviser now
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

      // Disclosures sent, client hasn't confirmed yet — escalating urgency,
      // re-evaluated in 3-hour bands (the nudge cadence you asked for; no
      // automated messaging fires yet, but the urgency here is what would
      // drive it).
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
            urgency: urgencyTier(since, 3), // overdue past 3h, warning from ~2h — matches "check every 3 hours"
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
        if (!myClients.has(c.sa_id_number)) return; // client_case_status has no adviser scoping of its own
        const clientName = nameMap[c.sa_id_number] || c.sa_id_number;

        // First appointment target: 2-5 days from profile creation
        if (c.current_stage === 'PROFILE_CREATED' && c.profile_created_at && !bookedSaIds.has(c.sa_id_number)) {
          const elapsedH = hoursSince(c.profile_created_at);
          if (elapsedH >= 48) { // only surface once we're inside/past the 2-5 day window
            items.push({
              id: `fna-appt-${c.sa_id_number}`, category: 'APPOINTMENT', clientName, saId: c.sa_id_number,
              description: `No first appointment booked yet — ${fmtElapsed(c.profile_created_at)} since profile created`,
              since: c.profile_created_at, href: `/clients/${c.sa_id_number}`,
              urgency: urgencyTier(c.profile_created_at, 120), // 5 days
            });
          }
        }

        // FNA turnaround target: 48h from first appointment / info gathering to FNA complete
        if (c.fna_started_at && !c.fna_complete_at) {
          items.push({
            id: `fna-turn-${c.sa_id_number}`, category: 'FNA', clientName, saId: c.sa_id_number,
            description: `FNA in progress — ${fmtElapsed(c.fna_started_at)} since started`,
            since: c.fna_started_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.fna_started_at, 48),
          });
        }

        // Disclosures not yet finalised by you, target 24h from FNA complete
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

        // Client hasn't confirmed reviewing quotes yet
        if (c.quotes_received_at && !c.quotes_confirmed_at && !c.recommendation_presented_at) {
          items.push({
            id: `quote-confirm-${c.sa_id_number}`, category: 'QUOTING', clientName, saId: c.sa_id_number,
            description: `Quotes received ${fmtElapsed(c.quotes_received_at)} ago — client hasn't confirmed review yet`,
            since: c.quotes_received_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.quotes_received_at, 72),
          });
        }

        // Decision window: 3 days from recommendation presented to solution selected
        if (c.recommendation_presented_at && !c.solution_selected_at) {
          items.push({
            id: `decision-${c.sa_id_number}`, category: 'QUOTING', clientName, saId: c.sa_id_number,
            description: `Recommendation presented ${fmtElapsed(c.recommendation_presented_at)} ago — awaiting client decision`,
            since: c.recommendation_presented_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.recommendation_presented_at, 72), // 3 days
          });
        }

        // Overarching target: Solution Selected → Policy Active should take
        // 15–20 days, 25–30 at the absolute worst — this whole window is in
        // our control and a client sitting exposed for months isn't
        // acceptable. Warning from 15 days, overdue past 20.
        if (c.solution_selected_at && !c.policy_active_at) {
          items.push({
            id: `placement-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `${fmtElapsed(c.solution_selected_at)} since solution selected — target is 15–20 days to policy active`,
            since: c.solution_selected_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.solution_selected_at, 480), // 20 days; warning kicks in at 14 days (70%)
          });
        }

        // Granular sub-stage gaps within that window, so it's clear exactly
        // where a case is stuck rather than just "it's been a while".
        if (c.documents_submitted_at && !c.case_submitted_at) {
          items.push({
            id: `sub1-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `Documents in ${fmtElapsed(c.documents_submitted_at)} ago — case not yet submitted to insurer`,
            since: c.documents_submitted_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.documents_submitted_at, 24), // 1 day
          });
        }
        if (c.medicals_requested_at && !c.medicals_complete_at) {
          items.push({
            id: `medicals-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `Medical assessment requested ${fmtElapsed(c.medicals_requested_at)} ago — not yet complete`,
            since: c.medicals_requested_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.medicals_requested_at, 120), // 5 days
          });
        }
        if (c.case_submitted_at && !c.underwriting_started_at) {
          items.push({
            id: `sub2-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `Case submitted ${fmtElapsed(c.case_submitted_at)} ago — underwriting not yet started, worth chasing`,
            since: c.case_submitted_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.case_submitted_at, 72), // 3 days
          });
        }
        if (c.underwriting_started_at && !c.underwriting_decision_at) {
          items.push({
            id: `uw-decision-${c.sa_id_number}`, category: 'UNDERWRITING', clientName, saId: c.sa_id_number,
            description: `Underwriting started ${fmtElapsed(c.underwriting_started_at)} ago — no decision yet, worth chasing the insurer`,
            since: c.underwriting_started_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.underwriting_started_at, 168), // 7 days
          });
        }
        if (c.underwriting_decision_at && !c.policy_issued_at) {
          items.push({
            id: `policy-issue-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `Underwriting decision ${fmtElapsed(c.underwriting_decision_at)} ago — policy not yet issued`,
            since: c.underwriting_decision_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.underwriting_decision_at, 72), // 3 days
          });
        }
        if (c.policy_issued_at && !c.first_premium_at) {
          items.push({
            id: `first-premium-${c.sa_id_number}`, category: 'SUBMISSION', clientName, saId: c.sa_id_number,
            description: `Policy issued ${fmtElapsed(c.policy_issued_at)} ago — first premium not yet collected`,
            since: c.policy_issued_at, href: `/clients/${c.sa_id_number}`,
            urgency: urgencyTier(c.policy_issued_at, 72), // 3 days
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
    } catch { /* one of the source tables not yet reachable — show what we have */ }
  }, []);

  useEffect(() => {
    async function load() {
      const ms = new Date(new Date(new Date().setDate(1)).setHours(0,0,0,0)).toISOString();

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

      // Load FNA follow-up notifications for this adviser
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
          const nameMap: Record<string, string> = {};
          (clientNames ?? []).forEach((c: { sa_id_number: string; full_name: string }) => {
            nameMap[c.sa_id_number] = c.full_name;
          });
          setFollowUps((fuData as FollowUp[]).map(f => ({ ...f, client_name: nameMap[f.client_sa_id] ?? f.client_sa_id })));
        }
      } catch { /* table not yet created */ }

      setLoading(false);
    }
    load();
  }, [loadAttentionItems]);

  // ── Computed ───────────────────────────────────────────────────────────────

  const seenThisMonth = useMemo(
    () => cases.filter(c => ALL_FUNNEL_STAGES.includes(c.current_stage)).length,
    [cases],
  );

  const funnelData = useMemo(() => {
    const stageCounts: Record<string, number> = {};
    cases.forEach(c => { stageCounts[c.current_stage] = (stageCounts[c.current_stage] || 0) + 1; });
    return FUNNEL.map(f => ({
      ...f,
      count: (f.stages as readonly string[]).reduce((s, st) => s + (stageCounts[st] || 0), 0),
    }));
  }, [cases]);

  const pipelineGroups = useMemo(() => FUNNEL
    .map(f => ({ ...f, clients: cases.filter(c => ([...f.stages] as string[]).includes(c.current_stage)) }))
    .filter(g => g.clients.length > 0), [cases]);

  const now = new Date();
  const greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 17 ? 'Good afternoon' : 'Good evening';
  const dateStr = now.toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long' });

  // ── Loading ────────────────────────────────────────────────────────────────

  if (loading) return (
    <div className="px-4 pt-6 max-w-lg mx-auto space-y-4">
      <div className="h-7 bg-[#1A2E26] rounded-xl animate-pulse w-44" />
      <div className="h-10 bg-[#1A2E26] rounded-2xl animate-pulse" />
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="h-32 bg-[#1A2E26] rounded-2xl animate-pulse" />
      ))}
    </div>
  );

  const issuedClients = cases.filter(c => (['POLICY_ISSUED','FIRST_PREMIUM','POLICY_ACTIVE'] as string[]).includes(c.current_stage));

  return (
    <div className="px-4 pt-6 pb-12 max-w-lg mx-auto space-y-5">

      {/* ── Greeting ──────────────────────────────────────────────────── */}
      <div className="pt-1">
        <p className="text-[11px] font-medium mb-1" style={{color:'#4A6B5E'}}>{dateStr}</p>
        <h1 className="text-2xl font-black tracking-tight text-white leading-tight">
          {greeting},<br/>{name.split(' ')[0]}.
        </h1>
        <p className="text-[12px] mt-1.5" style={{color:'rgba(255,255,255,0.3)'}}>
          {leads.length} lead{leads.length !== 1 ? 's' : ''} · {cases.filter(c => ALL_FUNNEL_STAGES.includes(c.current_stage)).length} in pipeline
        </p>
      </div>

      {/* ── Pipeline bar ──────────────────────────────────────────────── */}
      <PipelineBar
        groups={pipelineGroups}
        total={cases.filter(c => ALL_FUNNEL_STAGES.includes(c.current_stage)).length}
        onClient={saId => navigate(`/clients/${saId}`)}
      />

      {/* ── Activity ──────────────────────────────────────────────────── */}
      <div className="card p-4 flex items-center gap-4">
        <ActivityRing seen={seenThisMonth} goal={MONTHLY_SEEN_GOAL} />
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{color:'#4A6B5E'}}>Activity</p>
          <p className="text-white font-bold text-sm leading-snug mb-2">
            {seenThisMonth === 0
              ? 'No clients seen yet this month'
              : `${seenThisMonth} of ${MONTHLY_SEEN_GOAL} clients seen`}
          </p>
          <div className="h-1.5 rounded-full overflow-hidden" style={{background:'rgba(255,255,255,0.06)'}}>
            <div className="h-full rounded-full transition-all"
              style={{
                width: `${Math.min((seenThisMonth / MONTHLY_SEEN_GOAL) * 100, 100)}%`,
                background: seenThisMonth >= MONTHLY_SEEN_GOAL ? '#059669'
                  : seenThisMonth >= MONTHLY_SEEN_GOAL * 0.33 ? '#D97706' : '#C9A96E',
              }}/>
          </div>
          <p className="text-[10px] mt-1.5" style={{color:'rgba(255,255,255,0.3)'}}>
            {cases.length} allocated · {Math.max(MONTHLY_SEEN_GOAL - seenThisMonth, 0)} remaining to see this month
          </p>
        </div>
      </div>

      {/* ── LEADS ─────────────────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        <div className="px-4 pt-4 pb-3.5 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{color:'#4A6B5E'}}>Leads</p>
            <p className="text-white text-xl font-black leading-none">
              {leads.length}
              <span className="text-sm font-normal ml-1.5" style={{color:'rgba(255,255,255,0.35)'}}>in pipeline</span>
            </p>
          </div>
          <button onClick={() => navigate('/clients/new')}
            className="text-xs font-bold px-3.5 py-2 rounded-xl"
            style={{background:'rgba(5,150,105,0.12)', color:'#34D399', border:'1px solid rgba(52,211,153,0.18)'}}>
            + New
          </button>
        </div>

        {leads.length === 0 ? (
          <div className="px-4 pb-5 border-t text-center pt-4" style={{borderColor:'rgba(255,255,255,0.05)'}}>
            <p className="text-sm" style={{color:'rgba(255,255,255,0.25)'}}>No leads yet — add your first prospect</p>
          </div>
        ) : (
          <div className="max-h-64 overflow-y-auto border-t" style={{borderColor:'rgba(255,255,255,0.05)'}}>
            {leads.map(l => (
              <button key={l.sa_id_number} onClick={() => navigate(`/clients/${l.sa_id_number}`)}
                className="w-full flex items-center justify-between px-4 py-3.5 text-left border-b transition-colors active:bg-white/5"
                style={{borderColor:'rgba(255,255,255,0.04)'}}>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-white truncate">{l.full_name || '—'}</p>
                  <p className="text-[11px] mt-0.5" style={{color:'rgba(255,255,255,0.35)'}}>
                    {l.phone_number || '—'}
                    {l.created_at ? ` · ${new Date(l.created_at).toLocaleDateString('en-ZA', {day:'numeric', month:'short'})}` : ''}
                  </p>
                </div>
                {l.lead_source && (
                  <span className="text-[10px] font-semibold px-2.5 py-1 rounded-lg ml-3 flex-shrink-0"
                    style={{background:'rgba(201,169,110,0.12)', color:'#C9A96E'}}>
                    {l.lead_source}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>


      {/* ── NEEDS ATTENTION ──────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        <div className="px-4 pt-4 pb-3.5 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{color:'#4A6B5E'}}>Needs Attention</p>
            <p className="text-white text-xl font-black leading-none">
              {attentionItems.length}
              <span className="text-sm font-normal ml-1.5" style={{color:'rgba(255,255,255,0.35)'}}>
                {attentionItems.length === 1 ? 'client matter' : 'client matters'}
              </span>
            </p>
          </div>
        </div>

        {attentionItems.length === 0 ? (
          <div className="px-4 pb-5 text-center border-t pt-4" style={{borderColor:'rgba(255,255,255,0.05)'}}>
            <p className="text-sm" style={{color:'rgba(255,255,255,0.25)'}}>Nothing needs follow-up right now</p>
          </div>
        ) : (
          <div className="max-h-80 overflow-y-auto border-t" style={{borderColor:'rgba(255,255,255,0.05)'}}>
            {attentionItems.map(item => {
              const meta = ATTENTION_META[item.category];
              return (
                <button key={item.id} onClick={() => navigate(item.href)}
                  className="w-full flex items-start gap-3 px-4 py-3.5 text-left border-b transition-colors active:bg-white/5"
                  style={{borderColor:'rgba(255,255,255,0.04)'}}>
                  <span className="flex-shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-sm mt-0.5"
                    style={{background:`${meta.color}18`}}>
                    {meta.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                      {item.urgency !== 'normal' && (
                        <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{background: URGENCY_STYLE[item.urgency].dot}} />
                      )}
                      <p className="text-[13px] font-semibold text-white truncate">{item.clientName}</p>
                      <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded flex-shrink-0"
                        style={{background:`${meta.color}18`, color:meta.color}}>
                        {meta.label}
                      </span>
                      {item.urgency !== 'normal' && (
                        <span className="text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded flex-shrink-0"
                          style={{background:`${URGENCY_STYLE[item.urgency].dot}18`, color:URGENCY_STYLE[item.urgency].dot}}>
                          {URGENCY_STYLE[item.urgency].label}
                        </span>
                      )}
                    </div>
                    <p className="text-[11.5px] leading-snug" style={{color:'rgba(255,255,255,0.40)'}}>{item.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ── CLIENTS ───────────────────────────────────────────────────── */}
      <div className="card overflow-hidden">
        <div className="px-4 pt-4 pb-3.5 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{color:'#4A6B5E'}}>Clients</p>
            <p className="text-white text-xl font-black leading-none">
              {issuedClients.length}
              <span className="text-sm font-normal ml-1.5" style={{color:'rgba(255,255,255,0.35)'}}>with solutions in place</span>
            </p>
          </div>
          <button onClick={() => navigate('/clients')}
            className="text-xs font-bold px-3.5 py-2 rounded-xl"
            style={{background:'rgba(5,150,105,0.12)', color:'#34D399', border:'1px solid rgba(52,211,153,0.18)'}}>
            All →
          </button>
        </div>

        {issuedClients.length === 0 ? (
          <div className="px-4 pb-5 border-t text-center pt-4" style={{borderColor:'rgba(255,255,255,0.05)'}}>
            <p className="text-sm" style={{color:'rgba(255,255,255,0.25)'}}>No clients with solutions yet</p>
          </div>
        ) : (
          <div className="max-h-64 overflow-y-auto border-t" style={{borderColor:'rgba(255,255,255,0.05)'}}>
            {issuedClients.map(c => (
              <button key={c.sa_id_number} onClick={() => navigate(`/clients/${c.sa_id_number}`)}
                className="w-full flex items-center justify-between px-4 py-3.5 text-left border-b active:bg-white/5 transition-colors"
                style={{borderColor:'rgba(255,255,255,0.04)'}}>
                <span className="text-[13px] font-semibold text-white">{c.full_name}</span>
                <span className="text-[10px] font-semibold px-2.5 py-1 rounded-lg"
                  style={{background:'rgba(5,150,105,0.12)', color:'#34D399'}}>
                  Client ✓
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ── FNA Follow-up List ────────────────────────────────────────── */}
      {followUps.length > 0 && (() => {
        const quoting      = followUps.filter(f => f.response === 'QUOTING');
        const noResponse   = followUps.filter(f => !f.response && new Date(f.scheduled_at) <= new Date());
        const notReady     = followUps.filter(f => f.response === 'NOT_READY');
        const notInterested = followUps.filter(f => f.response === 'NOT_INTERESTED');
        const groups = [
          { key: 'quoting',       label: 'Requested Quoting',         items: quoting,       color: '#34D399', bg: 'rgba(52,211,153,0.07)', icon: '✓' },
          { key: 'noResponse',    label: 'No Response',               items: noResponse,    color: '#FBBF24', bg: 'rgba(251,191,36,0.07)', icon: '⏳' },
          { key: 'notReady',      label: 'Not Ready',                 items: notReady,      color: '#F97316', bg: 'rgba(249,115,22,0.07)', icon: '⏸' },
          { key: 'notInterested', label: 'Not Interested',            items: notInterested, color: '#F87171', bg: 'rgba(248,113,113,0.07)', icon: '✗' },
        ].filter(g => g.items.length > 0);
        return (
          <div className="card overflow-hidden">
            <div className="px-4 pt-4 pb-3.5 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{color:'#4A6B5E'}}>FNA Follow-ups</p>
                <p className="text-white text-xl font-black leading-none">
                  {noResponse.length}
                  <span className="text-sm font-normal ml-1.5" style={{color:'rgba(255,255,255,0.35)'}}>awaiting response</span>
                </p>
              </div>
              <div className="text-3xl">📋</div>
            </div>
            {groups.map(g => (
              <div key={g.key}>
                <div className="px-4 py-1.5 flex items-center gap-2"
                  style={{borderTop:'1px solid rgba(255,255,255,0.05)', background: g.bg}}>
                  <span className="text-[9px] font-bold uppercase tracking-widest" style={{color: g.color}}>
                    {g.icon} {g.label} · {g.items.length}
                  </span>
                </div>
                {g.items.map(f => (
                  <button key={f.id}
                    onClick={() => navigate(`/clients/${f.client_sa_id}`)}
                    className="w-full flex items-center justify-between px-4 py-3 text-left border-b active:bg-white/5 transition-colors"
                    style={{borderColor:'rgba(255,255,255,0.04)'}}>
                    <div>
                      <p className="text-[13px] font-semibold text-white">{f.client_name}</p>
                      <p className="text-[10px] mt-0.5" style={{color:'rgba(255,255,255,0.25)'}}>
                        {new Date(f.scheduled_at).toLocaleDateString('en-ZA', {dateStyle:'medium'})}
                      </p>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-lg flex-shrink-0"
                      style={{background: g.bg, color: g.color}}>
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
