import { useEffect, useState, useCallback } from 'react';
import type { NavigateFunction } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import {
  type Employer, type LeadStatus, type SchemeStatus,
  LEAD_STATUSES, LEAD_STATUS_META, SCHEME_STATUSES, SCHEME_STATUS_META,
  SIZE_BRACKETS, CHANNELS,
} from '../../lib/employers';
import { groupGaps, gapCount, GAP_LABEL, type GroupCoverRow } from '../../lib/groupOpportunity';
import { Section } from './shared';

const inputCls =
  'w-full bg-black/20 border border-[#2D4A3E] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#34D399]/40';
const labelCls = 'text-white/30 text-[10px] uppercase tracking-wider block mb-1';

const COVER_COLS =
  'employer_group_life, employer_group_ip_monthly, employer_group_disability_monthly, employer_group_funeral';

function TI({ label, value, onChange, type = 'text', placeholder = '' }:
  { label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <input type={type} value={value} placeholder={placeholder}
        onChange={e => onChange(e.target.value)} className={inputCls} />
    </div>
  );
}

function TA({ label, value, onChange, placeholder = '' }:
  { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div>
      <label className={labelCls}>{label}</label>
      <textarea rows={2} value={value} placeholder={placeholder}
        onChange={e => onChange(e.target.value)} className={`${inputCls} resize-none`} />
    </div>
  );
}

