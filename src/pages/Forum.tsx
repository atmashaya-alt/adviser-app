import { useEffect, useState, useRef } from 'react';
import { supabase } from '../lib/supabase';

type ForumPost = {
  id: string;
  adviser_id: string;
  display_name: string;
  is_anonymous: boolean;
  category: string;
  title: string;
  body: string;
  reply_count: number;
  helpful_count: number;
  created_at: string;
  updated_at: string;
};

type ForumReply = {
  id: string;
  post_id: string;
  adviser_id: string;
  display_name: string;
  is_anonymous: boolean;
  body: string;
  helpful_count: number;
  created_at: string;
};

const CATEGORIES: Record<string, { label: string; color: string }> = {
  GENERAL:            { label: 'General',            color: '#4A6B5E' },
  RISK:               { label: 'Risk & Protection',  color: '#059669' },
  TAX:                { label: 'Tax Planning',        color: '#C9A96E' },
  INVESTMENTS:        { label: 'Investments',        color: '#2563EB' },
  ESTATE:             { label: 'Estate Planning',    color: '#7C3AED' },
  MEDICAL_AID:        { label: 'Medical Aid',        color: '#EC4899' },
  GROUP_BENEFITS:     { label: 'Group Benefits',     color: '#10B981' },
  BUSINESS_ASSURANCE: { label: 'Business Assurance', color: '#F97316' },
  RETIREMENT:         { label: 'Retirement',         color: '#D97706' },
};

const ANON_ALIAS = 'Anonymous Adviser';

function CatBadge({ cat }: { cat: string }) {
  const c = CATEGORIES[cat] ?? { label: cat, color: '#4A6B5E' };
  return (
    <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full flex-shrink-0"
      style={{ background: c.color + '20', color: c.color }}>
      {c.label}
    </span>
  );
}

function fmtAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60)   return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
}

