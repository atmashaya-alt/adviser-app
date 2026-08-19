import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type Enquiry = {
  id: string;
  full_name: string;
  phone: string;
  message?: string;
  status: string;
  created_at: string;
};

function fmt(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const diffH = Math.floor((now.getTime() - d.getTime()) / 3600000);
  if (diffH < 1) return 'Just now';
  if (diffH < 24) return `${diffH}h ago`;
  return d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
}

export default function Inbox() {
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [loading, setLoading]     = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    async function load() {
      const { data } = await supabase
        .from('shield_enquiries')
        .select('id,full_name,phone,message,status,created_at')
        .order('created_at', { ascending: false })
        .limit(30);
      setEnquiries((data as Enquiry[]) || []);
      setLoading(false);
    }
    load();
  }, []);

  const unread = enquiries.filter(e => e.status === 'RECEIVED');
  const other  = enquiries.filter(e => e.status !== 'RECEIVED');

  async function markNotified(id: string) {
    await supabase.from('shield_enquiries').update({ status: 'NOTIFIED', notified_at: new Date().toISOString() }).eq('id', id);
    setEnquiries(prev => prev.map(e => e.id === id ? { ...e, status: 'NOTIFIED' } : e));
  }

  return (
    <div className="px-4 pt-6 pb-4 max-w-lg mx-auto">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-white text-xl font-bold">Inbox</h1>
          <p className="text-[#4A6B5E] text-xs mt-0.5">
            {unread.length > 0 ? `${unread.length} new` : 'All caught up'}
          </p>
        </div>
        <button onClick={() => navigate('/dashboard')} className="text-[#4A6B5E] text-sm hover:text-white transition-colors">
          ← Back
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-20 card animate-pulse" />)}
        </div>
      ) : enquiries.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-4xl mb-3">🔔</div>
          <div className="text-white font-semibold text-sm mb-2">No notifications yet</div>
          <div className="text-[#4A6B5E] text-xs leading-relaxed">
            Shield enquiries and client alerts will appear here.
          </div>
        </div>
      ) : (
        <>
          {unread.length > 0 && (
            <div className="mb-5">
              <div className="label mb-3">New</div>
              <div className="space-y-3">
                {unread.map(e => (
                  <div key={e.id} className="card p-4 border border-[#C9A96E]/30">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full bg-[#C9A96E] flex-shrink-0 mt-1" />
                        <div className="text-white font-semibold text-sm">{e.full_name}</div>
                      </div>
                      <span className="text-[10px] text-[#4A6B5E] flex-shrink-0">{fmt(e.created_at)}</span>
                    </div>
                    <div className="text-[#C9A96E] text-[10px] font-bold uppercase tracking-wider ml-4 mb-1">
                      Shield Enquiry
                    </div>
                    <div className="text-[#4A6B5E] text-xs ml-4 mb-1">{e.phone}</div>
                    {e.message && (
                      <div className="text-[#4A6B5E] text-xs ml-4 line-clamp-2">{e.message}</div>
                    )}
                    <button
                      onClick={() => markNotified(e.id)}
                      className="mt-3 ml-4 text-[10px] font-semibold text-[#C9A96E] border border-[#C9A96E]/30 px-3 py-1 rounded-lg hover:bg-[#C9A96E]/10 transition-colors"
                    >
                      Mark as seen
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {other.length > 0 && (
            <div>
              <div className="label mb-3">Earlier</div>
              <div className="space-y-2">
                {other.map(e => (
                  <div key={e.id} className="card p-3 opacity-60">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-white text-sm font-semibold">{e.full_name}</div>
                        <div className="text-[#4A6B5E] text-xs">Shield Enquiry · {e.phone}</div>
                      </div>
                      <span className="text-[10px] text-[#4A6B5E]">{fmt(e.created_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
