import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

// ─── Labels ──────────────────────────────────────────────────────────────────

const PAGE_LABELS: Record<string, string> = {
  life:           'Life Insurance',
  health:         'Health & Medical',
  investment:     'Investment & Retirement',
  savings:        'Savings & Emergency',
  group_benefits: 'Group Benefits',
  estate:         'Estate Planning',
  wills:          'Wills & Legacy',
  wellness:       'Wellness',
  short_term:     'Short-Term Insurance',
};

const SECTION_LABELS: Record<string, string> = {
  funeral:        'Funeral Cover',
  life:           'Life Cover',
  severe_illness: 'Severe Illness',
  disability:     'Disability Cover',
  income_temp:    'Temp Income Protection',
  income_perm:    'Perm Income Protection',
  education:      'Education Protector',
  group_life:     'Group Life Cover',
  group_disability: 'Group Disability',
  group_income:   'Group Income Protection',
  group_retirement: 'Group Retirement',
};

// ─── Types ───────────────────────────────────────────────────────────────────

interface RawEvent {
  page_key:     string;
  section_key:  string | null;
  event_type:   string;
}

interface PageSignal {
  pageKey:         string;
  viewed:          boolean;
  scrolledToMid:   boolean;
  scrolledToEnd:   boolean;
  expandedSections: string[];
  score:           number;
}

interface Hint {
  icon:  string;
  text:  string;
  urgency: 'lead' | 'note' | 'gap';
}

// ─── Signal scoring ───────────────────────────────────────────────────────────

