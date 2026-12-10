import { useEffect, useState, useRef } from 'react';
import { supabase } from '../lib/supabase';

type Post = {
  id: string;
  adviser_id: string;
  author_label: string;
  title: string;
  body: string;
  category: string;
  reply_count: number;
  helpful_count: number;
  created_at: string;
};

type Reply = {
  id: string;
  post_id: string;
  adviser_id: string;
  author_label: string;
  body: string;
  helpful_count: number;
  created_at: string;
  i_marked_helpful?: boolean;
};

const CATEGORIES: Record<string, { label: string; color: string }> = {
  RISK:               { label: 'Risk & Protection',   color: '#059669' },
  TAX:                { label: 'Tax Planning',         color: '#C9A96E' },
  INVESTMENTS:        { label: 'Investments',          color: '#2563EB' },
  ESTATE:             { label: 'Estate & Legacy',      color: '#7C3AED' },
  HEALTH:             { label: 'Health & Medical Aid', color: '#DC2626' },
  BUSINESS:           { label: 'Business Assurance',  color: '#D97706' },
  DISABILITY:         { label: 'Disability',           color: '#0891B2' },
  RETIREMENT:         { label: 'Retirement',           color: '#10B981' },
  GENERAL:            { label: 'General',              color: '#4A6B5E' },
};

function CatBadge({ cat }: { cat: string }) {
  const c = CATEGORIES[cat] ?? { label: cat, color: '#4A6B5E' };
  return (
    <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full"
      style={{ background: c.color + '22', color: c.color }}>
      {c.label}
    </span>
  );
}

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });

