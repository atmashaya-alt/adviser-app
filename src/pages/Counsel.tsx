import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

type CounselRow = {
  id: string;
  host_adviser_id: string;
  host_display_name: string;
  member_adviser_id: string;
  member_display_name: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REMOVED';
  invited_at: string;
  responded_at: string | null;
  message: string | null;
};

type AdviserResult = {
  user_id: string;
  display_name: string;
  avatar_url?: string;
};

const MAX_MEMBERS = 5;
const MAX_COUNSELS = 10;

function Avatar({ name, url, size = 36 }: { name: string; url?: string; size?: number }) {
  if (url) return <img src={url} alt="" className="rounded-full object-cover flex-shrink-0"
    style={{ width: size, height: size }} />;
  return (
    <div className="rounded-full flex items-center justify-center flex-shrink-0 font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.4, background: 'linear-gradient(135deg,#059669,#047857)' }}>
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, { label: string; color: string }> = {
    PENDING:  { label: 'Pending',  color: '#D97706' },
    ACCEPTED: { label: 'Active',   color: '#34D399' },
    DECLINED: { label: 'Declined', color: '#EF4444' },
    REMOVED:  { label: 'Removed',  color: '#4A6B5E' },
  };
  const s = map[status] ?? { label: status, color: '#4A6B5E' };
  return (
    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full flex-shrink-0"
      style={{ background: s.color + '20', color: s.color }}>
      {s.label}
    </span>
  );
}

export default function Counsel() {
  const [myId,   setMyId]   = useState('');
  const [myName, setMyName] = useState('');
  const [loading, setLoading] = useState(true);

  // Rows where I'm the host
  const [myMembers, setMyMembers] = useState<CounselRow[]>([]);
  // Rows where I'm an accepted member
  const [myMemberships, setMyMemberships] = useState<CounselRow[]>([]);
  // Rows where I'm the member and status is PENDING (invitations)
  const [pendingInvites, setPendingInvites] = useState<CounselRow[]>([]);

  // Invite sheet
  const [showInvite,    setShowInvite]    = useState(false);
  const [searchQuery,   setSearchQuery]   = useState('');
  const [searchResults, setSearchResults] = useState<AdviserResult[]>([]);
  const [searching,     setSearching]     = useState(false);
  const [inviteMsg,     setInviteMsg]     = useState('');
  const [selected,      setSelected]      = useState<AdviserResult | null>(null);
  const [inviting,      setInviting]      = useState(false);
  const [inviteError,   setInviteError]   = useState('');

  const [responding, setResponding] = useState<string | null>(null);

  useEffect(() => {
    async function init() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setMyId(user.id);

      const { data: prof } = await supabase
        .from('adviser_profiles')
        .select('display_name')
        .eq('user_id', user.id)
        .maybeSingle();
      const name = prof?.display_name || user.email || 'Adviser';
      setMyName(name);

      await loadData(user.id);
      setLoading(false);
    }
    init();
  }, []);

  async function loadData(uid: string) {
    const { data } = await supabase
      .from('adviser_counsel')
      .select('*')
      .or(`host_adviser_id.eq.${uid},member_adviser_id.eq.${uid}`)
      .order('invited_at', { ascending: false });

    const rows = (data as CounselRow[]) || [];
    setMyMembers(rows.filter(r => r.host_adviser_id === uid && r.status !== 'DECLINED'));
    setMyMemberships(rows.filter(r => r.member_adviser_id === uid && r.status === 'ACCEPTED'));
    setPendingInvites(rows.filter(r => r.member_adviser_id === uid && r.status === 'PENDING'));
  }

  async function searchAdvisers(q: string) {
    if (!q.trim()) { setSearchResults([]); return; }
    setSearching(true);
    const { data } = await supabase
      .from('adviser_profiles')
      .select('user_id,display_name,avatar_url')
      .ilike('display_name', `%${q.trim()}%`)
      .neq('user_id', myId)
      .limit(8);
    setSearchResults((data as AdviserResult[]) || []);
    setSearching(false);
  }

  async function sendInvite() {
    if (!selected || !myId) return;

    const activeMembers = myMembers.filter(r => r.status === 'ACCEPTED').length;
    if (activeMembers >= MAX_MEMBERS) {
      setInviteError(`Your counsel is full (max ${MAX_MEMBERS} members).`);
      return;
    }

    // Check if already invited
    const already = myMembers.find(r => r.member_adviser_id === selected.user_id);
    if (already) {
      setInviteError('You have already invited this adviser.');
      return;
    }

    setInviting(true);
    setInviteError('');
    const { error } = await supabase.from('adviser_counsel').insert({
      host_adviser_id: myId,
      host_display_name: myName,
      member_adviser_id: selected.user_id,
      member_display_name: selected.display_name,
      message: inviteMsg.trim() || null,
    });

    if (error) {
      setInviteError(error.message.includes('Membership limit') ? 'This adviser already belongs to 10 counsels.' : error.message);
      setInviting(false);
      return;
    }

    await loadData(myId);
    setShowInvite(false);
    setSearchQuery(''); setSearchResults([]); setSelected(null); setInviteMsg('');
    setInviting(false);
  }

  async function respond(rowId: string, accept: boolean) {
    setResponding(rowId);
    const { error } = await supabase.from('adviser_counsel')
      .update({ status: accept ? 'ACCEPTED' : 'DECLINED' })
      .eq('id', rowId);
    if (!error) await loadData(myId);
    setResponding(null);
  }

  async function removeFromCounsel(rowId: string) {
    await supabase.from('adviser_counsel')
      .update({ status: 'REMOVED' })
      .eq('id', rowId);
    await loadData(myId);
  }

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });

  const activeMembers = myMembers.filter(r => r.status === 'ACCEPTED').length;
  const pendingMembers = myMembers.filter(r => r.status === 'PENDING').length;
  const slots = MAX_MEMBERS - activeMembers;

  if (loading) return (
    <div className="px-4 pt-6 max-w-lg mx-auto space-y-4">
      {[1, 2, 3].map(i => <div key={i} className="card h-20 animate-pulse" />)}
    </div>
  );

  return (
    <div className="px-4 pt-6 pb-6 max-w-lg mx-auto">

      {/* Header */}
      <div className="mb-5">
        <h1 className="text-white text-xl font-bold">Counsel</h1>
        <p className="text-[#4A6B5E] text-xs mt-0.5 leading-relaxed">
          Your working community. Up to {MAX_MEMBERS} advisers you trust — a commitment to collective excellence and elevated client outcomes.
        </p>
      </div>

      {/* Social contract banner */}
      <div className="rounded-2xl p-4 mb-6"
        style={{ background: 'linear-gradient(135deg, rgba(201,169,110,0.08) 0%, rgba(5,150,105,0.05) 100%)', border: '1px solid rgba(201,169,110,0.18)' }}>
        <div className="text-[9px] font-bold uppercase tracking-widest mb-1" style={{ color: '#C9A96E' }}>
          Social Contract
        </div>
        <p className="text-[10px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>
          Every adviser in your counsel is a reflection of your standard. Counsel is built on a shared commitment to excellence — for clients, for the profession, and for each other. Choose those whose work you would stand behind.
        </p>
      </div>

      {/* ── My Counsel (as host) ─────────────────────────────── */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="text-white font-bold text-sm">My Counsel</div>
            <div className="text-[10px] text-[#4A6B5E] mt-0.5">
              {activeMembers}/{MAX_MEMBERS} members {pendingMembers > 0 ? `· ${pendingMembers} pending` : ''}
            </div>
          </div>
          {slots > 0 && (
            <button onClick={() => setShowInvite(true)}
              className="text-[11px] font-bold px-3 py-1.5 rounded-full transition-colors"
              style={{ background: 'rgba(52,211,153,0.12)', color: '#34D399', border: '1px solid rgba(52,211,153,0.2)' }}>
              + Invite
            </button>
          )}
        </div>

        {/* Member slots */}
        <div className="space-y-2">
          {myMembers.length === 0 ? (
            <div className="card p-6 text-center">
              <div className="text-2xl mb-2">🤝</div>
              <div className="text-white text-sm font-semibold mb-1">Your counsel is empty</div>
              <div className="text-[#4A6B5E] text-xs leading-relaxed">
                Invite advisers you trust to form your community of practice.
              </div>
            </div>
          ) : (
            myMembers.map(row => (
              <div key={row.id} className="card p-4">
                <div className="flex items-center gap-3">
                  <Avatar name={row.member_display_name} size={40} />
                  <div className="flex-1 min-w-0">
                    <div className="text-white font-semibold text-sm truncate">{row.member_display_name}</div>
                    <div className="text-[10px] text-[#4A6B5E] mt-0.5">
                      {row.status === 'ACCEPTED' ? `Member since ${fmtDate(row.responded_at!)}` :
                       row.status === 'PENDING'  ? `Invited ${fmtDate(row.invited_at)}` :
                       row.status === 'REMOVED'  ? 'Removed' : ''}
                    </div>
                    {row.message && (
                      <div className="text-[9px] mt-1 italic" style={{ color: 'rgba(255,255,255,0.3)' }}>"{row.message}"</div>
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
                    <StatusPill status={row.status} />
                    {row.status === 'ACCEPTED' && (
                      <button onClick={() => removeFromCounsel(row.id)}
                        className="text-[9px] text-[#EF4444] opacity-60 hover:opacity-100 transition-opacity">
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Empty slots */}
        {Array.from({ length: Math.max(0, MAX_MEMBERS - myMembers.filter(r => r.status !== 'REMOVED').length) }).map((_, i) => (
          <div key={i} className="rounded-2xl p-4 mt-2 flex items-center gap-3"
            style={{ border: '1px dashed rgba(255,255,255,0.08)' }}>
            <div className="w-10 h-10 rounded-full flex-shrink-0"
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px dashed rgba(255,255,255,0.10)' }} />
            <div className="text-[10px] text-[#4A6B5E]">Empty slot</div>
          </div>
        ))}
      </div>

      {/* ── Pending invitations (me as member) ──────────────── */}
      {pendingInvites.length > 0 && (
        <div className="mb-6">
          <div className="text-white font-bold text-sm mb-3">
            Pending Invitations
            <span className="ml-2 text-[10px] font-bold px-2 py-0.5 rounded-full"
              style={{ background: 'rgba(217,119,6,0.2)', color: '#D97706' }}>
              {pendingInvites.length}
            </span>
          </div>
          <div className="space-y-2">
            {pendingInvites.map(row => (
              <div key={row.id} className="card p-4"
                style={{ border: '1px solid rgba(201,169,110,0.2)' }}>
                <div className="flex items-start gap-3 mb-3">
                  <Avatar name={row.host_display_name} size={40} />
                  <div className="flex-1 min-w-0">
                    <div className="text-white font-semibold text-sm">{row.host_display_name}</div>
                    <div className="text-[10px] text-[#4A6B5E]">
                      Invited you to their counsel · {fmtDate(row.invited_at)}
                    </div>
                    {row.message && (
                      <div className="text-[10px] mt-1.5 leading-snug italic rounded-xl px-2.5 py-2"
                        style={{ background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.5)' }}>
                        "{row.message}"
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => respond(row.id, false)}
                    disabled={responding === row.id}
                    className="flex-1 py-2 rounded-xl text-xs font-bold border border-[#2D4A3E] text-[#4A6B5E] hover:text-white hover:border-white/20 transition-colors disabled:opacity-40">
                    Decline
                  </button>
                  <button
                    onClick={() => respond(row.id, true)}
                    disabled={responding === row.id || myMemberships.length >= MAX_COUNSELS}
                    className="flex-1 py-2 rounded-xl text-xs font-bold bg-[#059669] text-white hover:bg-[#047857] transition-colors disabled:opacity-40">
                    {responding === row.id ? 'Responding…' : 'Accept'}
                  </button>
                </div>
                {myMemberships.length >= MAX_COUNSELS && (
                  <div className="text-[9px] text-[#EF4444] mt-2 text-center">
                    You've reached the {MAX_COUNSELS}-counsel limit and cannot accept new invitations.
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── My Memberships (me as member, accepted) ──────────── */}
      {myMemberships.length > 0 && (
        <div className="mb-6">
          <div className="text-white font-bold text-sm mb-1">Counsels I Belong To</div>
          <div className="text-[10px] text-[#4A6B5E] mb-3">
            {myMemberships.length}/{MAX_COUNSELS} memberships
          </div>
          <div className="space-y-2">
            {myMemberships.map(row => (
              <div key={row.id} className="card p-4 flex items-center gap-3">
                <Avatar name={row.host_display_name} size={40} />
                <div className="flex-1 min-w-0">
                  <div className="text-white font-semibold text-sm truncate">{row.host_display_name}'s Counsel</div>
                  <div className="text-[10px] text-[#4A6B5E] mt-0.5">
                    Joined {fmtDate(row.responded_at ?? row.invited_at)}
                  </div>
                </div>
                <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: '#34D399' }} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Invite bottom sheet ───────────────────────────────── */}
      {showInvite && (
        <>
          <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" onClick={() => { setShowInvite(false); setSearchQuery(''); setSearchResults([]); setSelected(null); setInviteMsg(''); setInviteError(''); }} />
          <div className="fixed bottom-0 left-0 right-0 z-50 rounded-t-3xl px-5 pt-4 pb-10 max-h-[85vh] overflow-y-auto"
            style={{ background: '#0A1A12', borderTop: '1px solid rgba(255,255,255,0.09)', boxShadow: '0 -12px 48px rgba(0,0,0,0.6)' }}>
            <div className="w-8 h-1 rounded-full mx-auto mb-4" style={{ background: 'rgba(255,255,255,0.15)' }} />

            {selected ? (
              /* Step 2: Compose invitation */
              <div>
                <button onClick={() => setSelected(null)}
                  className="text-[#4A6B5E] text-xs mb-3 hover:text-white transition-colors">← Back to search</button>
                <div className="text-white font-bold text-base mb-1">Invite {selected.display_name}</div>
                <p className="text-[#4A6B5E] text-xs mb-4 leading-relaxed">
                  A counsel invitation is a professional commitment. Add a message to explain why you'd like them in your community.
                </p>
                <div className="flex items-center gap-3 card p-3 mb-4">
                  <Avatar name={selected.display_name} url={selected.avatar_url} size={44} />
                  <div>
                    <div className="text-white font-semibold text-sm">{selected.display_name}</div>
                    <div className="text-[10px] text-[#4A6B5E]">Partridg3 Adviser</div>
                  </div>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="label block mb-1.5">Invitation Message (optional)</label>
                    <textarea rows={3} value={inviteMsg} onChange={e => setInviteMsg(e.target.value)}
                      placeholder="Why I'd like you in my counsel…"
                      className="w-full bg-[#0A2318] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-sm text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669] resize-none leading-relaxed" />
                  </div>
                  {inviteError && (
                    <div className="text-[11px] text-[#EF4444] text-center">{inviteError}</div>
                  )}
                  <button onClick={sendInvite} disabled={inviting}
                    className="w-full py-3 rounded-2xl text-sm font-bold bg-[#059669] text-white disabled:opacity-40 hover:bg-[#047857] transition-colors">
                    {inviting ? 'Sending…' : 'Send Invitation'}
                  </button>
                </div>
              </div>
            ) : (
              /* Step 1: Search */
              <div>
                <div className="text-white font-bold text-base mb-1">Invite to Counsel</div>
                <p className="text-[#4A6B5E] text-xs mb-4 leading-relaxed">
                  Search for an adviser on the platform. You have {slots} slot{slots !== 1 ? 's' : ''} remaining.
                </p>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => { setSearchQuery(e.target.value); searchAdvisers(e.target.value); }}
                  placeholder="Search by adviser name…"
                  className="w-full bg-[#0A2318] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-sm text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669] mb-3"
                />
                {searching ? (
                  <div className="text-center py-4">
                    <div className="w-5 h-5 border-2 border-[#059669] border-t-transparent rounded-full animate-spin mx-auto" />
                  </div>
                ) : searchResults.length > 0 ? (
                  <div className="space-y-2">
                    {searchResults.map(r => (
                      <button key={r.user_id} onClick={() => setSelected(r)}
                        className="w-full card p-3 flex items-center gap-3 text-left hover:border-[#059669]/30 transition-colors">
                        <Avatar name={r.display_name} url={r.avatar_url} size={38} />
                        <div className="flex-1 min-w-0">
                          <div className="text-white font-semibold text-sm truncate">{r.display_name}</div>
                          <div className="text-[10px] text-[#4A6B5E]">Partridg3 Adviser</div>
                        </div>
                        <span className="text-[#34D399] text-xs flex-shrink-0">Invite →</span>
                      </button>
                    ))}
                  </div>
                ) : searchQuery.length > 0 && !searching ? (
                  <div className="text-center py-4 text-[#4A6B5E] text-xs">No advisers found for "{searchQuery}"</div>
                ) : null}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