function deriveSignals(events: RawEvent[]): PageSignal[] {
  const map = new Map<string, PageSignal>();

  for (const ev of events) {
    if (!map.has(ev.page_key)) {
      map.set(ev.page_key, {
        pageKey: ev.page_key, viewed: false,
        scrolledToMid: false, scrolledToEnd: false,
        expandedSections: [], score: 0,
      });
    }
    const s = map.get(ev.page_key)!;

    if (ev.event_type === 'view_enter')     { s.viewed = true;         s.score += 1; }
    if (ev.event_type === 'scroll_mid')     { s.scrolledToMid = true;  s.score += 2; }
    if (ev.event_type === 'scroll_bottom')  { s.scrolledToEnd = true;  s.score += 3; }
    if (ev.event_type === 'section_expand' && ev.section_key) {
      if (!s.expandedSections.includes(ev.section_key)) {
        s.expandedSections.push(ev.section_key);
        s.score += 2;
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => b.score - a.score);
}

// ─── Hint generation ──────────────────────────────────────────────────────────

function generateHints(signals: PageSignal[]): Hint[] {
  const hints: Hint[] = [];

  for (const s of signals) {
    const label     = PAGE_LABELS[s.pageKey] ?? s.pageKey;
    const sections  = s.expandedSections.map(k => SECTION_LABELS[k] ?? k);
    const multiSec  = sections.length > 1;
    const singleSec = sections.length === 1;

    if (s.score >= 6 && s.scrolledToEnd && sections.length > 0) {
      hints.push({
        urgency: 'lead',
        icon: '🎯',
        text: multiSec
          ? `Lead with ${label} — client explored it thoroughly and opened ${sections.slice(0, 2).join(' and ')}`
          : `Lead with ${label} (specifically ${sections[0]}) — client engaged deeply here`,
      });
    } else if (s.score >= 6 && s.scrolledToEnd) {
      hints.push({
        urgency: 'lead',
        icon: '📖',
        text: `Client read ${label} in full — they arrive informed; skip the intro and go straight to their gaps`,
      });
    } else if (s.scrolledToMid && sections.length > 0) {
      hints.push({
        urgency: 'note',
        icon: '💡',
        text: singleSec
          ? `${sections[0]} is on this client's mind — they opened it within ${label}`
          : `Client opened ${sections.slice(0, 2).join(' and ')} in ${label} — expect questions on these`,
      });
    } else if (s.scrolledToEnd && sections.length === 0) {
      hints.push({
        urgency: 'note',
        icon: '📋',
        text: `${label} was reviewed fully — client is familiar with the basics`,
      });
    } else if (s.viewed && !s.scrolledToMid) {
      hints.push({
        urgency: 'note',
        icon: '⚡',
        text: `${label} was opened but only briefly — walk through it together rather than assuming understanding`,
      });
    }

    if (hints.length >= 4) break;
  }

  // Identify important pillars not visited at all
  const visitedKeys = new Set(signals.filter(s => s.viewed).map(s => s.pageKey));
  const important   = ['life', 'group_benefits', 'investment'];
  for (const key of important) {
    if (!visitedKeys.has(key) && hints.length < 5) {
      hints.push({
        urgency: 'gap',
        icon: '⬜',
        text: `${PAGE_LABELS[key]} hasn't been reviewed — introduce it in the meeting`,
      });
    }
  }

  return hints;
}

// ─── Component ────────────────────────────────────────────────────────────────

interface Props {
  clientSaId: string;
}

export default function ClientReadinessBrief({ clientSaId }: Props) {
  const [hints, setHints]       = useState<Hint[] | null>(null);
  const [open, setOpen]         = useState(false);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    if (!clientSaId) return;
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    supabase
      .from('covey_engagement_events')
      .select('page_key,section_key,event_type')
      .eq('client_sa_id', clientSaId)
      .gte('occurred_at', since)
      .then(({ data }) => {
        if (data && data.length > 0) {
          const signals = deriveSignals(data as RawEvent[]);
          setHints(generateHints(signals));
        } else {
          setHints([]);
        }
        setLoading(false);
      });
  }, [clientSaId]);

  if (loading || !hints || hints.length === 0) return null;

  const URGENCY_STYLE: Record<string, { bg: string; border: string; dot: string }> = {
    lead:  { bg: 'rgba(5,150,105,0.06)',  border: 'rgba(5,150,105,0.25)',  dot: '#059669' },
    note:  { bg: 'rgba(245,158,11,0.06)', border: 'rgba(245,158,11,0.25)', dot: '#D97706' },
    gap:   { bg: 'rgba(107,114,128,0.05)', border: 'rgba(107,114,128,0.2)', dot: '#9CA3AF' },
  };

  return (
    <div className="mb-3 rounded-2xl overflow-hidden"
      style={{ border: '1px solid rgba(5,150,105,0.2)', background: 'rgba(5,150,105,0.03)' }}>

      {/* Header */}
      <button
        className="w-full flex items-center justify-between px-4 py-3"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2">
          <span className="text-base">🔎</span>
          <span className="text-xs font-bold" style={{ color: '#059669' }}>Client Readiness Brief</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold"
            style={{ background: 'rgba(5,150,105,0.1)', color: '#059669' }}>
            {hints.length} hint{hints.length !== 1 ? 's' : ''}
          </span>
        </div>
        <span className="text-xs" style={{ color: '#059669', transform: open ? 'rotate(180deg)' : 'none', display: 'inline-block', transition: 'transform 0.2s' }}>▾</span>
      </button>

      {/* Hints */}
      {open && (
        <div className="px-4 pb-4 space-y-2">
          {hints.map((h, i) => {
            const st = URGENCY_STYLE[h.urgency];
            return (
              <div key={i} className="flex items-start gap-3 p-3 rounded-xl"
                style={{ background: st.bg, border: `1px solid ${st.border}` }}>
                <span className="text-sm flex-shrink-0 mt-0.5">{h.icon}</span>
                <p className="text-xs leading-relaxed" style={{ color: '#1A2E22' }}>{h.text}</p>
              </div>
            );
          })}
          <p className="text-[10px] pt-1" style={{ color: '#9CA3AF' }}>
            Based on client activity in their Covey portal · last 30 days
          </p>
        </div>
      )}
    </div>
  );
}
