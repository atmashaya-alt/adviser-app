import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useEffect, useState } from 'react';
import P3Logo from './P3Logo';

const NAV = [
  {
    to: '/dashboard', label: 'Home',
    icon: (active: boolean) => (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d="M3 12L12 3L21 12V20C21 20.552 20.552 21 20 21H15V16H9V21H4C3.448 21 3 20.552 3 20V12Z"
          stroke={active ? '#34D399' : 'rgba(255,255,255,0.4)'} strokeWidth="1.75" strokeLinejoin="round"/>
      </svg>
    ),
  },
  {
    to: '/clients', label: 'Clients',
    icon: (active: boolean) => (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <circle cx="9" cy="7.5" r="3.5" stroke={active ? '#34D399' : 'rgba(255,255,255,0.4)'} strokeWidth="1.75"/>
        <path d="M2 20C2 16.5 5.134 14 9 14C12.866 14 16 16.5 16 20"
          stroke={active ? '#34D399' : 'rgba(255,255,255,0.4)'} strokeWidth="1.75" strokeLinecap="round"/>
        <path d="M17 10C18.5 10 19.5 11 19.5 12.5C19.5 14 18.5 15 17 15M19.5 17C21.5 17.5 22 19 22 20.5"
          stroke={active ? '#34D399' : 'rgba(255,255,255,0.4)'} strokeWidth="1.75" strokeLinecap="round"/>
      </svg>
    ),
  },
  {
    to: '/pipeline', label: 'Pipeline',
    icon: (active: boolean) => (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <path d="M3 4H21L14.5 11.5V19L9.5 21V11.5L3 4Z"
          stroke={active ? '#34D399' : 'rgba(255,255,255,0.4)'} strokeWidth="1.75" strokeLinejoin="round"/>
      </svg>
    ),
  },
  {
    to: '/calendar', label: 'Calendar',
    icon: (active: boolean) => (
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="5" width="18" height="16" rx="2.5"
          stroke={active ? '#34D399' : 'rgba(255,255,255,0.4)'} strokeWidth="1.75"/>
        <path d="M3 10H21" stroke={active ? '#34D399' : 'rgba(255,255,255,0.4)'} strokeWidth="1.75"/>
        <path d="M8 3V7M16 3V7"
          stroke={active ? '#34D399' : 'rgba(255,255,255,0.4)'} strokeWidth="1.75" strokeLinecap="round"/>
        <circle cx="8" cy="15" r="1" fill={active ? '#34D399' : 'rgba(255,255,255,0.4)'}/>
        <circle cx="12" cy="15" r="1" fill={active ? '#34D399' : 'rgba(255,255,255,0.4)'}/>
        <circle cx="16" cy="15" r="1" fill={active ? '#34D399' : 'rgba(255,255,255,0.4)'}/>
      </svg>
    ),
  },
];

const MORE_PAGES = [
  { to: '/fna/new',             label: 'FNA Report',    icon: '📊' },
  { to: '/tasks',               label: 'Tasks',         icon: '✅' },
  { to: '/workflows',           label: 'Workflows',     icon: '⚡' },
  { to: '/crm-meetings',        label: 'Meetings',      icon: '📅' },
  { to: '/generate-docs',       label: 'Generate Docs', icon: '📄' },
  { to: '/leads',               label: 'Leads',         icon: '🔍' },
  { to: '/group-schemes',       label: 'Group Schemes', icon: '🏢' },
  { to: '/claims',              label: 'Claims',       icon: '⚖️'  },
  { to: '/advisory-compliance', label: 'Compliance',  icon: '📋' },
  { to: '/consult',             label: 'Consult',      icon: '💬' },
  { to: '/forum',               label: 'Forum',        icon: '🏛️' },
  { to: '/counsel',             label: 'Counsel',      icon: '🤝' },
  { to: '/production',          label: 'Production',   icon: '📈' },
  { to: '/commission',          label: 'Commission',   icon: '💰' },
  { to: '/ops',                 label: 'Operations',   icon: '⚙️'  },
  { to: '/tools',               label: 'Tools',        icon: '🧮' },
];

function GridIcon({ active }: { active: boolean }) {
  const c = active ? '#34D399' : 'rgba(255,255,255,0.4)';
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <circle cx="5.5"  cy="5.5"  r="2" fill={c}/>
      <circle cx="12"   cy="5.5"  r="2" fill={c}/>
      <circle cx="18.5" cy="5.5"  r="2" fill={c}/>
      <circle cx="5.5"  cy="12"   r="2" fill={c}/>
      <circle cx="12"   cy="12"   r="2" fill={c}/>
      <circle cx="18.5" cy="12"   r="2" fill={c}/>
      <circle cx="5.5"  cy="18.5" r="2" fill={c}/>
      <circle cx="12"   cy="18.5" r="2" fill={c}/>
      <circle cx="18.5" cy="18.5" r="2" fill={c}/>
    </svg>
  );
}

