import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_SCHEDULES,
  type MaintenanceTaskView,
} from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { AdminBackButton } from '../components/AdminBackButton';
import { AdminSectionNav } from '../components/AdminSectionNav';
import { EmptyState, ErrorBox, Loading, PageHeader } from '../components/ui';
import { useApi } from '../hooks/useApi';

const categoryLabels: Record<string, string> = {
  GATES: 'Ворота и шлагбаумы',
  DRAINAGE: 'Дренаж и насосы',
  FIRE: 'Пожарная безопасность',
  VENTILATION: 'Вентиляция',
  LIGHTING: 'Освещение',
  TEMPERATURE: 'Температура',
  OTHER: 'Другое',
};
const scheduleLabels: Record<string, string> = {
  DAILY: 'Ежедневно',
  WEEKLY: 'Еженедельно',
  MONTHLY: 'Ежемесячно',
};

export function AdminMaintenancePage() {
  const tasks = useApi<MaintenanceTaskView[]>('/admin/maintenance/tasks');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<(typeof MAINTENANCE_CATEGORIES)[number]>('GATES');
  const [schedule, setSchedule] = useState<(typeof MAINTENANCE_SCHEDULES)[number]>('DAILY');
  const [description, setDescription] = useState('');
  const [items, setItems] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/admin/maintenance/tasks', {
        method: 'POST',
        body: {
          title,
          category,
          schedule,
          description: description || null,
          items: items
            .split('\n')
            .map((item) => item.trim())
            .filter(Boolean)
            .map((label) => ({ label })),
        },
      });
      setTitle('');
      setDescription('');
      setItems('');
      setOpen(false);
      tasks.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (task: MaintenanceTaskView) => {
    setError(null);
    try {
      await api(`/admin/maintenance/tasks/${task.id}`, {
        method: 'PATCH',
        body: { isActive: !task.isActive },
      });
      tasks.reload();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader
        title="Обходы и ППР"
        subtitle="Чек-листы регулярных проверок паркинга"
        action={
          <div className="flex gap-2">
            <button type="button" className="btn !py-2 text-xs" onClick={() => setOpen(!open)}>
              {open ? 'Закрыть' : '+ Чек-лист'}
            </button>
            <AdminBackButton />
          </div>
        }
      />
      <AdminSectionNav />

      {open && (
        <form onSubmit={(event) => void submit(event)} className="card mb-4 space-y-3">
          <div>
            <label className="label" htmlFor="task-title">Название</label>
            <input
              id="task-title"
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Например, проверка ворот"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="task-category">Категория</label>
              <select
                id="task-category"
                className="input"
                value={category}
                onChange={(event) => setCategory(event.target.value as typeof category)}
              >
                {MAINTENANCE_CATEGORIES.map((item) => (
                  <option key={item} value={item}>{categoryLabels[item]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="task-schedule">Периодичность</label>
              <select
                id="task-schedule"
                className="input"
                value={schedule}
                onChange={(event) => setSchedule(event.target.value as typeof schedule)}
              >
                {MAINTENANCE_SCHEDULES.map((item) => (
                  <option key={item} value={item}>{scheduleLabels[item]}</option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="task-description">Что проверять</label>
            <textarea
              id="task-description"
              className="input min-h-16"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="task-items">Пункты чек-листа (по строке на пункт)</label>
            <textarea
              id="task-items"
              className="input min-h-24"
              value={items}
              onChange={(event) => setItems(event.target.value)}
              placeholder={'Шлагбаум открывается\nПульт работает'}
            />
          </div>
          <button type="submit" className="btn w-full !py-3" disabled={busy}>
            {busy ? 'Сохраняем…' : 'Создать чек-лист'}
          </button>
        </form>
      )}

      {error && <ErrorBox message={error} />}
      {tasks.loading && <Loading />}
      {tasks.error && <ErrorBox message={tasks.error} onRetry={tasks.reload} />}
      {tasks.data?.length === 0 && <EmptyState>Чек-листы ещё не созданы.</EmptyState>}

      <div className="space-y-3">
        {tasks.data?.map((task) => (
          <div key={task.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900">{task.title}</p>
                <p className="text-xs text-slate-500">
                  {categoryLabels[task.category] ?? task.category} · {scheduleLabels[task.schedule] ?? task.schedule}
                </p>
              </div>
              <span className={`badge ${task.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                {task.isActive ? 'Активен' : 'Выключен'}
              </span>
            </div>
            {task.description && <p className="mt-2 text-sm text-slate-600">{task.description}</p>}
            <ul className="mt-3 list-inside list-disc text-sm text-slate-700">
              {task.items.map((item) => <li key={item.id}>{item.label}</li>)}
            </ul>
            <button
              type="button"
              className="btn-secondary mt-3 w-full !py-2 text-xs"
              onClick={() => void toggle(task)}
            >
              {task.isActive ? 'Выключить чек-лист' : 'Включить чек-лист'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