export default function Forum() {
  const [currentUserId, setCurrentUserId] = useState('');
  const [posts,         setPosts]         = useState<Post[]>([]);
  const [selected,      setSelected]      = useState<Post | null>(null);
  const [replies,       setReplies]       = useState<Reply[]>([]);
  const [loading,       setLoading]       = useState(true);
  const [catFilter,     setCatFilter]     = useState('ALL');
  const [helpfulIds,    setHelpfulIds]    = useState<Set<string>>(new Set());

  const [showNew,     setShowNew]    = useState(false);
  const [newTitle,    setNewTitle]   = useState('');
  const [newBody,     setNewBody]    = useState('');
  const [newCat,      setNewCat]     = useState('RISK');
  const [isAnon,      setIsAnon]     = useState(true);
  const [posting,     setPosting]    = useState(false);

  const [replyBody,   setReplyBody]  = useState('');
  const [replyAnon,   setReplyAnon]  = useState(true);
  const [postingReply, setPostingReply] = useState(false);

  const repliesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      setCurrentUserId(user.id);

      const { data } = await supabase
        .from('planning_forum_posts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      setPosts((data as Post[]) || []);
      setLoading(false);
    }
    load();
  }, []);

  async function openPost(p: Post) {
    setSelected(p);
    setReplyBody('');
    const { data: rData } = await supabase
      .from('planning_forum_replies')
      .select('*')
      .eq('post_id', p.id)
      .order('created_at');

    const rList = (rData as Reply[]) || [];

    // Check which replies this user marked helpful
    if (currentUserId && rList.length > 0) {
      const { data: helpful } = await supabase
        .from('planning_forum_helpful')
        .select('reply_id')
        .eq('adviser_id', currentUserId)
        .in('reply_id', rList.map(r => r.id));
      const helpfulSet = new Set((helpful || []).map((h: { reply_id: string }) => h.reply_id));
      setHelpfulIds(helpfulSet);
      setReplies(rList.map(r => ({ ...r, i_marked_helpful: helpfulSet.has(r.id) })));
    } else {
      setHelpfulIds(new Set());
      setReplies(rList);
    }

    setTimeout(() => repliesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 150);
  }

  async function createPost() {
    if (!newTitle.trim() || !newBody.trim() || posting) return;
    setPosting(true);
    const { data } = await supabase.from('planning_forum_posts').insert({
      title: newTitle.trim(),
      body: newBody.trim(),
      category: newCat,
      is_anonymous: isAnon,
    }).select().single();
    if (data) {
      setPosts(prev => [data as Post, ...prev]);
      setShowNew(false);
      setNewTitle(''); setNewBody(''); setNewCat('RISK'); setIsAnon(true);
      openPost(data as Post);
    }
    setPosting(false);
  }

  async function postReply() {
    if (!replyBody.trim() || !selected || postingReply) return;
    setPostingReply(true);
    const { data } = await supabase.from('planning_forum_replies').insert({
      post_id: selected.id,
      body: replyBody.trim(),
      is_anonymous: replyAnon,
    }).select().single();
    if (data) {
      const newReply = data as Reply;
      setReplies(prev => [...prev, newReply]);
      setSelected(prev => prev ? { ...prev, reply_count: prev.reply_count + 1 } : prev);
      setPosts(prev => prev.map(p => p.id === selected.id ? { ...p, reply_count: p.reply_count + 1 } : p));
      setReplyBody('');
      setTimeout(() => repliesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    }
    setPostingReply(false);
  }

  async function markHelpful(reply: Reply) {
    if (!currentUserId) return;
    if (reply.i_marked_helpful) return;
    const { error } = await supabase.from('planning_forum_helpful').insert({
      reply_id: reply.id,
      adviser_id: currentUserId,
    });
    if (!error) {
      setReplies(prev => prev.map(r =>
        r.id === reply.id
          ? { ...r, helpful_count: r.helpful_count + 1, i_marked_helpful: true }
          : r
      ));
    }
  }

  const filtered = catFilter === 'ALL' ? posts : posts.filter(p => p.category === catFilter);

  // ── Post thread view ──────────────────────────────────────────────────────
  if (selected) {
    return (
      <div className="px-4 pt-4 pb-6 max-w-lg mx-auto">
        <div className="flex items-start gap-3 mb-4">
          <button onClick={() => setSelected(null)}
            className="text-[#4A6B5E] hover:text-white text-sm mt-0.5 transition-colors flex-shrink-0">←</button>
          <div className="flex-1 min-w-0">
            <div className="mb-1"><CatBadge cat={selected.category} /></div>
            <h2 className="text-white font-bold text-base leading-snug">{selected.title}</h2>
            <div className="text-[#4A6B5E] text-[10px] mt-0.5">
              {selected.author_label} · {fmt(selected.created_at)}
            </div>
          </div>
        </div>

        {/* Original post body */}
        <div className="card p-4 mb-3">
          <p className="text-sm leading-relaxed whitespace-pre-wrap" style={{ color: 'rgba(255,255,255,0.78)' }}>
            {selected.body}
          </p>
          <div className="flex items-center gap-4 mt-3 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
            <span className="text-[10px]" style={{ color: '#4A6B5E' }}>{selected.reply_count} {selected.reply_count === 1 ? 'reply' : 'replies'}</span>
            <span className="text-[10px]" style={{ color: '#4A6B5E' }}>{selected.helpful_count} helpful</span>
          </div>
        </div>

        {/* Replies */}
        {replies.length > 0 && (
          <div className="space-y-2.5 mb-3">
            {replies.map(r => (
              <div key={r.id} className="card p-4">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-semibold" style={{ color: 'rgba(255,255,255,0.4)' }}>
                    {r.author_label}
                  </span>
                  <span className="text-[9px]" style={{ color: '#4A6B5E' }}>{fmt(r.created_at)}</span>
                </div>
                <p className="text-xs leading-relaxed whitespace-pre-wrap mb-3" style={{ color: 'rgba(255,255,255,0.75)' }}>
                  {r.body}
                </p>
                <button
                  onClick={() => markHelpful(r)}
                  disabled={r.i_marked_helpful || r.adviser_id === currentUserId}
                  className="flex items-center gap-1.5 text-[10px] font-semibold transition-colors"
                  style={{ color: r.i_marked_helpful ? '#34D399' : 'rgba(255,255,255,0.3)', cursor: (r.i_marked_helpful || r.adviser_id === currentUserId) ? 'default' : 'pointer' }}>
                  <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor">
                    <path d="M2 6h2v7H2zM5.5 5.5A1 1 0 0 1 6.5 4.5h4a1 1 0 0 1 .9.56l1.4 2.8A1 1 0 0 1 12.5 9h-2v2.5a1 1 0 0 1-1 1 1 1 0 0 1-1-1V9H6.5a1 1 0 0 1-1-1V6.5A1 1 0 0 1 5.5 5.5z"/>
                  </svg>
                  {r.i_marked_helpful ? 'Helpful' : 'Mark helpful'} · {r.helpful_count}
                </button>
              </div>
            ))}
          </div>
        )}

        {replies.length === 0 && (
          <div className="text-[#4A6B5E] text-xs italic text-center py-6">
            Be the first to respond to this scenario.
          </div>
        )}
        <div ref={repliesEndRef} />

        {/* Reply composer */}
        <div className="card p-4 mt-2 space-y-2.5">
          <div className="label text-[11px]">Add your perspective</div>
          <textarea
            rows={4}
            value={replyBody}
            onChange={e => setReplyBody(e.target.value)}
            placeholder="Share your approach, what worked for a similar case, or what you'd consider first…"
            className="w-full bg-[#0A1A12] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-xs text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669] resize-none leading-relaxed"
          />
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={replyAnon} onChange={e => setReplyAnon(e.target.checked)}
              className="accent-[#059669] w-3.5 h-3.5" />
            <span className="text-[10px] text-[#4A6B5E]">Post anonymously</span>
          </label>
          <button onClick={postReply} disabled={!replyBody.trim() || postingReply}
            className="w-full py-2.5 bg-[#059669] rounded-xl text-xs font-bold text-white disabled:opacity-40 hover:bg-[#047857] transition-colors">
            {postingReply ? 'Posting…' : 'Post Reply'}
          </button>
        </div>
      </div>
    );
  }

  // ── List view ─────────────────────────────────────────────────────────────
  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">
      <div className="mb-5">
        <h1 className="text-white text-xl font-bold">Planning Forum</h1>
        <p className="text-[#4A6B5E] text-xs mt-0.5 leading-relaxed">
          An open forum for advisers to discuss anonymised client scenarios, planning approaches, and solutions. All scenarios are anonymised — no client names or identifiers.
        </p>
      </div>

      <button onClick={() => setShowNew(true)}
        className="w-full py-3 rounded-2xl text-sm font-bold mb-5 transition-colors"
        style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
        + Post a Scenario
      </button>

      {/* Category filter */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-4" style={{ scrollbarWidth: 'none' }}>
        {(['ALL', ...Object.keys(CATEGORIES)] as const).map(k => (
          <button key={k} onClick={() => setCatFilter(k)}
            className="flex-shrink-0 px-3 py-1.5 rounded-full text-[10px] font-bold transition-colors"
            style={{
              background: catFilter === k ? '#059669' : 'rgba(255,255,255,0.05)',
              color: catFilter === k ? '#fff' : '#4A6B5E',
            }}>
            {k === 'ALL' ? 'All' : (CATEGORIES[k]?.label ?? k)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 card animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-3xl mb-3">💬</div>
          <div className="text-white font-semibold text-sm mb-1">No posts yet</div>
          <div className="text-[#4A6B5E] text-xs leading-relaxed">
            Share a scenario or planning challenge — keep it anonymised and let the community help you think it through.
          </div>
        </div>
      ) : (
        filtered.map(p => (
          <button key={p.id} onClick={() => openPost(p)}
            className="w-full text-left card p-4 mb-3 hover:border-[#059669]/30 transition-colors active:scale-[0.99]">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <CatBadge cat={p.category} />
            </div>
            <div className="text-white font-semibold text-sm mb-1 leading-snug">{p.title}</div>
            <div className="text-[#4A6B5E] text-[10px] leading-relaxed line-clamp-2 mb-2">
              {p.body}
            </div>
            <div className="flex items-center gap-4">
              <span className="text-[10px]" style={{ color: '#4A6B5E' }}>💬 {p.reply_count}</span>
              <span className="text-[10px]" style={{ color: '#4A6B5E' }}>👍 {p.helpful_count}</span>
              <span className="text-[10px] ml-auto" style={{ color: '#4A6B5E' }}>{p.author_label} · {fmt(p.created_at)}</span>
            </div>
          </button>
        ))
      )}

      {/* New post bottom sheet */}
      {showNew && (
        <>
          <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm" onClick={() => setShowNew(false)} />
          <div className="fixed bottom-0 left-0 right-0 z-50 rounded-t-3xl px-5 pt-4 pb-10 max-h-[90vh] overflow-y-auto"
            style={{ background: '#0A1A12', borderTop: '1px solid rgba(255,255,255,0.09)', boxShadow: '0 -12px 48px rgba(0,0,0,0.6)' }}>
            <div className="w-8 h-1 rounded-full mx-auto mb-4" style={{ background: 'rgba(255,255,255,0.15)' }} />
            <div className="text-white font-bold text-base mb-1">Post a Scenario</div>
            <p className="text-[#4A6B5E] text-xs mb-4 leading-relaxed">
              Anonymise the client. Share the planning challenge — age range, need, complexity — not the name.
            </p>
            <div className="space-y-3">
              <div>
                <label className="label block mb-1.5">Category</label>
                <select value={newCat} onChange={e => setNewCat(e.target.value)}
                  className="w-full bg-[#0A2318] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-[#059669]">
                  {Object.entries(CATEGORIES).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label block mb-1.5">Scenario Title</label>
                <input type="text" value={newTitle} onChange={e => setNewTitle(e.target.value)}
                  placeholder="e.g. 55-year-old with no will, R4m estate, two providers"
                  className="w-full bg-[#0A2318] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-sm text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669]" />
              </div>
              <div>
                <label className="label block mb-1.5">The Challenge</label>
                <textarea rows={5} value={newBody} onChange={e => setNewBody(e.target.value)}
                  placeholder="Describe the client scenario, the planning gap, and what you're trying to solve…"
                  className="w-full bg-[#0A2318] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-sm text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669] resize-none leading-relaxed" />
              </div>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={isAnon} onChange={e => setIsAnon(e.target.checked)}
                  className="accent-[#059669] w-3.5 h-3.5" />
                <span className="text-[10px] text-[#4A6B5E]">Post as anonymous adviser</span>
              </label>
              <div className="rounded-xl px-3 py-2.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                <p className="text-[9px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.3)' }}>
                  Do not include client names, ID numbers, employer names, policy numbers, or any other identifying information. All posts are visible to all advisers on the platform.
                </p>
              </div>
              <button onClick={createPost} disabled={!newTitle.trim() || !newBody.trim() || posting}
                className="w-full py-3 rounded-2xl text-sm font-bold bg-[#059669] text-white disabled:opacity-40 hover:bg-[#047857] transition-colors">
                {posting ? 'Posting…' : 'Post Scenario'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
