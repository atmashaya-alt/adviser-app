import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

type CounselRow = {
  id: string;
  host_adviser_id: string;
  member_adviser_id: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  created_at: string;
  updated_at: string;
  member_profile?: { display_name: string | null; avatar_url: string | null };
  host_profile?: { display_name: string | null; avatar_url: string | null };
};

type AdviserSearchResult = {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
};

function Avatar({ name, url, size = 40 }: { name: string; url?: string | null; size?: number }) {
  if (url) {
    return <img src={url} alt={name} className="rounded-2xl object-cover flex-shrink-0"
      style={{ width: size, height: size, boxShadow: '0 2px 8px rgba(0,0,0,0.2)' }} />;
  }
  return (
    <div className="rounded-2xl flex items-center justify-center font-bold text-white flex-shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.4, background: 'linear-gradient(135deg,#059669,#047857)', boxShadow: '0 2px 8px rgba(5,150,105,0.25)' }}>
      {(name || '?').charAt(0).toUpperCase()}
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; color: string }> = {
    PENDING:  { label: 'Pending',  color: '#D97706' },
    ACCEPTED: { label: 'Counsel',  color: '#059669' },
    DECLINED: { label: 'Declined', color: '#DC2626' },
  };
  const c = map[status] ?? { label: status, color: '#4A6B5E' };
  return (
    <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
      style={{ background: c.color + '22', color: c.color }}>
      {c.label}
    </span>
  );
}

const MAX_MEMBERS = 5;
const MAX_COUNSELS = 10;

