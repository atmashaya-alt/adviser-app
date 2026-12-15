import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type WorkflowStep = { title: string; description?: string };
type Template = { id: string; name: string; description?: string; steps: WorkflowStep[]; is_active: boolean };
type Instance  = {
  id: string; template_id: string; client_sa_id: string;
  started_at: string; status: 'active' | 'completed' | 'cancelled';
  template?: Template;
  tasks?: { id: string; status: string; title: string }[];
};
type Client = { sa_id_number: string; full_name: string };

export default function Workflows() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [instances, setInstances] = useState<Instance[]>([]);
  const [clients,   setClients]   = useState<Client[]>([]);
  const [loading,   setLoading]   = useState(true);
  const [showStart, setShowStart] = useState<Template | null>(null);
  const [selClient, setSelClient] = useState('');
  const [starting,  setStarting]  = useState(false);
  const navigate = useNavigate();

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    const [tRes, iRes, cRes] = await Promise.all([
      supabase.from('workflow_templates').select('*').eq('is_active', true).order('name'),
      supabase.from('workflow_instances').select('*,tasks(id,status,title)')
        .eq('started_by', user.id).order('created_at', { ascending: false }).limit(30),
      supabase.from('clients').select('sa_id_number,full_name').order('full_name').limit(500),
    ]);
    const tmplMap: Record<string, Template> = {};
    (tRes.data || []).forEach((t: Template) => { tmplMap[t.id] = t; });
    const enriched = (iRes.data || []).map((i: Instance) => ({ ...i, template: tmplMap[i.template_id] }));
    setTemplates((tRes.data as Template[]) || []);
    setInstances(enriched);
    setClients((cRes.data as Client[]) || []);
    setLoading(false);
  }

  async function startWorkflow() {
    if (!showStart || !selClient) return;
    setStarting(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setStarting(false); return; }
    await supabase.from('workflow_instances').insert({
      template_id: showStart.id, client_sa_id: selClient, started_by: user.id,
    });
    const tasks = showStart.steps.map((step, idx) => ({
      title: step.title, description: step.description || null,
      client_sa_id: selClient, assignee_id: user.id, created_by: user.id,
      status: idx === 0 ? 'in_progress' : 'todo',
      priority: 'medium', task_type: `workflow:${showStart.id}`,
    }));
    await supabase.from('tasks').insert(tasks);
    setStarting(false);
    setShowStart(null);
    setSelClient('');
    load();
  }

  if (loading) return (
    <div className="px-4 pt-4 max-w-lg mx-auto space-y-3">
      {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-24 card animate-pulse" />)}
    </div>
  );

  const active    = instances.filter(i => i.status === 'active');
  const completed = instances.filter(i => i.status !== 'active');

  return (
    <div className="px-4 pt-4 pb-6 max-w-lg mx-auto space-y-6">
      <div>
        <h2 className="text-white font-bold text-lg">Workflows</h2>
        <p className="text-[#4A6B5E] text-xs">Start structured task sequences from templates</p>
      </div>

      {/* Template Library */}
      <div>
        <div className="label mb-3">Templates</div>
        <div className="space-y-3">
          {templates.map(t => (
            <div key={t.id} className="card p-4">
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <div className="text-white font-semibold text-sm">{t.name}</div>
                  {t.description && <div className="text-[#4A6B5E] text-xs mt-0.5 leading-snug">{t.description}</div>}
                </div>
                <button onClick={() => setShowStart(t)}
                  className="flex-shrink-0 text-xs px-3 py-1.5 bg-[#059669] text-white rounded-lg font-semibold hover:bg-[#047857] transition-colors">
                  ▶ Start
                </button>
              </div>
              <div className="space-y-1">
                {t.steps.slice(0, 4).map((s, idx) => (
                  <div key={idx} className="flex items-center gap-2 text-xs text-[#4A6B5E]">
                    <span className="w-4 h-4 rounded-full border border-[#2D4A3E] flex items-center justify-center text-[8px] font-bold flex-shrink-0">{idx + 1}</span>
                    {s.title}
                  </div>
                ))}
                {t.steps.length > 4 && <div className="text-[10px] text-[#4A6B5E] pl-6">+{t.steps.length - 4} more steps</div>}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Active */}
      {active.length > 0 && (
        <div>
          <div className="label mb-3">Active ({active.length})</div>
          <div className="space-y-3">
            {active.map(inst => {
              const tasks = inst.tasks || [];
              const done  = tasks.filter(t => t.status === 'done').length;
              const pct   = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
              const client = clients.find(c => c.sa_id_number === inst.client_sa_id);
              return (
                <div key={inst.id} className="card p-4">
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                      <div className="text-white font-semibold text-sm">{inst.template?.name || 'Workflow'}</div>
                      <button onClick={() => navigate(`/clients/${inst.client_sa_id}`)}
                        className="text-[#60A5FA] text-xs hover:underline">
                        {client?.full_name || inst.client_sa_id}
                      </button>
                    </div>
                    <button onClick={() => navigate(`/tasks?client=${inst.client_sa_id}`)}
                      className="text-xs px-2 py-1 border border-[#2D4A3E] rounded-lg text-[#4A6B5E] hover:text-white transition-colors flex-shrink-0">
                      Tasks
                    </button>
                  </div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] text-[#4A6B5E]">{done}/{tasks.length} complete</span>
                    <span className="text-[10px] font-bold" style={{ color: pct === 100 ? '#34D399' : '#FBBF24' }}>{pct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden bg-[#2D4A3E]">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: pct === 100 ? '#059669' : '#D97706' }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* History */}
      {completed.length > 0 && (
        <div>
          <div className="label mb-3">History</div>
          <div className="card overflow-hidden">
            {completed.slice(0, 8).map((inst, idx) => {
              const client = clients.find(c => c.sa_id_number === inst.client_sa_id);
              return (
                <div key={inst.id} className={`flex items-center justify-between px-4 py-3 ${idx < completed.length - 1 ? 'border-b border-[#2D4A3E]' : ''}`}>
                  <div>
                    <div className="text-white/70 text-sm">{inst.template?.name || 'Workflow'}</div>
                    <div className="text-[#4A6B5E] text-xs">{client?.full_name || inst.client_sa_id}</div>
                  </div>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${inst.status === 'completed' ? 'text-[#34D399] bg-[#059669]/15' : 'text-[#4A6B5E] bg-white/5'}`}>
                    {inst.status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Start modal */}
      {showStart && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.6)' }}>
          <div className="w-full max-w-lg bg-[#111E18] border-t border-[#2D4A3E] rounded-t-2xl">
            <div className="p-4 border-b border-[#2D4A3E] flex items-center justify-between">
              <span className="text-white font-semibold text-sm">Start: {showStart.name}</span>
              <button onClick={() => { setShowStart(null); setSelClient(''); }} className="text-[#4A6B5E] hover:text-white text-xl">×</button>
            </div>
            <div className="p-4 space-y-3">
              <select value={selClient} onChange={e => setSelClient(e.target.value)}
                className="w-full bg-[#1A2E26] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none focus:border-[#059669]">
                <option value="">Select client…</option>
                {clients.map(c => <option key={c.sa_id_number} value={c.sa_id_number}>{c.full_name} · {c.sa_id_number}</option>)}
              </select>
              <div className="text-[10px] text-[#4A6B5E] uppercase tracking-wider">Creates {showStart.steps.length} tasks</div>
            </div>
            <div className="p-4 border-t border-[#2D4A3E] flex gap-2">
              <button onClick={() => { setShowStart(null); setSelClient(''); }}
                className="flex-1 py-2.5 text-sm border border-[#2D4A3E] rounded-xl text-[#4A6B5E] hover:text-white">Cancel</button>
              <button onClick={startWorkflow} disabled={!selClient || starting}
                className="flex-1 py-2.5 text-sm font-semibold bg-[#059669] text-white rounded-xl hover:bg-[#047857] disabled:opacity-40">
                {starting ? 'Starting…' : 'Start Workflow'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
