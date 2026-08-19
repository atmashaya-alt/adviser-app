import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import AvatarUpload from '../components/AvatarUpload';

type RatingRow = {
  id: string;
  client_sa_id: string;
  adviser_score: number;
  platform_score: number;
  adviser_feedback: string | null;
  is_public: boolean;
  is_escalated: boolean;
  escalation_resolved: boolean;
  created_at: string;
};

type ProfileAggregates = {
  public_rating_avg: number | null;
  public_rating_count: number;
  unresolved_escalation_count: number;
};

function StarDisplay({ score, size = 16 }: { score: number; size?: number }) {
  return (
    <span style={{ display: 'inline-flex', gap: 2 }}>
      {[1,2,3,4,5].map(n => (
        <svg key={n} viewBox="0 0 10 10" style={{ width: size, height: size }}>
          <path
            d="M5 1l1.2 2.4 2.7.4-1.95 1.9.46 2.66L5 7.2 2.57 8.4l.46-2.66L1.1 3.8l2.7-.4z"
            fill={score >= n ? '#F5C842' : 'rgba(255,255,255,0.12)'}
          />
        </svg>
      ))}
    </span>
  );
}

export default function AdviserProfile() {
  const [userId,      setUserId]      = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email,       setEmail]       = useState('');
  const [avatarUrl,   setAvatarUrl]   = useState<string | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [saved,       setSaved]       = useState(false);
  const [agg,         setAgg]         = useState<ProfileAggregates | null>(null);
  const [ratings,     setRatings]     = useState<RatingRow[]>([]);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      setEmail(user.email || '');

      const { data } = await supabase
        .from('adviser_profiles')
        .select('display_name, avatar_url, public_rating_avg, public_rating_count, unresolved_escalation_count')
        .eq('user_id', user.id)
        .single();

      if (data) {
        setDisplayName(data.display_name || user.user_metadata?.full_name || '');
        setAvatarUrl(data.avatar_url || null);
        setAgg({
          public_rating_avg: data.public_rating_avg ?? null,
          public_rating_count: data.public_rating_count ?? 0,
          unresolved_escalation_count: data.unresolved_escalation_count ?? 0,
        });
      } else {
        setDisplayName(user.user_metadata?.full_name || '');
      }

      // Load recent ratings (last 20)
      const { data: rData } = await supabase
        .from('adviser_ratings')
        .select('id,client_sa_id,adviser_score,platform_score,adviser_feedback,is_public,is_escalated,escalation_resolved,created_at')
        .eq('adviser_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20);
      if (rData) setRatings(rData as RatingRow[]);

      setLoading(false);
    }
    load();
  }, []);

  async function handleAvatarUploaded(url: string) {
    setAvatarUrl(url);
    await supabase.from('adviser_profiles').upsert({ user_id: userId, display_name: displayName, avatar_url: url, updated_at: new Date().toISOString() });
  }

  async function handleSave() {
    await supabase.from('adviser_profiles').upsert({ user_id: userId, display_name: displayName, avatar_url: avatarUrl, updated_at: new Date().toISOString() });
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  async function resolveEscalation(id: string) {
    setResolvingId(id);
    await supabase.from('adviser_ratings').update({ escalation_resolved: true }).eq('id', id);
    setRatings(prev => prev.map(r => r.id === id ? { ...r, escalation_resolved: true } : r));
    setAgg(prev => prev ? { ...prev, unresolved_escalation_count: Math.max(0, prev.unresolved_escalation_count - 1) } : prev);
    setResolvingId(null);
  }

  const unresolved = ratings.filter(r => r.is_escalated && !r.escalation_resolved);

  if (loading) return (
    <div className="px-4 pt-8 max-w-lg mx-auto space-y-4">
      {Array.from({length: 4}).map((_,i) => <div key={i} className="h-20 card animate-pulse" />)}
    </div>
  );

  return (
    <div className="px-4 pt-8 pb-8 max-w-lg mx-auto">

      <div className="mb-6">
        <h1 className="text-2xl font-black text-white tracking-tight">My Profile</h1>
        <p className="text-[12px] mt-1" style={{color:'rgba(255,255,255,0.35)'}}>
          Your photo and rating appear on client-facing profiles.
        </p>
      </div>

      {/* ── Escalation alert ─────────────────────────────────────────────── */}
      {(agg?.unresolved_escalation_count ?? 0) > 0 && (
        <div className="mb-4" style={{ borderRadius: 16, padding: '16px', background: 'rgba(220,38,38,0.08)', border: '1.5px solid rgba(220,38,38,0.3)' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <span style={{ fontSize: 22, flexShrink: 0 }}>⚠️</span>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#EF4444', marginBottom: 3 }}>
                {agg?.unresolved_escalation_count} unresolved escalation{(agg?.unresolved_escalation_count ?? 0) > 1 ? 's' : ''}
              </div>
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', lineHeight: 1.55 }}>
                A client left a low rating. This does not affect your public score, but a personal follow-up is required. Review below and mark as resolved once handled.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Public rating hero ───────────────────────────────────────────── */}
      {agg && agg.public_rating_count > 0 && (
        <div className="card mb-4 p-5">
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.35)', marginBottom: 12 }}>
            Client Rating
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 16 }}>
            <div>
              <div style={{ fontSize: 48, fontWeight: 900, color: 'white', lineHeight: 1, letterSpacing: '-2px' }}>
                {agg.public_rating_avg?.toFixed(1) ?? '—'}
              </div>
              <div style={{ marginTop: 6 }}>
                <StarDisplay score={Math.round(agg.public_rating_avg ?? 0)} size={18} />
              </div>
            </div>
            <div style={{ flex: 1, borderLeft: '1px solid rgba(255,255,255,0.07)', paddingLeft: 16 }}>
              <div style={{ fontSize: 22, fontWeight: 800, color: 'white' }}>{agg.public_rating_count}</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginTop: 2 }}>public review{agg.public_rating_count !== 1 ? 's' : ''}</div>
              <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.25)', marginTop: 6, lineHeight: 1.4 }}>
                Scores of 1–2 stars are private.<br />Only 3–5 star ratings appear here.
              </div>
            </div>
          </div>

          {/* Star breakdown bars */}
          {[5,4,3].map(n => {
            const count = ratings.filter(r => r.is_public && r.adviser_score === n).length;
            const pct = agg.public_rating_count > 0 ? (count / agg.public_rating_count) * 100 : 0;
            return (
              <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', width: 14, textAlign: 'right' }}>{n}</span>
                <svg viewBox="0 0 10 10" style={{ width: 10, height: 10, flexShrink: 0 }}>
                  <path d="M5 1l1.2 2.4 2.7.4-1.95 1.9.46 2.66L5 7.2 2.57 8.4l.46-2.66L1.1 3.8l2.7-.4z" fill="#F5C842" />
                </svg>
                <div style={{ flex: 1, height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: '#F5C842', borderRadius: 3, transition: 'width 0.8s ease' }} />
                </div>
                <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', width: 18, textAlign: 'right' }}>{count}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Unresolved escalations ──────────────────────────────────────── */}
      {unresolved.length > 0 && (
        <div className="card mb-4 p-5">
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#EF4444', marginBottom: 12 }}>
            Needs follow-up
          </div>
          {unresolved.map(r => (
            <div key={r.id} style={{ padding: '14px', borderRadius: 12, background: 'rgba(220,38,38,0.06)', border: '1px solid rgba(220,38,38,0.2)', marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'rgba(255,255,255,0.7)' }}>
                    Client · {r.client_sa_id.substring(0, 6)}***
                  </div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', marginTop: 2 }}>
                    {new Date(r.created_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </div>
                </div>
                <StarDisplay score={r.adviser_score} size={13} />
              </div>
              {r.adviser_feedback && (
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', lineHeight: 1.55, marginBottom: 10, fontStyle: 'italic' }}>
                  "{r.adviser_feedback}"
                </div>
              )}
              <button
                onClick={() => resolveEscalation(r.id)}
                disabled={resolvingId === r.id}
                style={{ padding: '7px 14px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.15)', background: 'transparent', fontSize: 12, fontWeight: 600, color: '#34D399', cursor: 'pointer' }}>
                {resolvingId === r.id ? 'Saving…' : '✓ Mark as resolved'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ── Recent public reviews ────────────────────────────────────────── */}
      {ratings.filter(r => r.is_public).length > 0 && (
        <div className="card mb-4 p-5">
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.35)', marginBottom: 12 }}>
            Recent reviews
          </div>
          {ratings.filter(r => r.is_public).slice(0, 5).map(r => (
            <div key={r.id} style={{ paddingBottom: 14, marginBottom: 14, borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <StarDisplay score={r.adviser_score} size={14} />
                <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.25)' }}>
                  {new Date(r.created_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}
                </span>
              </div>
              {r.adviser_feedback && (
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', lineHeight: 1.6, fontStyle: 'italic' }}>
                  "{r.adviser_feedback}"
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* ── Avatar ───────────────────────────────────────────────────────── */}
      <div className="card p-6 mb-4 flex flex-col items-center gap-3">
        <AvatarUpload
          userId={userId}
          currentUrl={avatarUrl}
          name={displayName || email}
          size={100}
          onUploaded={handleAvatarUploaded}
        />
        <p className="text-[11px]" style={{color:'rgba(255,255,255,0.35)'}}>
          Tap your photo to upload a new one · max 5 MB
        </p>
      </div>

      {/* ── Display name ─────────────────────────────────────────────────── */}
      <div className="card p-5 mb-4">
        <label className="label block mb-2">Display Name</label>
        <input
          type="text"
          value={displayName}
          onChange={e => setDisplayName(e.target.value)}
          placeholder="Your full name as clients will see it"
          className="input"
        />
        <p className="text-[10px] mt-2" style={{color:'rgba(255,255,255,0.25)'}}>
          This name must match exactly what appears in your clients' records for the photo to show on their portal.
        </p>
      </div>

      {/* ── Email ────────────────────────────────────────────────────────── */}
      <div className="card p-5 mb-6">
        <div className="label mb-1">Email</div>
        <p className="text-sm text-white">{email}</p>
      </div>

      <button onClick={handleSave} className="btn-primary">
        {saved ? '✓ Saved' : 'Save Profile'}
      </button>

      {saved && (
        <p className="text-center text-[12px] mt-3" style={{color:'#34D399'}}>
          Profile updated — your photo is now visible to clients.
        </p>
      )}
    </div>
  );
}