export default function Counsel() {
  const [currentUserId, setCurrentUserId] = useState('');
  const [loading,       setLoading]       = useState(true);

  // As host: advisers I invited to my counsel
  const [myMembers,  setMyMembers]  = useState<CounselRow[]>([]);
  // As member: counsels I belong to (accepted invitations)
  const [myCounsels, setMyCounsels] = useState<CounselRow[]>([]);
  // Incoming invitations I haven't responded to
  const [incoming,   setIncoming]   = useState<CounselRow[]>([]);

  const [tab, setTab] = useState<'my_counsel' | 'member_of' | 'invitations'>('my_counsel');

  // Add adviser search
  const [searchQuery,   setSearchQuery]   = useState('');
  const [searchResults, setSearchResults] = useState<AdviserSearchResult[]>([]);
  const [searching,     setSearching]     = useState(false);
  const [inviting,      setInviting]      = useState<string | null>(null);
  const [showSearch,    setShowSearch]    = useState(false);
  const [responding,    setResponding]    = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setCurrentUserId(user.id);

      const { data } = await supabase
        .from('adviser_counsel')
        .select(`
          *,
          member_profile:adviser_profiles!adviser_counsel_member_adviser_id_fkey(display_name,avatar_url),
          host_profile:adviser_profiles!adviser_counsel_host_adviser_id_fkey(display_name,avatar_url)
        `)
        .or(`host_adviser_id.eq.${user.id},member_adviser_id.eq.${user.id}`)
        .order('created_at', { ascending: false });

      const rows = (data as CounselRow[]) || [];
      setMyMembers(rows.filter(r => r.host_adviser_id === user.id));
      setMyCounsels(rows.filter(r => r.member_adviser_id === user.id && r.status === 'ACCEPTED'));
      setIncoming(rows.filter(r => r.member_adviser_id === user.id && r.status === 'PENDING'));
      setLoading(false);
    }
    load();
  }, []);

  async function searchAdvisers() {
    if (!searchQuery.trim()) return;
    setSearching(true);
    const { data } = await supabase
      .from('adviser_profiles')
      .select('user_id,display_name,avatar_url')
      .ilike('display_name', `%${searchQuery.trim()}%`)
      .neq('user_id', currentUserId)
      .limit(10);
    setSearchResults((data as AdviserSearchResult[]) || []);
    setSearching(false);
  }

  async function invite(adviserId: string) {
    setInviting(adviserId);
    const { data, error } = await supabase.from('adviser_counsel').insert({
      host_adviser_id: currentUserId,
      member_adviser_id: adviserId,
    }).select(`
      *,
      member_profile:adviser_profiles!adviser_counsel_member_adviser_id_fkey(display_name,avatar_url)
    `).single();
    if (!error && data) {
      setMyMembers(prev => [data as CounselRow, ...prev]);
      setSearchResults([]);
      setSearchQuery('');
      setShowSearch(false);
    }
    setInviting(null);
  }

  async function respond(id: string, accept: boolean) {
    setResponding(id);
    const status = accept ? 'ACCEPTED' : 'DECLINED';
    const { data, error } = await supabase
      .from('adviser_counsel')
      .update({ status })
      .eq('id', id)
      .select(`
        *,
        host_profile:adviser_profiles!adviser_counsel_host_adviser_id_fkey(display_name,avatar_url)
      `)
      .single();
    if (!error && data) {
      const updated = data as CounselRow;
      setIncoming(prev => prev.filter(r => r.id !== id));
      if (accept) setMyCounsels(prev => [updated, ...prev]);
    }
    setResponding(null);
  }

  const acceptedMembers = myMembers.filter(r => r.status === 'ACCEPTED');
  const pendingMembers  = myMembers.filter(r => r.status === 'PENDING');
  const canInviteMore   = acceptedMembers.length + pendingMembers.length < MAX_MEMBERS;

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });

  if (loading) return (
    <div className="px-4 pt-8 max-w-lg mx-auto space-y-3">
      {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 card animate-pulse" />)}
    </div>
  );

  return (
    <div className="px-4 pt-6 pb-6 max-w-lg mx-auto">

      {/* Header */}
      <div className="mb-5">
        <h1 className="text-white text-xl font-bold">My Counsel</h1>
        <p className="text-[#4A6B5E] text-xs mt-0.5 leading-relaxed">
          Your working community — up to {MAX_MEMBERS} trusted advisers you collaborate with. A commitment to excellence, together.
        </p>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-3 gap-2 mb-5">
        {[
          { label: 'My members',   value: `${acceptedMembers.length}/${MAX_MEMBERS}`, sub: 'in my counsel' },
          { label: 'Member of',    value: myCounsels.length,                           sub: `of ${MAX_COUNSELS} max` },
          { label: 'Invitations',  value: incoming.length,                              sub: 'awaiting response' },
        ].map(({ label, value, sub }) => (
          <div key={label} className="card p-3 text-center">
            <div className="text-white font-black text-xl leading-none">{value}</div>
            <div className="text-[#4A6B5E] text-[9px] font-bold uppercase tracking-wide mt-1">{label}</div>
            <div className="text-[#4A6B5E] text-[9px] mt-0.5">{sub}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-5">
        {([
          { key: 'my_counsel',  label: 'My Counsel' },
          { key: 'member_of',   label: 'Member Of' },
          { key: 'invitations', label: `Invitations${incoming.length > 0 ? ` (${incoming.length})` : ''}` },
        ] as const).map(({ key, label }) => (
          <button key={key} onClick={() => setTab(key)}
            className="flex-1 py-2 rounded-xl text-[11px] font-bold transition-colors"
            style={{
              background: tab === key ? '#059669' : 'rgba(255,255,255,0.05)',
              color: tab === key ? '#fff' : '#4A6B5E',
            }}>
            {label}
          </button>
        ))}
      </div>

      {/* ── My Counsel tab ──────────────────────────────────────────────── */}
      {tab === 'my_counsel' && (
        <div>
          {/* Social contract */}
          <div className="rounded-2xl px-4 py-3 mb-4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
            <p className="text-[9.5px] leading-relaxed font-semibold" style={{ color: 'rgba(255,255,255,0.3)' }}>
              Your counsel is a commitment. The advisers you invite become part of your professional inner circle — a social contract to excellence that lifts every client you collectively serve. Choose people whose standard matches your own.
            </p>
          </div>

          {canInviteMore && (
            <button onClick={() => setShowSearch(s => !s)}
              className="w-full py-2.5 rounded-2xl text-sm font-bold mb-4 transition-colors"
              style={{ background: showSearch ? 'rgba(5,150,105,0.15)' : 'linear-gradient(135deg,#059669,#047857)', color: '#fff', border: showSearch ? '1px solid rgba(5,150,105,0.4)' : 'none' }}>
              {showSearch ? 'Cancel' : `+ Invite to Counsel (${MAX_MEMBERS - acceptedMembers.length - pendingMembers.length} spots left)`}
            </button>
          )}

          {!canInviteMore && (
            <div className="rounded-xl px-3 py-2.5 mb-4 text-center" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
              <span className="text-[10px]" style={{ color: '#4A6B5E' }}>Counsel is full — {MAX_MEMBERS} of {MAX_MEMBERS} seats filled</span>
            </div>
          )}

          {showSearch && (
            <div className="card p-4 mb-4 space-y-2.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && searchAdvisers()}
                  placeholder="Search adviser by name…"
                  className="flex-1 bg-[#0A1A12] border border-[#2D4A3E] rounded-xl px-3 py-2 text-xs text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669]"
                />
                <button onClick={searchAdvisers} disabled={searching || !searchQuery.trim()}
                  className="px-3 py-2 bg-[#059669] rounded-xl text-xs font-bold text-white disabled:opacity-40">
                  {searching ? '…' : 'Search'}
                </button>
              </div>
              {searchResults.map(r => {
                const alreadyInvited = myMembers.some(m => m.member_adviser_id === r.user_id);
                return (
                  <div key={r.user_id} className="flex items-center gap-3">
                    <Avatar name={r.display_name || '?'} url={r.avatar_url} size={36} />
                    <div className="flex-1 min-w-0">
                      <div className="text-white text-xs font-semibold truncate">{r.display_name || 'Unknown adviser'}</div>
                    </div>
                    <button
                      onClick={() => invite(r.user_id)}
                      disabled={alreadyInvited || inviting === r.user_id}
                      className="text-[10px] px-2.5 py-1 rounded-lg font-bold transition-colors disabled:opacity-40"
                      style={{ background: alreadyInvited ? 'transparent' : 'rgba(5,150,105,0.2)', color: alreadyInvited ? '#4A6B5E' : '#34D399', border: `1px solid ${alreadyInvited ? 'rgba(255,255,255,0.08)' : 'rgba(52,211,153,0.3)'}` }}>
                      {alreadyInvited ? 'Invited' : inviting === r.user_id ? 'Inviting…' : 'Invite'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {myMembers.length === 0 ? (
            <div className="card p-10 text-center">
              <div className="text-3xl mb-3">🤝</div>
              <div className="text-white font-semibold text-sm mb-1">Build your counsel</div>
              <div className="text-[#4A6B5E] text-xs leading-relaxed">
                Search for advisers on the platform and invite them to your counsel. Up to {MAX_MEMBERS} members.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {myMembers.map(r => (
                <div key={r.id} className="card p-4 flex items-center gap-3">
                  <Avatar
                    name={(r.member_profile as { display_name: string | null } | undefined)?.display_name || '?'}
                    url={(r.member_profile as { avatar_url: string | null } | undefined)?.avatar_url}
                    size={42}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-white text-sm font-semibold truncate">
                      {(r.member_profile as { display_name: string | null } | undefined)?.display_name || 'Adviser'}
                    </div>
                    <div className="text-[10px] mt-0.5" style={{ color: '#4A6B5E' }}>Invited {fmtDate(r.created_at)}</div>
                  </div>
                  <StatusBadge status={r.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Member Of tab ────────────────────────────────────────────────── */}
      {tab === 'member_of' && (
        <div>
          <div className="rounded-2xl px-4 py-3 mb-4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
            <p className="text-[9.5px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.3)' }}>
              These advisers have invited you into their counsel. Being part of someone's inner circle is a responsibility — show up, contribute, and hold the standard.
            </p>
          </div>

          {myCounsels.length === 0 ? (
            <div className="card p-10 text-center">
              <div className="text-3xl mb-3">🌱</div>
              <div className="text-white font-semibold text-sm mb-1">Not yet a member</div>
              <div className="text-[#4A6B5E] text-xs leading-relaxed">
                When another adviser invites you to their counsel and you accept, they appear here.
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {myCounsels.map(r => (
                <div key={r.id} className="card p-4 flex items-center gap-3">
                  <Avatar
                    name={(r.host_profile as { display_name: string | null } | undefined)?.display_name || '?'}
                    url={(r.host_profile as { avatar_url: string | null } | undefined)?.avatar_url}
                    size={42}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-white text-sm font-semibold truncate">
                      {(r.host_profile as { display_name: string | null } | undefined)?.display_name || 'Adviser'}
                    </div>
                    <div className="text-[10px] mt-0.5" style={{ color: '#4A6B5E' }}>Joined {fmtDate(r.updated_at)}</div>
                  </div>
                  <StatusBadge status="ACCEPTED" />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Invitations tab ──────────────────────────────────────────────── */}
      {tab === 'invitations' && (
        <div>
          {incoming.length === 0 ? (
            <div className="card p-10 text-center">
              <div className="text-3xl mb-3">📬</div>
              <div className="text-white font-semibold text-sm mb-1">No pending invitations</div>
              <div className="text-[#4A6B5E] text-xs leading-relaxed">
                When another adviser invites you to their counsel, it will appear here.
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {incoming.map(r => (
                <div key={r.id} className="card p-4">
                  <div className="flex items-center gap-3 mb-3">
                    <Avatar
                      name={(r.host_profile as { display_name: string | null } | undefined)?.display_name || '?'}
                      url={(r.host_profile as { avatar_url: string | null } | undefined)?.avatar_url}
                      size={42}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-white text-sm font-semibold truncate">
                        {(r.host_profile as { display_name: string | null } | undefined)?.display_name || 'An adviser'}
                      </div>
                      <div className="text-[10px] mt-0.5" style={{ color: '#4A6B5E' }}>
                        Invited you to their counsel · {fmtDate(r.created_at)}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-xl px-3 py-2.5 mb-3" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                    <p className="text-[9.5px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.35)' }}>
                      Accepting means committing to a standard of excellence. You may belong to a maximum of {MAX_COUNSELS} counsels in total.
                    </p>
                    {myCounsels.length >= MAX_COUNSELS && (
                      <p className="text-[9.5px] mt-1.5 font-semibold" style={{ color: '#D97706' }}>
                        You are already in {MAX_COUNSELS} counsels — the maximum. Decline this or leave another to accept.
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => respond(r.id, false)}
                      disabled={responding === r.id}
                      className="flex-1 py-2 rounded-xl text-xs font-bold border border-[#2D4A3E] text-[#4A6B5E] hover:text-white transition-colors disabled:opacity-40">
                      Decline
                    </button>
                    <button
                      onClick={() => respond(r.id, true)}
                      disabled={responding === r.id || myCounsels.length >= MAX_COUNSELS}
                      className="flex-1 py-2 bg-[#059669] rounded-xl text-xs font-bold text-white hover:bg-[#047857] transition-colors disabled:opacity-40">
                      {responding === r.id ? 'Saving…' : 'Accept'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