export default function Layout() {
  const navigate = useNavigate();
  const [unread,            setUnread]           = useState(0);
  const [authResponses,     setAuthResponses]     = useState(0);
  const [shieldBadge,       setShieldBadge]       = useState(0);
  const [urgentShieldCount, setUrgentShieldCount] = useState(0);
  const [contactBadge,      setContactBadge]      = useState(0);
  const [scrolled,      setScrolled]     = useState(false);
  const [moreOpen,      setBotOpen]      = useState(false);
  const [burgerOpen,    setBurgerOpen]   = useState(false);
  const [disclosuresOpen, setDisclosuresOpen] = useState(false);

  useEffect(() => {
    supabase.from('shield_enquiries').select('id',{count:'exact',head:true}).eq('status','RECEIVED')
      .then(({count}) => setUnread(count||0));
    supabase.auth.getUser().then(({data:{user}}) => {
      if (!user) return;
      supabase.from('consent_requests').select('id',{count:'exact',head:true}).eq('adviser_id',user.id).in('status',['ACCEPTED','DECLINED'])
        .then(({count}) => setAuthResponses(count||0));
      supabase.from('tasks').select('id',{count:'exact',head:true}).eq('task_type','shield_request').eq('assignee_id',user.id).eq('status','todo')
        .then(({count}) => setShieldBadge(count||0));
      supabase.from('tasks').select('id',{count:'exact',head:true}).eq('task_type','shield_request').eq('assignee_id',user.id).eq('status','todo').eq('priority','urgent')
        .then(({count}) => setUrgentShieldCount(count||0));
      supabase.from('contact_requests').select('id',{count:'exact',head:true}).eq('adviser_id',user.id).eq('status','unread')
        .then(({count}) => setContactBadge(count||0));
    });
  }, []);

  useEffect(() => {
    const el = document.querySelector('main');
    if (!el) return;
    const fn = () => setScrolled(el.scrollTop > 8);
    el.addEventListener('scroll', fn);
    return () => el.removeEventListener('scroll', fn);
  }, []);

  function closeAll() { setBurgerOpen(false); setBotOpen(false); }

  async function signOut() { closeAll(); await supabase.auth.signOut(); navigate('/login'); }

  async function openScrap3() {
    const {data:{session}} = await supabase.auth.getSession();
    const base = 'https://scrap3-xi.vercel.app';
    const hash = session
      ? `access_token=${session.access_token}&refresh_token=${session.refresh_token}&token_type=bearer&expires_in=3600`
      : null;
    window.open(hash ? `${base}/dashboard#${hash}` : `${base}/login`, '_blank');
    closeAll();
  }

  const totalBadge = (unread || 0) + (authResponses || 0) + (contactBadge || 0);

  return (
    <div className="min-h-screen flex flex-col" style={{background:'transparent'}}>

      {/* ── Header ────────────────────────────────────────── */}
      <header
        className="px-4 py-3 flex items-center justify-between sticky top-0 z-20 transition-all duration-300"
        style={{
          background: scrolled ? 'rgba(8,14,11,0.92)' : 'rgba(8,14,11,0.72)',
          backdropFilter: 'blur(32px) saturate(180%)',
          WebkitBackdropFilter: 'blur(32px) saturate(180%)',
          borderBottom: scrolled ? '1px solid rgba(255,255,255,0.07)' : '1px solid transparent',
          boxShadow: scrolled ? '0 2px 20px rgba(0,0,0,0.3)' : 'none',
        }}
      >
        <div className="flex items-center gap-2.5">
          <P3Logo size={34} />
          <div>
            <div className="font-bold text-sm tracking-tight leading-none text-white">
              PARTRIDG<span style={{color:'#C9A96E'}}>3</span>
            </div>
            <div className="text-[9px] leading-none mt-0.5" style={{color:'rgba(255,255,255,0.28)'}}>Adviser App</div>
          </div>
        </div>

        {/* Desktop controls */}
        <div className="hidden sm:flex items-center gap-3">
          <button onClick={openScrap3}
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg"
            style={{background:'rgba(52,211,153,0.08)', color:'#34D399', border:'1px solid rgba(52,211,153,0.15)'}}>
            Scrap3 <span style={{opacity:0.5}}>↗</span>
          </button>
          <button onClick={() => navigate('/clients/new')}
            className="text-white text-xs font-semibold px-3 py-1.5 rounded-lg"
            style={{background:'linear-gradient(135deg,#059669,#047857)', boxShadow:'0 2px 8px rgba(5,150,105,0.3)'}}>
            + New Client
          </button>
          <button onClick={() => navigate('/auth-requests')} className="relative w-8 h-8 flex items-center justify-center" style={{color:'rgba(255,255,255,0.4)'}}>
            <span className="text-lg">🔐</span>
            {authResponses>0 && <span className="absolute top-0 right-0 w-4 h-4 text-[#0F1E19] text-[8px] font-bold rounded-full flex items-center justify-center" style={{background:'#34D399'}}>{authResponses>9?'9+':authResponses}</span>}
          </button>
          <button onClick={() => navigate('/inbox')} className="relative w-8 h-8 flex items-center justify-center" style={{color:'rgba(255,255,255,0.4)'}}>
            <span className="text-lg">🔔</span>
            {unread>0 && <span className="absolute top-0 right-0 w-4 h-4 text-[#0F1E19] text-[8px] font-bold rounded-full flex items-center justify-center" style={{background:'#C9A96E'}}>{unread>9?'9+':unread}</span>}
          </button>
          <button onClick={signOut} className="text-xs" style={{color:'rgba(255,255,255,0.35)'}}>Sign out</button>
        </div>

        {/* Mobile: bell + burger grouped on the right */}
        <div className="sm:hidden flex items-center gap-1">
          <button
            onClick={() => navigate('/inbox')}
            className="relative w-10 h-10 flex items-center justify-center rounded-xl"
            style={{color:'rgba(255,255,255,0.5)'}}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path d="M6 10a6 6 0 0112 0v3l2 3H4l2-3v-3z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round"/>
              <path d="M10 20a2 2 0 004 0" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"/>
            </svg>
            {totalBadge > 0 && (
              <span className="absolute top-1.5 right-1.5 w-3.5 h-3.5 text-[#0F1E19] text-[7px] font-black rounded-full flex items-center justify-center"
                style={{background:'#34D399'}}>{totalBadge > 9 ? '9+' : totalBadge}</span>
            )}
          </button>

          <button
            onClick={() => setBurgerOpen(o => !o)}
            className="relative w-10 h-10 flex flex-col items-center justify-center gap-1.5 rounded-xl"
            style={{background: burgerOpen ? 'rgba(52,211,153,0.1)' : 'transparent'}}
          >
          {burgerOpen ? (
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <line x1="3" y1="3" x2="15" y2="15" stroke="white" strokeWidth="1.8" strokeLinecap="round"/>
              <line x1="15" y1="3" x2="3" y2="15" stroke="white" strokeWidth="1.8" strokeLinecap="round"/>
            </svg>
          ) : (
            <>
              <span className="block w-5 h-[1.75px] rounded-full" style={{background:'rgba(255,255,255,0.75)'}}/>
              <span className="block w-4 h-[1.75px] rounded-full" style={{background:'rgba(255,255,255,0.5)'}}/>
              <span className="block w-5 h-[1.75px] rounded-full" style={{background:'rgba(255,255,255,0.75)'}}/>
            </>
          )}
          {/* badge moved to bell button */}
          </button>
        </div>
      </header>

      {/* ── Burger dropdown ───────────────────────────────── */}
      {burgerOpen && (
        <>
          <div className="fixed inset-0 z-30 sm:hidden" onClick={closeAll}
            style={{background:'rgba(0,0,0,0.45)', backdropFilter:'blur(6px)', WebkitBackdropFilter:'blur(6px)'}}/>
          <div className="fixed top-[62px] right-3 z-40 sm:hidden rounded-2xl overflow-hidden w-52"
            style={{background:'#0A1A12', border:'1px solid rgba(255,255,255,0.09)', boxShadow:'0 12px 48px rgba(0,0,0,0.6)'}}>
            <button onClick={() => { closeAll(); navigate('/clients/new'); }}
              className="w-full flex items-center gap-3 px-4 py-4 text-sm font-bold text-white"
              style={{background:'linear-gradient(135deg,#059669,#047857)'}}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                <line x1="8" y1="2" x2="8" y2="14" stroke="white" strokeWidth="1.75" strokeLinecap="round"/>
                <line x1="2" y1="8" x2="14" y2="8" stroke="white" strokeWidth="1.75" strokeLinecap="round"/>
              </svg>
              New Client
            </button>
            <div style={{borderTop:'1px solid rgba(255,255,255,0.06)'}}>
              {[
                { label:'Inbox', icon:'🔔', path:'/inbox', badge: unread },
                { label:'Auth Requests', icon:'🔐', path:'/auth-requests', badge: authResponses },
                { label:'Client Messages', icon:'💬', path:'/clients', badge: contactBadge },
              ].map(item => (
                <button key={item.path} onClick={() => { closeAll(); navigate(item.path); }}
                  className="w-full flex items-center justify-between px-4 py-3.5 text-sm"
                  style={{color:'rgba(255,255,255,0.78)', borderBottom:'1px solid rgba(255,255,255,0.05)'}}>
                  <span className="flex items-center gap-3"><span className="text-base">{item.icon}</span>{item.label}</span>
                  {item.badge > 0 && (
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full min-w-[20px] text-center"
                      style={{background:'#34D399', color:'#0F1E19'}}>{item.badge}</span>
                  )}
                </button>
              ))}
              <button onClick={() => { closeAll(); navigate('/profile'); }}
                className="w-full flex items-center gap-3 px-4 py-3.5 text-sm"
                style={{color:'rgba(255,255,255,0.78)', borderBottom:'1px solid rgba(255,255,255,0.05)'}}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="8" r="4" stroke="rgba(255,255,255,0.6)" strokeWidth="1.7"/>
                  <path d="M4 20c0-4 3.582-7 8-7s8 3 8 7" stroke="rgba(255,255,255,0.6)" strokeWidth="1.7" strokeLinecap="round"/>
                </svg>
                My Profile
              </button>
              <button onClick={openScrap3}
                className="w-full flex items-center justify-between px-4 py-3.5 text-sm"
                style={{color:'rgba(255,255,255,0.78)', borderBottom:'1px solid rgba(255,255,255,0.05)'}}>
                <span className="flex items-center gap-3"><span className="text-base">🖥️</span>Scrap3</span>
                <span style={{color:'rgba(255,255,255,0.25)', fontSize:'12px'}}>↗</span>
              </button>
              <button onClick={signOut}
                className="w-full flex items-center gap-3 px-4 py-3.5 text-sm font-medium"
                style={{color:'#F87171'}}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                  <path d="M9 21H5C4.448 21 4 20.552 4 20V4C4 3.448 4.448 3 5 3H9M16 17L21 12L16 7M21 12H9"
                    stroke="#F87171" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                Sign Out
              </button>
            </div>
          </div>
        </>
      )}

      <main className="flex-1 pb-24" onClick={() => { if (burgerOpen) closeAll(); }}>
        <Outlet />
        {/* ── Adviser compliance reminder ─────────────────────── */}
        <div className="mx-4 mb-3 mt-2 rounded-2xl px-4 py-3"
          style={{background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.06)'}}>
          {/* Always visible — not gated behind the toggle below */}
          <p className="text-[8.5px] leading-relaxed font-semibold mb-2" style={{color:'rgba(255,255,255,0.30)'}}>
            You are a licensed Financial Services Provider operating in your personal professional capacity under the FAIS Act, No. 37 of 2002. All advice, recommendations, and planning decisions produced through this platform are yours — made by you, as the human adviser. Partridg3 is a technology platform only; it does not plan, advise, or make any decision on your behalf.
          </p>
          <button
            type="button"
            onClick={() => setDisclosuresOpen(o => !o)}
            className="w-full flex items-center justify-between gap-3 py-0.5"
            aria-expanded={disclosuresOpen}
          >
            <span className="text-[8.5px] font-bold uppercase tracking-widest" style={{color:'rgba(255,255,255,0.30)'}}>
              Full legal &amp; compliance disclosures
            </span>
            <svg
              width="11" height="11" viewBox="0 0 24 24" fill="none"
              style={{ flexShrink: 0, transition: 'transform 0.15s', transform: disclosuresOpen ? 'rotate(180deg)' : 'none' }}
            >
              <path d="M6 9l6 6 6-6" stroke="rgba(255,255,255,0.30)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          {disclosuresOpen && (
            <div className="space-y-2 pt-2">
              <p className="text-[8.5px] leading-relaxed" style={{color:'rgba(255,255,255,0.18)'}}>
                Documents generated on this platform — including FNA summaries, ROA drafts, FAIS disclosure templates, and DebiCheck records — are supplementary guardrails and additional protection only. They do not replace or substitute the compliance documentation prescribed by your FSP. Your FSP's requirements and prescribed documents take precedence at all times. Never use Partridg3 documents as a substitute for what your FSP requires.
              </p>
              <p className="text-[8.5px] leading-relaxed" style={{color:'rgba(255,255,255,0.14)'}}>
                Partridg3 (Pty) Ltd is a technology platform only. It bears no liability for advice given by advisers using this platform. All client data is processed under POPIA (Act 4 of 2013). Ensure all FSP-prescribed consents, FAIS disclosures, and record-keeping obligations are fulfilled before progressing any case.
              </p>
              <p className="text-[8px]" style={{color:'rgba(255,255,255,0.08)'}}>
                FAIS Act 37 of 2002 · POPIA Act 4 of 2013 · FSCA · TCF Framework
              </p>
            </div>
          )}
        </div>
      </main>

      {/* ── More bottom sheet ─────────────────────────────── */}
      {moreOpen && (
        <>
          <div className="fixed inset-0 z-30"
            style={{background:'rgba(0,0,0,0.6)', backdropFilter:'blur(6px)', WebkitBackdropFilter:'blur(6px)'}}
            onClick={() => setBotOpen(false)}/>
          <div className="fixed bottom-0 left-0 right-0 z-40 rounded-t-3xl px-5 pt-3 pb-8"
            style={{background:'#0A1A12', borderTop:'1px solid rgba(255,255,255,0.09)', boxShadow:'0 -12px 48px rgba(0,0,0,0.5)'}}>
            <div className="w-8 h-1 rounded-full mx-auto mb-4" style={{background:'rgba(255,255,255,0.15)'}}/>
            <p className="text-[10px] font-bold uppercase tracking-widest mb-3" style={{color:'#4A6B5E'}}>More</p>
            <div className="grid grid-cols-4 gap-2">
              {MORE_PAGES.map(p => (
                <button key={p.to} onClick={() => { setBotOpen(false); navigate(p.to); }}
                  className="flex flex-col items-center gap-2 py-3.5 px-1 rounded-2xl active:scale-95 transition-transform relative"
                  style={{background:'rgba(255,255,255,0.05)', border:'1px solid rgba(255,255,255,0.07)'}}>
                  <span className="text-xl leading-none">{p.icon}</span>
                  <span className="text-[9px] font-semibold text-center leading-tight" style={{color:'rgba(255,255,255,0.65)'}}>{p.label}</span>
                  {p.to === '/tasks' && shieldBadge > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-4 h-4 text-[7px] font-black rounded-full flex items-center justify-center"
                      style={{background: urgentShieldCount > 0 ? '#EF4444' : '#FBBF24', color: urgentShieldCount > 0 ? '#fff' : '#0F1E19'}}>
                      {shieldBadge > 9 ? '9+' : shieldBadge}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div style={{height:'env(safe-area-inset-bottom)'}}/>
          </div>
        </>
      )}

      {/* ── Bottom nav ────────────────────────────────────── */}
      <nav className="fixed bottom-0 left-0 right-0 flex z-20"
        style={{
          background:'rgba(7,13,10,0.95)',
          backdropFilter:'blur(32px) saturate(180%)',
          WebkitBackdropFilter:'blur(32px) saturate(180%)',
          borderTop:'1px solid rgba(255,255,255,0.08)',
          boxShadow:'0 -2px 24px rgba(0,0,0,0.4)',
          paddingBottom:'env(safe-area-inset-bottom)',
        }}
      >
        {NAV.map(({to, label, icon}) => (
          <NavLink key={to} to={to} onClick={closeAll}
            className="flex-1 flex flex-col items-center justify-center py-2.5 gap-1 relative"
            style={({isActive}) => ({color: isActive ? '#34D399' : 'rgba(255,255,255,0.35)'})}
          >
            {({isActive}) => (
              <>
                {isActive && (
                  <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full"
                    style={{background:'linear-gradient(90deg,transparent,#34D399,transparent)'}}/>
                )}
                {icon(isActive)}
                <span className="text-[10px] font-semibold leading-none"
                  style={{color: isActive ? '#34D399' : 'rgba(255,255,255,0.35)'}}>
                  {label}
                </span>
              </>
            )}
          </NavLink>
        ))}

        {/* More */}
        <button
          onClick={() => { setBurgerOpen(false); setBotOpen(o => !o); }}
          className="flex-1 flex flex-col items-center justify-center py-2.5 gap-1 relative"
          style={{color: moreOpen ? '#34D399' : 'rgba(255,255,255,0.35)'}}
        >
          {moreOpen && (
            <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full"
              style={{background:'linear-gradient(90deg,transparent,#34D399,transparent)'}}/>
          )}
          <GridIcon active={moreOpen}/>
          <span className="text-[10px] font-semibold leading-none"
            style={{color: moreOpen ? '#34D399' : 'rgba(255,255,255,0.35)'}}>More</span>
        </button>
      </nav>
    </div>
  );
}