export default function EmployerCard({
  saId, navigate,
}: {
  saId: string | undefined;
  navigate: NavigateFunction;
}) {
  const [loading, setLoading]     = useState(true);
  const [clientEmployer, setClientEmployer] = useState('');
  const [employer, setEmployer]   = useState<Employer | null>(null);
  const [cover, setCover]         = useState<GroupCoverRow | null>(null);
  const [saving, setSaving]       = useState(false);
  const [query, setQuery]         = useState('');
  const [matches, setMatches]     = useState<Pick<Employer, 'id' | 'name' | 'lead_status'>[]>([]);

  const load = useCallback(async () => {
    if (!saId) { setLoading(false); return; }
    setLoading(true);
    const [{ data: c }, { data: f }] = await Promise.all([
      supabase.from('clients').select('employer_id, employer_name').eq('sa_id_number', saId).maybeSingle(),
      supabase.from('fna_records').select(COVER_COLS).eq('client_sa_id', saId)
        .order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ]);
    setCover((f as GroupCoverRow) || null);
    setClientEmployer((c?.employer_name as string) || '');
    if (c?.employer_id) {
      const { data: e } = await supabase.from('employers').select('*').eq('id', c.employer_id).single();
      setEmployer((e as Employer) || null);
    } else {
      setEmployer(null);
    }
    setLoading(false);
  }, [saId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (query.trim().length < 2) { setMatches([]); return; }
    let cancelled = false;
    supabase.from('employers').select('id, name, lead_status').ilike('name', `%${query.trim()}%`).limit(6)
      .then(({ data }) => { if (!cancelled) setMatches((data as typeof matches) || []); });
    return () => { cancelled = true; };
  }, [query]);

  async function linkTo(id: string) {
    if (!saId) return;
    setSaving(true);
    await supabase.from('clients').update({ employer_id: id }).eq('sa_id_number', saId);
    setSaving(false);
    setQuery(''); setMatches([]);
    load();
  }

  async function createAndLink() {
    if (!saId) return;
    const name = (clientEmployer || query).trim();
    if (!name) return;
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    const { data: created } = await supabase
      .from('employers')
      .insert({ name, lead_status: 'NOT_CONTACTED', scheme_status: 'UNKNOWN', owner_adviser_id: user?.id ?? null })
      .select('id')
      .single();
    if (created?.id) await supabase.from('clients').update({ employer_id: created.id }).eq('sa_id_number', saId);
    setSaving(false);
    load();
  }

  async function unlink() {
    if (!saId) return;
    setSaving(true);
    await supabase.from('clients').update({ employer_id: null }).eq('sa_id_number', saId);
    setSaving(false);
    setEmployer(null);
  }

  async function patch(p: Partial<Employer>) {
    if (!employer) return;
    setEmployer({ ...employer, ...p });
    await supabase.from('employers').update(p).eq('id', employer.id);
  }

  const gaps = groupGaps(cover);
  const gapKeys = (Object.keys(gaps) as (keyof typeof gaps)[]).filter(k => gaps[k]);
  const isOpportunity = gapCount(gaps) >= 2;

  if (loading) {
    return (
      <Section title="Employer / Group Scheme">
        <div className="h-16 bg-black/20 rounded-xl animate-pulse" />
      </Section>
    );
  }

  return (
    <Section title="Employer / Group Scheme">
      {isOpportunity && (
        <div className="mb-4 px-3 py-2.5 rounded-xl flex flex-wrap items-center gap-2"
          style={{ background: 'rgba(201,169,110,0.08)', border: '1px solid rgba(201,169,110,0.22)' }}>
          <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: '#C9A96E' }}>
            Group-scheme opportunity
          </span>
          {gapKeys.map(k => (
            <span key={k} className="text-[10px] px-2 py-0.5 rounded-full"
              style={{ color: '#F0C77E', background: 'rgba(201,169,110,0.12)' }}>
              {GAP_LABEL[k]}
            </span>
          ))}
          <span className="text-[10px] text-white/35 w-full mt-0.5">
            Capture the HR contact below to pursue a workplace scheme for this employer.
          </span>
        </div>
      )}

      {!employer ? (
        <div className="space-y-3">
          <div className="text-white/40 text-xs">
            {clientEmployer
              ? <>Client's employer on file: <span className="text-white/80 font-medium">{clientEmployer}</span> — not yet linked to a group-scheme record.</>
              : <>No employer on file for this client.</>}
          </div>
          {clientEmployer && (
            <button onClick={createAndLink} disabled={saving}
              className="text-xs font-semibold px-3 py-2 rounded-xl disabled:opacity-40"
              style={{ background: 'rgba(52,211,153,.14)', color: '#34D399', border: '1px solid rgba(52,211,153,.3)' }}>
              {saving ? '…' : `+ Create "${clientEmployer}" as employer`}
            </button>
          )}
          <div>
            <input value={query} onChange={e => setQuery(e.target.value)}
              placeholder="…or search an existing employer" className={inputCls} />
            {matches.length > 0 && (
              <div className="mt-1.5 rounded-xl overflow-hidden border border-[#2D4A3E]">
                {matches.map(m => (
                  <button key={m.id} onClick={() => linkTo(m.id)}
                    className="w-full flex items-center justify-between px-3 py-2 text-left text-sm text-white/80 hover:bg-white/[0.04]">
                    <span>{m.name}</span>
                    <span className="text-[10px]" style={{ color: LEAD_STATUS_META[m.lead_status as LeadStatus]?.color }}>
                      {LEAD_STATUS_META[m.lead_status as LeadStatus]?.label}
                    </span>
                  </button>
                ))}
                {query.trim().length >= 2 && (
                  <button onClick={createAndLink} disabled={saving}
                    className="w-full px-3 py-2 text-left text-sm hover:bg-white/[0.04]" style={{ color: '#34D399' }}>
                    + Create "{query.trim()}" as a new employer
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-white font-semibold">{employer.name}</div>
              <div className="text-white/30 text-[11px] mt-0.5">
                Linked · {new Date(employer.created_at).toLocaleDateString('en-ZA')}
              </div>
            </div>
            <div className="flex gap-1.5 flex-shrink-0">
              <button onClick={() => navigate('/group-schemes')}
                className="text-[11px] px-2.5 py-1.5 rounded-lg text-white/50 hover:text-white"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                Open in Group Schemes →
              </button>
              <button onClick={unlink} disabled={saving}
                className="text-[11px] px-2.5 py-1.5 rounded-lg" style={{ color: '#F87171', background: 'rgba(239,68,68,0.08)' }}>
                Unlink
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Lead status</label>
              <select value={employer.lead_status} onChange={e => patch({ lead_status: e.target.value as LeadStatus })} className={inputCls}>
                {LEAD_STATUSES.map(s => <option key={s} value={s}>{LEAD_STATUS_META[s].label}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Existing scheme</label>
              <select value={employer.scheme_status} onChange={e => patch({ scheme_status: e.target.value as SchemeStatus })} className={inputCls}>
                {SCHEME_STATUSES.map(s => <option key={s} value={s}>{SCHEME_STATUS_META[s].label}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <TI label="HR / benefits contact" value={employer.hr_contact_name} onChange={v => patch({ hr_contact_name: v })} placeholder="Name" />
            <TI label="Role / title" value={employer.hr_contact_role} onChange={v => patch({ hr_contact_role: v })} placeholder="e.g. HR Manager" />
            <TI label="Email" type="email" value={employer.hr_contact_email} onChange={v => patch({ hr_contact_email: v })} placeholder="name@company.co.za" />
            <TI label="Phone" value={employer.hr_contact_phone} onChange={v => patch({ hr_contact_phone: v })} placeholder="27…" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={labelCls}>Company size</label>
              <select value={employer.size_bracket} onChange={e => patch({ size_bracket: e.target.value })} className={inputCls}>
                {SIZE_BRACKETS.map(s => <option key={s} value={s}>{s || '—'}</option>)}
              </select>
            </div>
            <TI label="Industry" value={employer.industry} onChange={v => patch({ industry: v })} placeholder="e.g. Manufacturing" />
            <div>
              <label className={labelCls}>Best channel</label>
              <select value={employer.preferred_channel} onChange={e => patch({ preferred_channel: e.target.value })} className={inputCls}>
                {CHANNELS.map(s => <option key={s} value={s}>{s || '—'}</option>)}
              </select>
            </div>
          </div>
          <TA label="Notes / approach" value={employer.notes} onChange={v => patch({ notes: v })}
            placeholder="Context, who introduced you, consent basis for contacting HR, next step…" />
          <p className="text-[10px] text-white/25">
            HR contact is a third party's data captured via the client — hold it on a legitimate-interest basis for B2B outreach and comply with POPIA when contacting them.
          </p>
        </div>
      )}
    </Section>
  );
}
