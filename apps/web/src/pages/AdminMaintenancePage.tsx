import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  MAINTENANCE_CATEGORIES,
  MAINTENANCE_EDITOR_ROLES,
  MAINTENANCE_LOG_STATUSES,
  MAINTENANCE_SCHEDULES,
  type MaintenanceLogView,
  type MaintenanceTaskView,
  type TicketView,
} from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AdminBackButton } from '../components/AdminBackButton';
import { AdminSectionNav } from '../components/AdminSectionNav';
import { PhotoModal, type PhotoPreview } from '../components/PhotoModal';
import { EmptyState, ErrorBox, formatDate, Loading, PageHeader, StatusBadge } from '../components/ui';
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
  const { user } = useAuth();
  const canEdit = Boolean(user && MAINTENANCE_EDITOR_ROLES.includes(user.role));
  const tasks = useApi<MaintenanceTaskView[]>('/admin/maintenance/tasks');
  const [logStatus, setLogStatus] = useState('ALL');
  const logs = useApi<MaintenanceLogView[]>(
    logStatus === 'ALL' ? '/admin/maintenance/logs' : `/admin/maintenance/logs?status=${logStatus}`,
  );
  // Заявки «Обход охраны» приходят в общий журнал /admin/tickets — правление видит их наравне с другими.
  const tickets = useApi<TicketView[]>('/admin/tickets?category=MAINTENANCE');
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<(typeof MAINTENANCE_CATEGORIES)[number]>('GATES');
  const [schedule, setSchedule] = useState<(typeof MAINTENANCE_SCHEDULES)[number]>('DAILY');
  const [description, setDescription] = useState('');
  const [items, setItems] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PhotoPreview | null>(null);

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
        subtitle="Чек-листы, журнал обходов охраны и заявки по ним"
        action={
          <div className="flex gap-2">
            {canEdit && (
              <button type="button" className="btn !py-2 text-xs" onClick={() => setOpen(!open)}>
                {open ? 'Закрыть' : '+ Чек-лист'}
              </button>
            )}
            <AdminBackButton />
          </div>
        }
      />
      <AdminSectionNav />

      {canEdit && open && (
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

      <section className="mb-5">
        <h2 className="mb-2 text-lg font-bold">Чек-листы</h2>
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
              {canEdit && (
                <button
                  type="button"
                  className="btn-secondary mt-3 w-full !py-2 text-xs"
                  onClick={() => void toggle(task)}
                >
                  {task.isActive ? 'Выключить чек-лист' : 'Включить чек-лист'}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="mb-5">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Журнал обходов</h2>
          <select
            aria-label="Статус обхода"
            className="input !w-auto !py-2 text-xs"
            value={logStatus}
            onChange={(event) => setLogStatus(event.target.value)}
          >
            <option value="ALL">Все обходы</option>
            {MAINTENANCE_LOG_STATUSES.map((status) => (
              <option key={status} value={status}>{status === 'OK' ? 'Без замечаний' : 'С проблемой'}</option>
            ))}
          </select>
        </div>
        {logs.loading && <Loading />}
        {logs.error && <ErrorBox message={logs.error} onRetry={logs.reload} />}
        {logs.data?.length === 0 && <EmptyState>Обходов пока нет.</EmptyState>}
        <div className="space-y-3">
          {logs.data?.slice(0, 50).map((log) => (
            <div key={log.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-bold text-slate-900">{log.taskTitle}</p>
                <StatusBadge status={log.status} />
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {formatDate(log.completedAt)} · {log.performerName}
              </p>
              {log.comment && <p className="mt-2 text-sm text-slate-700">{log.comment}</p>}
              {log.checkResults.some((result) => result.status === 'ISSUE_FOUND') && (
                <ul className="mt-2 list-inside list-disc text-xs text-amber-700">
                  {log.checkResults
                    .filter((result) => result.status === 'ISSUE_FOUND')
                    .map((result) => <li key={result.itemId}>{result.label}{result.comment ? `: ${result.comment}` : ''}</li>)}
                </ul>
              )}
              {log.createdTicketId && (
                <p className="mt-2 text-xs text-slate-500">
                  <Link className="text-brand-700 underline" to="/admin/tickets">Заявка «Обход охраны» создана</Link>
                </p>
              )}
              {log.photoUrls.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {log.photoUrls.map((url, index) => (
                    <button key={index} type="button" onClick={() => setPreview({ url, caption: 'Фото обхода' })}>
                      <img src={url} alt="Фото обхода" className="h-16 w-16 rounded-lg object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Заявки по обходам</h2>
          <Link className="text-xs text-brand-700 underline" to="/admin/tickets">Все заявки</Link>
        </div>
        {tickets.loading && <Loading />}
        {tickets.error && <ErrorBox message={tickets.error} onRetry={tickets.reload} />}
        {tickets.data?.length === 0 && <EmptyState>Заявок по обходам пока нет.</EmptyState>}
        <div className="space-y-3">
          {tickets.data?.map((ticket) => (
            <div key={ticket.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-bold text-slate-900">Обход охраны</p>
                <StatusBadge status={ticket.status} />
              </div>
              <p className="mt-1 text-xs text-slate-500">{ticket.user.fullName} · {formatDate(ticket.createdAt)}</p>
              <p className="mt-2 text-sm text-slate-700">{ticket.description}</p>
            </div>
          ))}
        </div>
      </section>

      <PhotoModal preview={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
