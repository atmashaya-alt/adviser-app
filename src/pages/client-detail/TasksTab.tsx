import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

type Task = {
  id: string;
  title: string;
  description?: string;
  due_date?: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'todo' | 'in_progress' | 'done' | 'cancelled';
  checklist_items: { text: string; done: boolean }[];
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

const EMPTY = { title: '', due_date: '', priority: 'medium', status: 'todo', checklist_raw: '' };

export default function TasksTab({ saId }: { saId: string }) {
  const [tasks,    setTasks]    = useState<Task[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form,     setForm]     = useState(EMPTY);
  const [saving,   setSaving]   = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => { load(); }, [saId]);

  async function load() {
    setLoading(true);
    const { data } = await supabase.from('tasks').select('*').eq('client_sa_id', saId).order('created_at', { ascending: false });
    setTasks((data as Task[]) || []);
    setLoading(false);
  }

  async function addTask() {
    if (!form.title.trim()) return;
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setSaving(false); return; }
    const checklist_items = form.checklist_raw.split('\n').map(s => s.trim()).filter(Boolean).map(text => ({ text, done: false }));
    await supabase.from('tasks').insert({
      title: form.title, client_sa_id: saId,
      due_date: form.due_date || null, priority: form.priority, status: form.status,
      checklist_items, assignee_id: user.id, created_by: user.id,
    });
    setSaving(false);
    setShowForm(false);
    setForm(EMPTY);
    load();
  }

  async function updateStatus(id: string, status: Task['status']) {
    await supabase.from('tasks').update({ status }).eq('id', id);
    setTasks(ts => ts.map(t => t.id === id ? { ...t, status } : t));
  }

  async function toggleCheck(task: Task, idx: number) {
    const updated = task.checklist_items.map((it, i) => i === idx ? { ...it, done: !it.done } : it);
    await supabase.from('tasks').update({ checklist_items: updated }).eq('id', task.id);
    setTasks(ts => ts.map(t => t.id === task.id ? { ...t, checklist_items: updated } : t));
  }

  if (loading) return <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-10 card animate-pulse" />)}</div>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="label">Tasks</span>
        <button onClick={() => setShowForm(s => !s)}
          className="text-xs px-3 py-1 bg-[#059669] text-white rounded-lg font-semibold hover:bg-[#047857]">
          + Add
        </button>
      </div>

      {showForm && (
        <div className="card p-3 space-y-2">
          <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })}
            className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-sm px-3 py-2 rounded-xl focus:outline-none"
            placeholder="Task title…" autoFocus />
          <div className="grid grid-cols-3 gap-2">
            <select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })}
              className="bg-[#111E18] border border-[#2D4A3E] text-white text-xs px-2 py-1.5 rounded-lg focus:outline-none">
              <option value="low">Low</option><option value="medium">Medium</option>
              <option value="high">High</option><option value="urgent">Urgent</option>
            </select>
            <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}
              className="bg-[#111E18] border border-[#2D4A3E] text-white text-xs px-2 py-1.5 rounded-lg focus:outline-none">
              <option value="todo">To Do</option><option value="in_progress">In Progress</option>
            </select>
            <input type="date" value={form.due_date} onChange={e => setForm({ ...form, due_date: e.target.value })}
              className="bg-[#111E18] border border-[#2D4A3E] text-white text-xs px-2 py-1.5 rounded-lg focus:outline-none" />
          </div>
          <textarea value={form.checklist_raw} onChange={e => setForm({ ...form, checklist_raw: e.target.value })}
            rows={2} placeholder="Checklist items (one per line)…"
            className="w-full bg-[#111E18] border border-[#2D4A3E] text-white text-xs px-3 py-2 rounded-xl focus:outline-none resize-none" />
          <div className="flex gap-2 justify-end">
            <button onClick={() => setShowForm(false)} className="text-xs text-[#4A6B5E] border border-[#2D4A3E] rounded-lg px-3 py-1.5">Cancel</button>
            <button onClick={addTask} disabled={saving || !form.title.trim()}
              className="text-xs bg-[#059669] text-white rounded-lg px-3 py-1.5 font-semibold disabled:opacity-40">
              {saving ? '…' : 'Add'}
            </button>
          </div>
        </div>
      )}

      {tasks.length === 0 && !showForm && (
        <div className="card p-6 text-center text-[#4A6B5E] text-sm">No tasks yet</div>
      )}

      {tasks.map(t => {
        const sc  = STATUS_META.find(s => s.key === t.status);
        const isExp = expanded === t.id;
        const done = t.checklist_items.filter(c => c.done).length;
        return (
          <div key={t.id} className="card overflow-hidden">
            <div className="flex items-center gap-2 p-3 cursor-pointer" onClick={() => setExpanded(isExp ? null : t.id)}>
              <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: PRIORITY_COLOR[t.priority] }} />
              <span className={`text-sm flex-1 ${t.status === 'done' ? 'line-through text-white/40' : 'text-white'}`}>{t.title}</span>
              {t.due_date && (
                <span className={`text-[10px] flex-shrink-0 ${new Date(t.due_date) < new Date() && t.status !== 'done' ? 'text-red-400' : 'text-[#4A6B5E]'}`}>
                  {new Date(t.due_date).toLocaleDateString('en-ZA')}
                </span>
              )}
              {t.checklist_items.length > 0 && <span className="text-[10px] text-[#4A6B5E] flex-shrink-0">{done}/{t.checklist_items.length}</span>}
              <select value={t.status}
                onClick={e => e.stopPropagation()}
                onChange={e => { e.stopPropagation(); updateStatus(t.id, e.target.value as Task['status']); }}
                className="text-[10px] px-1.5 py-0.5 rounded flex-shrink-0 focus:outline-none"
                style={{ color: sc?.color, background: (sc?.color || '#94A3B8') + '18', border: `1px solid ${sc?.color}40` }}>
                {STATUS_META.map(s => <option key={s.key} value={s.key} style={{ background: '#1A2E26', color: 'white' }}>{s.label}</option>)}
              </select>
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
  );
}