export default function Forum() {
  const [myId,          setMyId]          = useState('');
  const [myName,        setMyName]        = useState('');
  const [posts,         setPosts]         = useState<ForumPost[]>([]);
  const [loading,       setLoading]       = useState(true);
  const [catFilter,     setCatFilter]     = useState<string>('ALL');
  const [selectedPost,  setSelectedPost]  = useState<ForumPost | null>(null);
  const [replies,       setReplies]       = useState<ForumReply[]>([]);
  const [helpfulIds,    setHelpfulIds]    = useState<Set<string>>(new Set());
  const [repliesLoading, setRepliesLoading] = useState(false);

  // New post sheet
  const [showNew,    setShowNew]    = useState(false);
  const [newTitle,   setNewTitle]   = useState('');
  const [newBody,    setNewBody]    = useState('');
  const [newCat,     setNewCat]     = useState('GENERAL');
  const [newAnon,    setNewAnon]    = useState(false);
  const [creating,   setCreating]   = useState(false);

  // Reply
  const [replyBody,   setReplyBody]   = useState('');
  const [replyAnon,   setReplyAnon]   = useState(false);
  const [postingReply, setPostingReply] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);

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
      setMyName(prof?.display_name || user.email || 'Adviser');

      await loadPosts(user.id);
      setLoading(false);
    }
    init();
  }, []);

  async function loadPosts(uid?: string) {
    const id = uid ?? myId;
    const { data } = await supabase
      .from('planning_forum_posts')
      .select('*')
      .order('updated_at', { ascending: false });
    setPosts((data as ForumPost[]) || []);

    if (id) {
      const { data: helpful } = await supabase
        .from('planning_forum_helpful')
        .select('reply_id')
        .eq('adviser_id', id);
      if (helpful) setHelpfulIds(new Set(helpful.map((r: { reply_id: string }) => r.reply_id)));
    }
  }

  async function openPost(post: ForumPost) {
    setSelectedPost(post);
    setRepliesLoading(true);
    const { data } = await supabase
      .from('planning_forum_replies')
      .select('*')
      .eq('post_id', post.id)
      .order('created_at');
    setReplies((data as ForumReply[]) || []);
    setRepliesLoading(false);
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
  }

  async function createPost() {
    if (!newTitle.trim() || !newBody.trim() || !myId) return;
    setCreating(true);
    const { data } = await supabase.from('planning_forum_posts').insert({
      adviser_id: myId,
      display_name: newAnon ? ANON_ALIAS : myName,
      is_anonymous: newAnon,
      category: newCat,
      title: newTitle.trim(),
      body: newBody.trim(),
    }).select().single();
    if (data) {
      setPosts(prev => [data as ForumPost, ...prev]);
      setShowNew(false);
      setNewTitle(''); setNewBody(''); setNewCat('GENERAL'); setNewAnon(false);
    }
    setCreating(false);
  }

  async function postReply() {
    if (!replyBody.trim() || !selectedPost || !myId) return;
    setPostingReply(true);
    const { data } = await supabase.from('planning_forum_replies').insert({
      post_id: selectedPost.id,
      adviser_id: myId,
      display_name: replyAnon ? ANON_ALIAS : myName,
      is_anonymous: replyAnon,
      body: replyBody.trim(),
    }).select().single();
    if (data) {
      setReplies(prev => [...prev, data as ForumReply]);
      setSelectedPost(p => p ? { ...p, reply_count: p.reply_count + 1 } : p);
      setReplyBody(''); setReplyAnon(false);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 100);
    }
    setPostingReply(false);
  }

  async function toggleHelpful(replyId: string) {
    if (!myId) return;
    const already = helpfulIds.has(replyId);
    if (already) {
      await supabase.from('planning_forum_helpful').delete()
        .eq('reply_id', replyId).eq('adviser_id', myId);
      setHelpfulIds(prev => { const s = new Set(prev); s.delete(replyId); return s; });
      setReplies(prev => prev.map(r => r.id === replyId ? { ...r, helpful_count: Math.max(r.helpful_count - 1, 0) } : r));
    } else {
      const { error } = await supabase.from('planning_forum_helpful').insert({ reply_id: replyId, adviser_id: myId });
      if (!error) {
        setHelpfulIds(prev => new Set([...prev, replyId]));
        setReplies(prev => prev.map(r => r.id === replyId ? { ...r, helpful_count: r.helpful_count + 1 } : r));
      }
    }
  }

  const filtered = catFilter === 'ALL' ? posts : posts.filter(p => p.category === catFilter);

  // ── Post Detail View ──────────────────────────────────────────────────────
  if (selectedPost) {
    return (
      <div className="px-4 pt-4 pb-6 max-w-lg mx-auto">
        <div className="flex items-start gap-3 mb-4">
          <button onClick={() => { setSelectedPost(null); setReplies([]); }}
            className="text-[#4A6B5E] hover:text-white text-sm mt-0.5 transition-colors flex-shrink-0">←</button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <CatBadge cat={selectedPost.category} />
              <span className="text-[9px] text-[#4A6B5E]">{fmtAgo(selectedPost.created_at)}</span>
            </div>
            <h2 className="text-white font-bold text-base leading-snug">{selectedPost.title}</h2>
            <div className="text-[10px] text-[#4A6B5E] mt-0.5">
              {selectedPost.is_anonymous ? 'Anonymous Adviser' : selectedPost.display_name}
            </div>
          </div>
        </div>

        {/* Scenario body */}
        <div className="card p-4 mb-4">
          <p className="text-xs leading-relaxed whitespace-pre-wrap" style={{ color: 'rgba(255,255,255,0.78)' }}>
            {selectedPost.body}
          </p>
        </div>

        {/* Anonymous disclaimer */}
        <div className="rounded-xl px-3 py-2.5 mb-4"
          style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.06)' }}>
          <p className="text-[9px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.22)' }}>
            This is an open planning forum for professional discussion only. No personal client data should be shared here. Anonymous posts protect the identity of contributors. All activity is logged for audit purposes.
          </p>
        </div>

        {/* Replies */}
        <div className="label mb-3">{selectedPost.reply_count} {selectedPost.reply_count === 1 ? 'reply' : 'replies'}</div>

        {repliesLoading ? (
          <div className="space-y-3">
            {[1, 2].map(i => <div key={i} className="card h-20 animate-pulse" />)}
          </div>
        ) : replies.length === 0 ? (
          <div className="card p-6 text-center mb-4">
            <div className="text-2xl mb-2">💬</div>
            <div className="text-white text-sm font-semibold mb-1">No replies yet</div>
            <div className="text-[#4A6B5E] text-xs">Be the first to contribute your thinking.</div>
          </div>
        ) : (
          <div className="space-y-3 mb-4">
            {replies.map(r => (
              <div key={r.id} className="card p-4">
                <div className="flex items-start justify-between gap-3 mb-2 flex-wrap">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {r.is_anonymous ? 'Anonymous Adviser' : r.display_name}
                    </div>
                    <div className="text-[9px] text-[#4A6B5E]">{fmtAgo(r.created_at)}</div>
                  </div>
                  <button
                    onClick={() => toggleHelpful(r.id)}
                    className="flex items-center gap-1.5 flex-shrink-0 transition-colors"
                    style={{ color: helpfulIds.has(r.id) ? '#34D399' : '#4A6B5E' }}>
                    <svg viewBox="0 0 24 24" width="13" height="13" fill={helpfulIds.has(r.id) ? '#34D399' : 'none'}
                      stroke={helpfulIds.has(r.id) ? '#34D399' : '#4A6B5E'} strokeWidth="2">
                      <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z"/>
                      <path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/>
                    </svg>
                    <span className="text-[10px] font-semibold">{r.helpful_count} helpful</span>
                  </button>
                </div>
                <p className="text-xs leading-relaxed whitespace-pre-wrap" style={{ color: 'rgba(255,255,255,0.72)' }}>
                  {r.body}
                </p>
              </div>
            ))}
          </div>
        )}

        <div ref={bottomRef} />

        {/* Reply form */}
        <div className="card p-4 space-y-2.5">
          <div className="label">Add your perspective</div>
          <textarea
            rows={4}
            value={replyBody}
            onChange={e => setReplyBody(e.target.value)}
            placeholder="Share your approach, a solution, or a question worth exploring…"
            className="w-full bg-[#0A1A12] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-xs text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669] resize-none leading-relaxed"
          />
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input type="checkbox" checked={replyAnon} onChange={e => setReplyAnon(e.target.checked)}
              className="accent-[#059669] w-3.5 h-3.5 flex-shrink-0" />
            <span className="text-[10px] text-[#4A6B5E]">Reply anonymously</span>
          </label>
          <button onClick={postReply} disabled={!replyBody.trim() || postingReply}
            className="w-full py-2.5 bg-[#059669] rounded-xl text-xs font-bold text-white disabled:opacity-40 hover:bg-[#047857] transition-colors">
            {postingReply ? 'Posting…' : 'Post Reply'}
          </button>
        </div>
      </div>
    );
  }

  // ── List View ─────────────────────────────────────────────────────────────
  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">
      <div className="mb-5">
        <h1 className="text-white text-xl font-bold">Planning Forum</h1>
        <p className="text-[#4A6B5E] text-xs mt-0.5 leading-relaxed">
          Discuss anonymised client scenarios. Share approaches, close knowledge gaps, and raise the standard together.
        </p>
      </div>

      <button onClick={() => setShowNew(true)}
        className="w-full py-3 rounded-2xl text-sm font-bold mb-5 transition-colors"
        style={{ background: 'linear-gradient(135deg,#059669,#047857)', color: '#fff' }}>
        + Post a Scenario
      </button>

      {/* Category filter */}
      <div className="flex gap-2 overflow-x-auto pb-2 mb-4" style={{ scrollbarWidth: 'none' }}>
        <button onClick={() => setCatFilter('ALL')}
          className="flex-shrink-0 px-3 py-1.5 rounded-full text-[10px] font-bold transition-colors"
          style={{ background: catFilter === 'ALL' ? '#059669' : 'rgba(255,255,255,0.05)', color: catFilter === 'ALL' ? '#fff' : '#4A6B5E' }}>
          All
        </button>
        {Object.entries(CATEGORIES).map(([key, val]) => (
          <button key={key} onClick={() => setCatFilter(key)}
            className="flex-shrink-0 px-3 py-1.5 rounded-full text-[10px] font-bold transition-colors"
            style={{ background: catFilter === key ? val.color : 'rgba(255,255,255,0.05)', color: catFilter === key ? '#fff' : '#4A6B5E' }}>
            {val.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <div key={i} className="card h-28 animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-3xl mb-3">🏛️</div>
          <div className="text-white font-semibold text-sm mb-1">No posts yet</div>
          <div className="text-[#4A6B5E] text-xs leading-relaxed">
            Start the conversation. Post an anonymised scenario and invite the collective to weigh in.
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(post => (
            <button key={post.id} onClick={() => openPost(post)}
              className="w-full text-left card p-4 hover:border-[#059669]/30 transition-colors active:scale-[0.99]">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2 flex-wrap">
                    <CatBadge cat={post.category} />
                    <span className="text-[9px] text-[#4A6B5E]">{fmtAgo(post.updated_at)}</span>
                  </div>
                  <div className="text-white font-semibold text-sm mb-1 leading-snug">{post.title}</div>
                  <div className="text-[10px] text-[#4A6B5E] mb-2">
                    {post.is_anonymous ? 'Anonymous Adviser' : post.display_name}
                  </div>
                  <p className="text-[10px] leading-relaxed line-clamp-2" style={{ color: 'rgba(255,255,255,0.4)' }}>
                    {post.body}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 mt-3 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <span className="flex items-center gap-1.5 text-[10px] text-[#4A6B5E]">
                  <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                  </svg>
                  {post.reply_count} {post.reply_count === 1 ? 'reply' : 'replies'}
                </span>
              </div>
            </button>
          ))}
        </div>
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
              Keep all client details anonymised. Focus on the planning challenge and invite collective thinking.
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
                <label className="label block mb-1.5">Title / Question</label>
                <input type="text" value={newTitle} onChange={e => setNewTitle(e.target.value)}
                  placeholder="e.g. Client in estate freeze — best approach to liquidity?"
                  className="w-full bg-[#0A2318] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-sm text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669]" />
              </div>
              <div>
                <label className="label block mb-1.5">Scenario Detail</label>
                <textarea rows={5} value={newBody} onChange={e => setNewBody(e.target.value)}
                  placeholder="Describe the anonymised scenario, the planning gap you've identified, or the question you're working through…"
                  className="w-full bg-[#0A2318] border border-[#2D4A3E] rounded-xl px-3 py-2.5 text-sm text-white placeholder-[#4A6B5E] focus:outline-none focus:border-[#059669] resize-none leading-relaxed" />
              </div>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input type="checkbox" checked={newAnon} onChange={e => setNewAnon(e.target.checked)}
                  className="accent-[#059669] w-3.5 h-3.5 flex-shrink-0" />
                <span className="text-xs text-[#4A6B5E]">Post anonymously</span>
              </label>
              <button onClick={createPost} disabled={!newTitle.trim() || !newBody.trim() || creating}
                className="w-full py-3 rounded-2xl text-sm font-bold bg-[#059669] text-white disabled:opacity-40 hover:bg-[#047857] transition-colors">
                {creating ? 'Posting…' : 'Post Scenario'}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
