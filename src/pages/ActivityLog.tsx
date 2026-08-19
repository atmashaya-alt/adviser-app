import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

const ACTION_TYPES = [
  'MEETING', 'CALL', 'DOCUMENT_SENT', 'QUOTE_PRESENTED',
  'POLICY_SUBMITTED', 'FIELD_CAPTURE', 'FOLLOW_UP', 'NOTE',
  'CONSENT_OBTAINED', 'STATUS_UPDATE',
];

const CHANNELS = ['PHONE', 'WHATSAPP', 'IN_PERSON', 'PORTAL', 'EMAIL'];

type Activity = {
  id: string; action_type: string; action_detail?: string;
  channel?: string; outcome?: string; follow_up_date?: string;
  created_at: string; adviser_name?: string;
};

export default function ActivityLog() {
  const { saId } = useParams<{ saId: string }>();
  const navigate = useNavigate();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [adviser, setAdviser]       = useState('');
  const [actionType, setActionType] = useState('MEETING');
  const [detail, setDetail]         = useState('');
  const [channel, setChannel]       = useState('IN_PERSON');
  const [outcome, setOutcome]       = useState('');
  const [followUp, setFollowUp]     = useState('');
  const [saving, setSaving]         = useState(false);
  const [error, setError]           = useState('');

  useEffect(() => {
    async function load() {
      if (!saId) return;
      const [actRes, userRes] = await Promise.all([
        supabase.from('activity_log').select('*').eq('sa_id_number', saId).order('created_at', { ascending: false }).limit(20),
        supabase.auth.getUser(),
      ]);
      setActivities((actRes.data as Activity[]) || []);
      const user = userRes.data.user;
      setAdviser(user?.user_metadata?.full_name || user?.email || '');
    }
    load();
  }, [saId]);

  async function logActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!detail.trim()) return;
    setSaving(true); setError('');

    const { data, error: err } = await supabase.from('activity_log').insert({
      sa_id_number: saId,
      adviser_name: adviser,
      action_type: actionType,
      action_detail: detail,
      channel,
      outcome: outcome || null,
      follow_up_date: followUp || null,
    }).select().single();

    if (err) {
      setError(err.message);
    } else {
      setActivities(prev => [data as Activity, ...prev]);
      setDetail(''); setOutcome(''); setFollowUp('');
    }
    setSaving(false);
  }

  function fmt(iso: string) {
    return new Date(iso).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  return (
    <div className="px-4 pt-4 pb-4 max-w-lg mx-auto">
      <div className="flex items-center gap-3 mb-5">
        <button onClick={() => navigate(`/clients/${saId}`)} className="text-[#4A6B5E] hover:text-white text-sm">←</button>
        <div>
          <h1 className="text-white font-bold text-lg">Activity Log</h1>
          <p className="text-[#4A6B5E] text-xs font-mono">{saId}</p>
        </div>
      </div>

      {/* Log form */}
      <form onSubmit={logActivity} className="card p-4 mb-5 space-y-3">
        <div className="label">Log Activity</div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <div className="text-[#4A6B5E] text-[10px] mb-1">Type</div>
            <select value={actionType} onChange={e => setActionType(e.target.value)} className="input py-2">
              {ACTION_TYPES.map(t => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
          <div>
            <div className="text-[#4A6B5E] text-[10px] mb-1">Channel</div>
            <select value={channel} onChange={e => setChannel(e.target.value)} className="input py-2">
              {CHANNELS.map(c => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
        </div>

        <textarea placeholder="What happened? What was discussed?" required
          value={detail} onChange={e => setDetail(e.target.value)}
          rows={3} className="input resize-none" />

        <input placeholder="Outcome (optional)" value={outcome}
          onChange={e => setOutcome(e.target.value)} className="input" />

        <div>
          <div className="text-[#4A6B5E] text-[10px] mb-1">Follow-up date (optional)</div>
          <input type="date" value={followUp}
            onChange={e => setFollowUp(e.target.value)} className="input" />
        </div>

        {error && <p className="text-red-400 text-xs">{error}</p>}
        <button type="submit" disabled={saving} className="btn-primary">
          {saving ? 'Logging…' : 'Log Activity'}
        </button>
      </form>

      {/* History */}
      {activities.length > 0 && (
        <div>
          <div className="label mb-3">Recent Activity</div>
          <div className="space-y-3">
            {activities.map(a => (
              <div key={a.id} className="card-light p-3">
                <div className="flex items-start justify-between gap-2 mb-1">
                  <span className="badge-blue">{a.action_type.replace(/_/g, ' ')}</span>
                  <span className="text-[#4A6B5E] text-[10px]">{fmt(a.created_at)}</span>
                </div>
                <div className="text-white text-sm">{a.action_detail}</div>
                {a.outcome && <div className="text-[#4A6B5E] text-xs mt-1">→ {a.outcome}</div>}
                {a.follow_up_date && (
                  <div className="text-amber-300 text-xs mt-1">Follow up: {new Date(a.follow_up_date).toLocaleDateString('en-ZA')}</div>
                )}
                {a.channel && <div className="text-[#2D4A3E] text-[10px] mt-1">{a.channel}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
