import { Fragment, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  type Employer, type LeadStatus,
  LEAD_STATUSES, LEAD_STATUS_META, NEXT_LEAD_STATUS,
  SCHEME_STATUS_META,
} from '../lib/employers';
import { isWeakCover, type GroupCoverRow } from '../lib/groupOpportunity';

type LinkedClient = {
  sa_id_number: string;
  full_name: string;
  employer_id: string;
  weak: boolean;
};

const inputCls =
  'w-full bg-black/20 border border-[#2D4A3E] rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#34D399]/40';

export default function GroupSchemes() {
  const navigate = useNavigate();
  const [employers, setEmployers]   = useState<Employer[]>([]);
  const [clients, setClients]       = useState<LinkedClient[]>([]);
  const [loading, setLoading]       = useState(true);
  const [filter, setFilter]         = useState<'ALL' | LeadStatus>('ALL');
  const [expanded, setExpanded]     = useState<string | null>(null);
  const [busy, setBusy]             = useState<string | null>(null);
  const [uid, setUid]               = useState<string | null>(null);
  const [creating, setCreating]     = useState(false);
  const [newName, setNewName]       = useState('');

  async function load() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    setUid(user?.id ?? null);

    const { data: emp } = await supabase.from('employers').select('*').order('updated_at', { ascending: false });
    const employersList = (emp as Employer[]) || [];
    setEmployers(employersList);

    const ids = employersList.map(e => e.id);
    if (ids.length === 0) { setClients([]); setLoading(false); return; }

    const { data: cli } = await supabase
      .from('clients')
      .select('sa_id_number, full_name, employer_id')
      .in('employer_id', ids);
    const linked = (cli as { sa_id_number: string; full_name: string; employer_id: string }[]) || [];

    // latest FNA group-cover row per linked client
    const saIds = linked.map(c => c.sa_id_number);
    const coverBySaId = new Map<string, GroupCoverRow>();
    if (saIds.length > 0) {
      const { data: fnas } = await supabase
        .from('fna_records')
        .select('client_sa_id, created_at, employer_group_life, employer_group_ip_monthly, employer_group_disability_monthly, employer_group_funeral')
        .in('client_sa_id', saIds)
        .order('created_at', { ascending: false });
      for (const f of (fnas as (GroupCoverRow & { client_sa_id: string })[]) || []) {
        if (!coverBySaId.has(f.client_sa_id)) coverBySaId.set(f.client_sa_id, f);
      }
    }

    setClients(linked.map(c => ({
      ...c,
      weak: isWeakCover(coverBySaId.get(c.sa_id_number) ?? null),
    })));
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  const rows = useMemo(() => {
    return employers
      .filter(e => filter === 'ALL' || e.lead_status === filter)
      .map(e => {
        const linked = clients.filter(c => c.employer_id === e.id);
        return { e, linked: linked.length, weak: linked.filter(c => c.weak).length, employees: linked };
      });
  }, [employers, clients, filter]);

  const counts = useMemo(
    () => LEAD_STATUSES.reduce((a, s) => ({ ...a, [s]: employers.filter(e => e.lead_status === s).length }), {} as Record<string, number>),
    [employers],
  );

  async function setStatus(id: string, lead_status: LeadStatus) {
    setBusy(id);
    await supabase.from('employers').update({ lead_status }).eq('id', id);
    setEmployers(prev => prev.map(e => e.id === id ? { ...e, lead_status } : e));
    setBusy(null);
  }

  async function claim(id: string) {
    setBusy(id);
    await supabase.from('employers').update({ owner_adviser_id: uid }).eq('id', id);
    setEmployers(prev => prev.map(e => e.id === id ? { ...e, owner_adviser_id: uid } : e));
    setBusy(null);
  }

  async function createEmployer() {
    if (!newName.trim()) return;
    setBusy('new');
    await supabase.from('employers').insert({
      name: newName.trim(), lead_status: 'NOT_CONTACTED', scheme_status: 'UNKNOWN', owner_adviser_id: uid,
    });
    setNewName(''); setCreating(false); setBusy(null);
    load();
  }

  function exportCsv() {
    const header = ['Employer', 'Industry', 'Size', 'HR contact', 'Role', 'Email', 'Phone', 'Scheme', 'Lead status', 'Linked employees', 'Weak cover'];
    const body = rows.map(r => [
      r.e.name, r.e.industry, r.e.size_bracket, r.e.hr_contact_name, r.e.hr_contact_role,
      r.e.hr_contact_email, r.e.hr_contact_phone, r.e.scheme_status, r.e.lead_status, r.linked, r.weak,
    ]);
    const csv = [header, ...body].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = `group-schemes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  return (
    <div className="p-8">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-white">Group Schemes</h1>
          <p className="text-white/40 text-sm mt-0.5">
            Employer group-benefits pipeline · seeded from client FNAs · click status to advance
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => setCreating(c => !c)}
            className="px-4 py-2 text-sm rounded-xl font-semibold"
            style={{ background: 'rgba(52,211,153,0.12)', color: '#34D399', border: '1px solid rgba(52,211,153,0.25)' }}>
            + Employer
          </button>
          <button onClick={exportCsv}
            className="px-4 py-2 bg-[#1A2E26] border border-[#2D4A3E] text-white/50 hover:text-white text-sm rounded-xl transition-colors">
            ↓ CSV
          </button>
        </div>
      </div>

      {creating && (
        <div className="mb-5 p-4 rounded-2xl flex gap-2" style={{ background: 'rgba(52,211,153,0.05)', border: '1px solid rgba(52,211,153,0.18)' }}>
          <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Employer / company name"
            className={inputCls} onKeyDown={e => e.key === 'Enter' && createEmployer()} autoFocus />
          <button onClick={createEmployer} disabled={busy === 'new'}
            className="px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap disabled:opacity-40"
            style={{ background: 'linear-gradient(135deg,#34D399,#059669)', color: '#04231A' }}>
            {busy === 'new' ? '…' : 'Create'}
          </button>
        </div>
      )}

      {/* Filter chips */}
      <div className="flex flex-wrap gap-2 mb-6">
        <button onClick={() => setFilter('ALL')}
          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${filter === 'ALL' ? 'bg-[#C9A96E] text-white' : 'bg-[#1A2E26] border border-[#2D4A3E] text-white/50 hover:text-white'}`}>
          All ({employers.length})
        </button>
        {LEAD_STATUSES.map(s => {
          const m = LEAD_STATUS_META[s];
          return (
            <button key={s} onClick={() => setFilter(s)}
              className="px-3 py-1.5 rounded-full text-xs font-medium transition-colors"
              style={filter === s
                ? { color: m.color, background: m.bg, border: `1px solid ${m.color}40` }
                : { color: 'rgba(255,255,255,0.4)', background: '#1A2E26', border: '1px solid #2D4A3E' }}>
              {m.label} ({counts[s] || 0})
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-16 bg-[#1A2E26] border border-[#2D4A3E] rounded-xl animate-pulse" />)}</div>
      ) : rows.length === 0 ? (
        <div className="text-center py-20 text-white/20">
          <div className="text-4xl mb-3">🏢</div>
          <div>No employers yet</div>
          <div className="text-xs mt-1 text-white/15">Link a client to an employer from their Financial Profile, or add one above.</div>
        </div>
      ) : (
        <div className="bg-[#1A2E26] border border-[#2D4A3E] rounded-2xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#2D4A3E]">
                {['Employer', 'HR Contact', 'Employees', 'Scheme', 'Lead Status', 'Advance', 'Owner', ''].map(h => (
                  <th key={h} className="text-left px-4 py-3 text-white/30 text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ e, linked, weak, employees }) => {
                const m = LEAD_STATUS_META[e.lead_status];
                const sm = SCHEME_STATUS_META[e.scheme_status];
                const next = NEXT_LEAD_STATUS[e.lead_status];
                const isBusy = busy === e.id;
                const open = expanded === e.id;
                return (
                  <Fragment key={e.id}>
                    <tr className="border-b border-[#2D4A3E]/50 hover:bg-white/[0.02]">
                      <td className="px-4 py-3">
                        <div className="text-white font-medium flex items-center gap-1.5">
                          {e.name}
                          {e.source === 'CLIENT_REFERRAL' && (
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-full"
                              style={{ color: '#7C3AED', background: 'rgba(124,58,237,0.14)' }}>
                              Client referral
                            </span>
                          )}
                        </div>
                        <div className="text-white/25 text-xs">{[e.industry, e.size_bracket].filter(Boolean).join(' · ') || '—'}</div>
                      </td>
                      <td className="px-4 py-3">
                        {e.hr_contact_name
                          ? <div className="text-white/70 text-xs">{e.hr_contact_name}{e.hr_contact_role ? ` · ${e.hr_contact_role}` : ''}
                              <div className="text-white/30">{e.hr_contact_email || e.hr_contact_phone || ''}</div>
                            </div>
                          : <span className="text-[#FBBF24] text-xs">Needs HR contact</span>}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span className="text-white/70">{linked}</span>
                        {weak > 0 && <span className="ml-1.5 text-[#C9A96E]">· {weak} weak cover</span>}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-[10px] font-bold uppercase" style={{ color: sm.color }}>{sm.label}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full"
                          style={{ color: m.color, background: m.bg, border: `1px solid ${m.color}40` }}>
                          {m.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {next ? (
                          <button disabled={isBusy} onClick={() => setStatus(e.id, next)}
                            className="px-3 py-1 text-[11px] font-semibold rounded-lg disabled:opacity-40 whitespace-nowrap"
                            style={{ background: LEAD_STATUS_META[next].bg, color: LEAD_STATUS_META[next].color, border: `1px solid ${LEAD_STATUS_META[next].color}50` }}>
                            {isBusy ? '…' : `→ ${LEAD_STATUS_META[next].label}`}
                          </button>
                        ) : <span className="text-white/20 text-xs">—</span>}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {e.owner_adviser_id
                          ? <span style={{ color: e.owner_adviser_id === uid ? '#34D399' : 'rgba(255,255,255,0.4)' }}>
                              {e.owner_adviser_id === uid ? 'You' : 'Claimed'}
                            </span>
                          : <button disabled={isBusy} onClick={() => claim(e.id)}
                              className="px-2 py-1 rounded-lg text-[11px] font-semibold disabled:opacity-40"
                              style={{ background: 'rgba(201,169,110,0.10)', color: '#C9A96E', border: '1px solid rgba(201,169,110,0.25)' }}>
                              Claim
                            </button>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => setExpanded(open ? null : e.id)} className="text-white/30 hover:text-white text-xs">
                          {open ? '▲' : '▼'}
                        </button>
                      </td>
                    </tr>
                    {open && (
                      <tr className="border-b border-[#2D4A3E]/50 bg-black/20">
                        <td colSpan={8} className="px-4 py-4">
                          <div className="grid md:grid-cols-2 gap-4">
                            <div>
                              <div className="text-white/30 text-[10px] uppercase tracking-wider mb-1">HR contact</div>
                              <div className="text-white/70 text-sm">
                                {e.hr_contact_name || '—'}{e.hr_contact_role ? ` · ${e.hr_contact_role}` : ''}<br />
                                {e.hr_contact_email && <span>{e.hr_contact_email}<br /></span>}
                                {e.hr_contact_phone && <span>{e.hr_contact_phone}<br /></span>}
                                {e.preferred_channel && <span className="text-white/35">Best via {e.preferred_channel}</span>}
                              </div>
                              {e.notes && <div className="text-white/40 text-xs mt-2 whitespace-pre-wrap">{e.notes}</div>}
                              <div className="text-white/20 text-[10px] mt-2">
                                Edit these fields from any linked client's Financial Profile → Employer / Group Scheme.
                              </div>
                            </div>
                            <div>
                              <div className="text-white/30 text-[10px] uppercase tracking-wider mb-1">Linked employees ({employees.length})</div>
                              <div className="space-y-1">
                                {employees.map(c => (
                                  <button key={c.sa_id_number} onClick={() => navigate(`/clients/${c.sa_id_number}`)}
                                    className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-left text-xs text-white/70 hover:bg-white/[0.04]">
                                    <span>{c.full_name}</span>
                                    {c.weak
                                      ? <span className="text-[#C9A96E]">weak / no group cover</span>
                                      : <span className="text-white/25">has group cover</span>}
                                  </button>
                                ))}
                                {employees.length === 0 && <div className="text-white/20 text-xs">No clients linked yet.</div>}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
