import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';

type Task = {
  id: string;
  title: string;
  description?: string;
  client_sa_id?: string;
  due_date?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'in_progress' | 'done' | 'cancelled';
  checklist_items: { text: string; done: boolean }[];
  created_at: string;
};

const PRIORITY_COLOR: Record<string, string> = {
  low: '#94A3B8', medium: '#FBBF24', high: '#F97316', urgent: '#EF4444',
};

const STATUS_META = [
  { key: 'todo',        label: 'To Do',       color: '#94A3B8' },
  { key: 'in_progress', label: 'In Progress',  color: '#FBBF24' },
  { key: 'done',        label: 'Done',         color: '#34D399' },
  { key: 'cancelled',   label: 'Cancelled',    color: '#6B7280' },
];

const EMPTY: Partial<Task> = {
  title: '', description: '', due_date: '', priority: 'medium', status: 'todo',
  checklist_items: [],
};

export default function Tasks() {
  const [tasks,      setTasks]      = useState<Task[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [statusFilter, setStatus]  = useState('all');
  const [typeFilter,  setTypeFilter] = useState<'all' | 'shield'>('all');
  const [showModal,  setShowModal]  = useState(false);
  const [editing,    setEditing]    = useState<Partial<Task>>(EMPTY);
  const [saving,     setSaving]     = useState(false);
  const [expanded,   setExpanded]   = useState<string | null>(null);
  const [newItem,    setNewItem]    = useState('');
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const clientFilter = searchParams.get('client') || '';

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setLoading(false); return; }
    const { data } = await supabase
      .from('tasks')
      .select('*')
      .or(`assignee_id.eq.${user.id},created_by.eq.${user.id}`)
      .order('created_at', { ascending: false });
    setTasks((data as Task[]) || []);
    setLoading(false);
  }

  async function save() {
    if (!editing.title?.trim()) return;
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    const payload = {
      title:           editing.title,
      description:     editing.description || null,
      client_sa_id:    editing.client_sa_id || null,
      due_date:        editing.due_date || null,
      priority:        editing.priority || 'medium',
      status:          editing.status   || 'todo',
      checklist_items: editing.checklist_items || [],
      assignee_id:     user.id,
      created_by:      user.id,
    };
    if (editing.id) {
      await supabase.from('tasks').update(payload).eq('id', editing.id);
    } else {
      await supabase.from('tasks').insert(payload);
    }
    setSaving(false);
    setShowModal(false);
    setEditing(EMPTY);
    setNewItem('');
    load();
  }

  async function updateStatus(id: string, status: Task['status']) {
    await supabase.from('tasks').update({ status }).eq('id', id);
    setTasks(ts => ts.map(t => t.id === id ? { ...t, status } : t));
  }

  async function toggleCheck(task: Task, idx: number) {
    const updated = task.checklist_items.map((it, i) =>
      i === idx ? { ...it, done: !it.done } : it
    );
    await supabase.from('tasks').update({ checklist_items: updated }).eq('id', task.id);
    setTasks(ts => ts.map(t => t.id === task.id ? { ...t, checklist_items: updated } : t));
  }

  function addCheckItem() {
    if (!newItem.trim()) return;
    setEditing(e => ({
      ...e,
      checklist_items: [...(e.checklist_items || []), { text: newItem.trim(), done: false }],
    }));
    setNewItem('');
  }

  const shieldCount = tasks.filter(t => (t as Task & { task_type?: string }).task_type === 'shield_request' && t.status !== 'done' && t.status !== 'cancelled').length;

  const filtered = tasks.filter(t => {
    if (clientFilter && t.client_sa_id !== clientFilter) return false;
    if (typeFilter === 'shield' && (t as Task & { task_type?: string }).task_type !== 'shield_request') return false;
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;
    return true;
  });

  return (
    <div className="px-4 pt-4 pb-6 max-w-lg mx-auto">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-white font-bold text-lg">Tasks</h2>
          <p className="text-[#4A6B5E] text-xs">Your task list</p>
        </div>
        <button onClick={() => { setEditing({ ...EMPTY, client_sa_id: clientFilter || '' }); setShowModal(true); }}
          className="text-xs px-3 py-1.5 bg-[#059669] rounded-lg text-white font-semibold hover:bg-[#047857] transition-colors">
          + New Task
        </button>
      </div>

      {/* Type filter */}
      <div className="flex gap-2 mb-3 overflow-x-auto pb-1">
        <button onClick={() => setTypeFilter('all')}
          className="px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap flex-shrink-0"
          style={typeFilter === 'all'
            ? { color: '#34D399', background: 'rgba(52,211,153,0.15)', border: '1px solid rgba(52,211,153,0.3)' }
            : { color: '#4A6B5E', background: 'rgba(255,255,255,0.03)', border: '1px solid #2D4A3E' }}>
          All
        </button>
        <button onClick={() => setTypeFilter('shield')}
          className="px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap flex-shrink-0 flex items-center gap-1"
          style={typeFilter === 'shield'
            ? { color: '#34D399', background: 'rgba(52,211,153,0.15)', border: '1px solid rgba(52,211,153,0.3)' }
            : { color: '#4A6B5E', background: 'rgba(255,255,255,0.03)', border: '1px solid #2D4A3E' }}>
          🛡️ Shield
          {shieldCount > 0 && (
            <span className="ml-1 text-[9px] font-bold w-4 h-4 rounded-full flex items-center justify-center"
              style={{ background: '#EF4444', color: '#fff' }}>
              {shieldCount}
            </span>
          )}
        </button>
      </div>

      {/* Status filter */}
      <div className="flex gap-1.5 mb-4 overflow-x-auto pb-1">
        {[{ key: 'all', label: 'All', color: '#34D399' }, ...STATUS_META].map(s => (
          <button key={s.key} onClick={() => setStatus(s.key)}
            className="px-3 py-1 rounded-full text-xs font-medium transition-colors whitespace-nowrap flex-shrink-0"
            style={statusFilter === s.key
              ? { color: s.color, background: s.color + '22', border: `1px solid ${s.color}40` }
              : { color: '#4A6B5E', background: 'rgba(255,255,255,0.03)', border: '1px solid #2D4A3E' }}>
            {s.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="h-14 card animate-pulse" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center">
          <div className="text-3xl mb-2">✅</div>
          <div className="text-[#4A6B5E] text-sm">No tasks found</div>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map(t => {
            const sc   = STATUS_META.find(s => s.key === t.status);
            const done = t.checklist_items.filter(c => c.done).length;
            const isExp = expanded === t.id;
            const overdue = t.due_date && new Date(t.due_date) < new Date() && t.status !== 'done';
            return (
              <div key={t.id} className="card overflow-hidden">
                <div className="flex items-center gap-2 p-3 cursor-pointer"
                  onClick={() => setExpanded(isExp ? null : t.id)}>
                  <div className="w-1.5 h-1.5 rounded-full flex-shrink-0 mt-0.5" style={{ background: PRIORITY_COLOR[t.priority] }} />
                  <div className="flex-1 min-w-0">
                    <div className={`text-sm font-medium ${t.status === 'done' ? 'line-through text-white/40' : 'text-white'}`}>{t.title}</div>
                    <div className="flex gap-2 mt-0.5">
                      {t.due_date && (
                        <span className={`text-[10px] ${overdue ? 'text-red-400' : 'text-[#4A6B5E]'}`}>
                          {new Date(t.due_date).toLocaleDateString('en-ZA')}
                        </span>
                      )}
                      {t.checklist_items.length > 0 && (
                        <span className="text-[10px] text-[#4A6B5E]">{done}/{t.checklist_items.length}</span>
                      )}
                      {t.client_sa_id && (
                        <button onClick={e => { e.stopPropagation(); navigate(`/clients/${t.client_sa_id}`); }}
                          className="text-[10px] text-[#60A5FA] hover:underline">
                          {t.client_sa_id}
                        </button>
                      )}
                    </div>
                  </div>
                  <select value={t.status}
                    onClick={e => e.stopPropagation()}
                    onChange={e => { e.stopPropagation(); updateStatus(t.id, e.target.value as Task['status']); }}
                    className="text-[10px] px-1.5 py-0.5 rounded-lg flex-shrink-0 focus:outline-none"
                    style={{ color: sc?.color, background: (sc?.color || '#94A3B8') + '18', border: `1px solid ${sc?.color}40` }}>
                    {STATUS_META.map(s => <option key={s.key} value={s.key} style={{ background: '#1A2E26', color: 'white' }}>{s.label}</option>)}
                  </select>
                  <button onClick={e => { e.stopPropagation(); setEditing({ ...t }); setShowModal(true); }}
                    className="text-[#4A6B5E] hover:text-white text-xs transition-colors flex-shrink-0">✏</button>
                </div>
                {isExp && t.checklist_items.length > 0 && (
                  <div className="px-3 pb-3 border-t border-[#2D4A3E] pt-2 space-y-1.5">
                    {t.checklist_items.map((item, idx) => (
                      <label key={idx} className="flex items-center gap-2 cursor-pointer">
                        <div onClick={() => toggleCheck(t, idx)}
                          className={`w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center ${item.done ? 'bg-[#059669] border-[#059669]' : 'border-[#2D4A3E]'}`}>
                          {item.done && <span className="text-white text-[8px] font-bold">✓</span>}
                        </div>
                        <span className={`text-xs ${item.done ? 'line-through text-[#4A6B5E]' : 'text-white/70'}`}>{item.text}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center" style={{ background: 'rgba(0,0,0,0.6)' }}>
          <div className="w-full max-w-lg bg-[#111E18] border-t border-[#2D4A3E] rounded-t-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-4 border-b border-[#2D4A3E] flex items-center justify-between">
              <span className="text-white font-semibold text-sm">{editing.id ? 'Edit Task' : 'New Task'}</span>
              <button onClick={() => { setShowModal(false); setEditing(EMPTY); setNewItem(''); }}
                className="text-[#4A6B5E] hover:text-white text-xl">×</button>
            </div>
            <div className="p-4 space-y-3">
              <input value={editing.title || ''} onChange={e => setEditing({ ...editing, title: e.target.value })}
                className="w-full bg-[#1A2E26] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none focus:border-[#059669]"
                placeholder="Task title…" autoFocus />
              <textarea value={editing.description || ''} onChange={e => setEditing({ ...editing, description: e.target.value })}
                rows={2}
                className="w-full bg-[#1A2E26] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none focus:border-[#059669] resize-none"
                placeholder="Description (optional)…" />
              <div className="grid grid-cols-3 gap-2">
                <select value={editing.priority || 'medium'} onChange={e => setEditing({ ...editing, priority: e.target.value as Task['priority'] })}
                  className="bg-[#1A2E26] border border-[#2D4A3E] text-white text-xs px-2 py-2 rounded-xl focus:outline-none">
                  <option value="low">Low</option><option value="medium">Medium</option>
                  <option value="high">High</option><option value="urgent">Urgent</option>
                </select>
                <select value={editing.status || 'todo'} onChange={e => setEditing({ ...editing, status: e.target.value as Task['status'] })}
                  className="bg-[#1A2E26] border border-[#2D4A3E] text-white text-xs px-2 py-2 rounded-xl focus:outline-none">
                  <option value="todo">To Do</option><option value="in_progress">In Progress</option>
                  <option value="done">Done</option>
                </select>
                <input type="date" value={editing.due_date || ''} onChange={e => setEditing({ ...editing, due_date: e.target.value })}
                  className="bg-[#1A2E26] border border-[#2D4A3E] text-white text-xs px-2 py-2 rounded-xl focus:outline-none" />
              </div>
              <div>
                <div className="label mb-2">Checklist</div>
                <div className="space-y-1.5 mb-2">
                  {(editing.checklist_items || []).map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-xs text-white/60 flex-1 bg-[#1A2E26] px-3 py-1.5 rounded-lg border border-[#2D4A3E]">{item.text}</span>
                      <button onClick={() => setEditing(e => ({ ...e, checklist_items: (e.checklist_items || []).filter((_, i) => i !== idx) }))}
                        className="text-[#4A6B5E] hover:text-red-400 text-xs">×</button>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input value={newItem} onChange={e => setNewItem(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && addCheckItem()}
                    className="flex-1 bg-[#1A2E26] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none focus:border-[#059669]"
                    placeholder="Add item…" />
                  <button onClick={addCheckItem}
                    className="px-3 py-2 bg-[#059669] text-white rounded-xl text-sm font-semibold hover:bg-[#047857]">+</button>
                </div>
              </div>
            </div>
            <div className="p-4 border-t border-[#2D4A3E] flex gap-2">
              <button onClick={() => { setShowModal(false); setEditing(EMPTY); setNewItem(''); }}
                className="flex-1 py-2.5 text-sm border border-[#2D4A3E] rounded-xl text-[#4A6B5E] hover:text-white transition-colors">
                Cancel
              </button>
              <button onClick={save} disabled={saving || !editing.title?.trim()}
                className="flex-1 py-2.5 text-sm font-semibold bg-[#059669] text-white rounded-xl hover:bg-[#047857] transition-colors disabled:opacity-40">
                {saving ? 'Saving…' : editing.id ? 'Update' : 'Create Task'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
