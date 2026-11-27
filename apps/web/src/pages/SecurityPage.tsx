import { useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  VIOLATION_CATEGORIES,
  normalizePlateNumber,
  type MaintenanceLogView,
  type MaintenanceTaskView,
  type TicketView,
  type VehicleView,
  type ViolationView,
} from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { Icon } from '../components/Icon';
import { PhotoModal, type PhotoPreview } from '../components/PhotoModal';
import { EmptyState, ErrorBox, formatDate, Loading, PageHeader, StatusBadge } from '../components/ui';
import { useApi } from '../hooks/useApi';

type Tab = 'CHECK' | 'VIOLATIONS' | 'TICKETS' | 'CARS';
type CheckStatus = 'OK' | 'ISSUE_FOUND';

interface PendingPhoto {
  key: string;
  url: string;
}

const maintenanceLabels: Record<string, string> = {
  GATES: 'Ворота', DRAINAGE: 'Дренаж', FIRE: 'Пожарная безопасность',
  VENTILATION: 'Вентиляция', LIGHTING: 'Освещение', TEMPERATURE: 'Температура', OTHER: 'Другое',
};
const violationLabels: Record<string, string> = {
  PARKING_OUTSIDE: 'Стоянка вне места', CROSSING_LINE: 'Заезд за разметку',
  STORAGE: 'Складирование', FLUID_SPILL: 'Разлив жидкостей', WASH_REPAIR: 'Мойка/ремонт',
  UNREGISTERED_VEHICLE: 'Незарегистрированное авто', UNAUTHORIZED_CHARGING: 'Зарядка от сети',
  OTHER: 'Другое',
};

const tabs: Array<{ id: Tab; label: string; icon: string }> = [
  { id: 'CHECK', label: 'Обход', icon: 'checklist' },
  { id: 'VIOLATIONS', label: 'Нарушения', icon: 'violation' },
  { id: 'TICKETS', label: 'Заявки', icon: 'ticket' },
  { id: 'CARS', label: 'Авто', icon: 'car' },
];

export function SecurityPage() {
  const [tab, setTab] = useState<Tab>('CHECK');
  const tasks = useApi<MaintenanceTaskView[]>('/security/maintenance/tasks');
  const logs = useApi<MaintenanceLogView[]>('/security/maintenance/logs');
  const spots = useApi<Array<{ id: string; number: string }>>('/security/spots');
  const myViolations = useApi<ViolationView[]>('/security/violations');
  const myTickets = useApi<TicketView[]>('/portal/tickets');
  const vehicles = useApi<VehicleView[]>('/portal/vehicles');

  const [taskId, setTaskId] = useState('');
  const [checkResults, setCheckResults] = useState<Record<string, CheckStatus>>({});
  const [checkComment, setCheckComment] = useState('');
  const [createTicket, setCreateTicket] = useState(true);
  const [checkPhotos, setCheckPhotos] = useState<PendingPhoto[]>([]);
  const [violationCategory, setViolationCategory] = useState<(typeof VIOLATION_CATEGORIES)[number]>('STORAGE');
  const [spotId, setSpotId] = useState('');
  const [plate, setPlate] = useState('');
  const [violationDescription, setViolationDescription] = useState('');
  const [violationPhotos, setViolationPhotos] = useState<PendingPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PhotoPreview | null>(null);

  useEffect(() => {
    if (!taskId && tasks.data?.length) setTaskId(tasks.data[0].id);
  }, [tasks.data, taskId]);

  const upload = async (
    files: File[],
    endpoint: string,
    current: PendingPhoto[],
    setCurrent: (photos: PendingPhoto[]) => void,
  ) => {
    if (current.length + files.length > 3) {
      setError('Можно приложить не более 3 фотографий');
      return;
    }
    setError(null);
    try {
      const form = new FormData();
      files.forEach((file) => form.append('photos', file));
      const result = await api<{ keys: string[] }>(endpoint, { method: 'POST', body: form });
      setCurrent([
        ...current,
        ...result.keys.map((key, index) => ({ key, url: URL.createObjectURL(files[index]) })),
      ]);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const submitCheck = async (event: FormEvent) => {
    event.preventDefault();
    if (!taskId) {
      setError('Выберите чек-лист');
      return;
    }
    const task = tasks.data?.find((item) => item.id === taskId);
    const issue = task?.items.some((item) => checkResults[item.id] === 'ISSUE_FOUND');
    setBusy(true);
    setError(null);
    try {
      await api('/security/maintenance/logs', {
        method: 'POST',
        body: {
          taskId,
          status: issue ? 'ISSUE_FOUND' : 'OK',
          comment: checkComment || null,
          checkResults: (task?.items ?? []).map((item) => ({
            itemId: item.id,
            status: checkResults[item.id] ?? 'OK',
            comment: null,
          })),
          photoKeys: checkPhotos.map((photo) => photo.key),
          createTicket: Boolean(issue && createTicket),
        },
      });
      setCheckResults({});
      setCheckComment('');
      setCheckPhotos([]);
      logs.reload();
      myTickets.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submitViolation = async (event: FormEvent) => {
    event.preventDefault();
    if (!spotId && !plate.trim()) {
      setError('Укажите машино-место или госномер');
      return;
    }
    if (violationPhotos.length === 0) {
      setError('Приложите хотя бы одно фото нарушения');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api('/security/violations', {
        method: 'POST',
        body: {
          category: violationCategory,
          spotId: spotId || null,
          plateNumber: spotId ? null : normalizePlateNumber(plate),
          description: violationDescription,
          photoKeys: violationPhotos.map((photo) => photo.key),
        },
      });
      setSpotId('');
      setPlate('');
      setViolationDescription('');
      setViolationPhotos([]);
      myViolations.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Рабочее место охраны"
        subtitle="Обходы, нарушения, заявки на въезд и экстренная связь"
      />
      <div className="no-scrollbar -mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3 text-sm font-medium ${
              tab === item.id
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500'
            }`}
          >
            <Icon name={item.icon} size={16} />
            {item.label}
          </button>
        ))}
      </div>

      {error && <ErrorBox message={error} />}

      {tab === 'CHECK' && (
        <div className="space-y-4">
          <form onSubmit={(event) => void submitCheck(event)} className="card space-y-3">
            <div>
              <label className="label" htmlFor="check-task">Чек-лист обхода</label>
              <select id="check-task" className="input" value={taskId} onChange={(event) => setTaskId(event.target.value)}>
                {tasks.data?.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title} · {maintenanceLabels[task.category] ?? task.category}
                  </option>
                ))}
              </select>
            </div>
            {tasks.loading && <Loading />}
            {tasks.error && <ErrorBox message={tasks.error} onRetry={tasks.reload} />}
            <div className="space-y-2">
              {tasks.data?.find((task) => task.id === taskId)?.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-3">
                  <span className="flex-1 text-sm text-slate-800">{item.label}</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                        checkResults[item.id] === 'OK' ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600'
                      }`}
                      onClick={() => setCheckResults((current) => ({ ...current, [item.id]: 'OK' }))}
                    >
                      Норма
                    </button>
                    <button
                      type="button"
                      className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                        checkResults[item.id] === 'ISSUE_FOUND'
                          ? 'bg-amber-500 text-white'
                          : 'bg-white text-slate-600'
                      }`}
                      onClick={() => setCheckResults((current) => ({ ...current, [item.id]: 'ISSUE_FOUND' }))}
                    >
                      Проблема
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div>
              <label className="label" htmlFor="check-comment">Комментарий</label>
              <textarea
                id="check-comment"
                className="input min-h-16"
                value={checkComment}
                onChange={(event) => setCheckComment(event.target.value)}
                placeholder="Что заметили на обходе"
              />
            </div>
            <div>
              <label className="label" htmlFor="check-photos">Фото обхода (до 3)</label>
              <input
                id="check-photos"
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-700"
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = '';
                  if (files.length) void upload(files, '/security/maintenance/photos', checkPhotos, setCheckPhotos);
                }}
              />
              {checkPhotos.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {checkPhotos.map((photo) => (
                    <img key={photo.key} src={photo.url} alt="Фото обхода" className="h-16 w-16 rounded-lg object-cover" />
                  ))}
                </div>
              )}
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={createTicket}
                onChange={(event) => setCreateTicket(event.target.checked)}
                className="h-5 w-5 accent-brand-600"
              />
              При проблеме создать заявку «Обход охраны»
            </label>
            <button type="submit" className="btn w-full !py-4 text-base" disabled={busy}>
              {busy ? 'Сохраняем…' : 'Отметить обход'}
            </button>
          </form>

          <section>
            <h2 className="mb-2 text-lg font-bold">Журнал обходов</h2>
            {logs.loading && <Loading />}
            {logs.error && <ErrorBox message={logs.error} onRetry={logs.reload} />}
            {logs.data?.length === 0 && <EmptyState>Обходов пока нет.</EmptyState>}
            <div className="space-y-2">
              {logs.data?.slice(0, 10).map((log) => (
                <div key={log.id} className="card">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">{log.taskTitle}</p>
                    <StatusBadge status={log.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatDate(log.completedAt)} · {log.performerName}
                    {log.createdTicketId ? ' · заявка создана' : ''}
                  </p>
                  {log.comment && <p className="mt-1 text-sm text-slate-700">{log.comment}</p>}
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
        </div>
      )}

      {tab === 'VIOLATIONS' && (
        <div className="space-y-4">
          <form onSubmit={(event) => void submitViolation(event)} className="card space-y-3">
            <div>
              <label className="label" htmlFor="violation-category">Категория нарушения</label>
              <select
                id="violation-category"
                className="input"
                value={violationCategory}
                onChange={(event) => setViolationCategory(event.target.value as typeof violationCategory)}
              >
                {VIOLATION_CATEGORIES.map((item) => (
                  <option key={item} value={item}>{violationLabels[item]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="violation-spot">Машино-место (если известно)</label>
              <select id="violation-spot" className="input" value={spotId} onChange={(event) => setSpotId(event.target.value)}>
                <option value="">Не указано — укажите госномер</option>
                {spots.data?.map((spot) => (
                  <option key={spot.id} value={spot.id}>№ {spot.number}</option>
                ))}
              </select>
            </div>
            {!spotId && (
              <div>
                <label className="label" htmlFor="violation-plate">Госномер</label>
                <input
                  id="violation-plate"
                  className="input uppercase"
                  value={plate}
                  onChange={(event) => setPlate(event.target.value)}
                  onBlur={() => setPlate((value) => normalizePlateNumber(value))}
                  placeholder="А123ВС777"
                />
              </div>
            )}
            <div>
              <label className="label" htmlFor="violation-description">Описание</label>
              <textarea
                id="violation-description"
                className="input min-h-20"
                value={violationDescription}
                onChange={(event) => setViolationDescription(event.target.value)}
                placeholder="Что произошло, где и когда"
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="violation-photos">Фото нарушения (до 3)</label>
              <input
                id="violation-photos"
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-700"
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = '';
                  if (files.length) void upload(files, '/security/violations/photos', violationPhotos, setViolationPhotos);
                }}
              />
              {violationPhotos.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {violationPhotos.map((photo) => (
                    <img key={photo.key} src={photo.url} alt="Фото нарушения" className="h-16 w-16 rounded-lg object-cover" />
                  ))}
                </div>
              )}
            </div>
            <button type="submit" className="btn w-full !py-4 text-base" disabled={busy}>
              {busy ? 'Отправляем…' : 'Зафиксировать нарушение'}
            </button>
          </form>
          <p className="rounded-xl bg-slate-100 p-3 text-xs text-slate-600">
            Нарушение уйдёт правлению на утверждение. Только после решения появится предупреждение
            у владельца с сроком устранения.
          </p>

          <section>
            <h2 className="mb-2 text-lg font-bold">Мои нарушения</h2>
            {myViolations.loading && <Loading />}
            {myViolations.error && <ErrorBox message={myViolations.error} onRetry={myViolations.reload} />}
            {myViolations.data?.length === 0 && <EmptyState>Вы ещё не фиксировали нарушения.</EmptyState>}
            <div className="space-y-2">
              {myViolations.data?.map((violation) => (
                <div key={violation.id} className="card">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900">
                      {violationLabels[violation.category] ?? violation.category}
                    </p>
                    <StatusBadge status={violation.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {formatDate(violation.createdAt)}
                    {violation.spotNumber ? ` · место № ${violation.spotNumber}` : ''}
                    {violation.plateNumber ? ` · ${violation.plateNumber}` : ''}
                  </p>
                  <p className="mt-1 text-sm text-slate-700">{violation.description}</p>
                  {violation.photoUrls.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {violation.photoUrls.map((url, index) => (
                        <button key={index} type="button" onClick={() => setPreview({ url, caption: 'Фото нарушения' })}>
                          <img src={url} alt="Фото нарушения" className="h-16 w-16 rounded-lg object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                  {violation.deadlineAt && (
                    <p className="mt-2 text-xs text-rose-700">Срок: {formatDate(violation.deadlineAt)}</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'TICKETS' && (
        <div className="space-y-2">
          <Link to="/tickets" className="btn-secondary mb-2 inline-flex w-full items-center justify-center !py-3 text-sm">
            Все мои заявки
          </Link>
          {myTickets.loading && <Loading />}
          {myTickets.error && <ErrorBox message={myTickets.error} onRetry={myTickets.reload} />}
          {myTickets.data?.length === 0 && <EmptyState>Заявок пока нет.</EmptyState>}
          {myTickets.data?.map((ticket) => (
            <div key={ticket.id} className="card">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold text-slate-900">
                  {maintenanceLabels[ticket.category] ?? ticket.category}
                </p>
                <StatusBadge status={ticket.status} />
              </div>
              <p className="mt-1 text-sm text-slate-700">{ticket.description}</p>
              <p className="mt-1 text-xs text-slate-500">{formatDate(ticket.createdAt)}</p>
              {ticket.adminComment && (
                <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{ticket.adminComment}</p>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'CARS' && (
        <div className="space-y-3">
          <Link
            to="/vehicles?notify=1"
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-4 text-base font-bold text-white"
          >
            <Icon name="bell" size={20} />
            Мешает выехать / Сообщение водителю
          </Link>
          {vehicles.loading && <Loading />}
          {vehicles.error && <ErrorBox message={vehicles.error} onRetry={vehicles.reload} />}
          {vehicles.data?.length === 0 && <EmptyState>Авто не добавлены.</EmptyState>}
          {vehicles.data?.map((vehicle) => (
            <div key={vehicle.id} className="card flex items-center justify-between">
              <div>
                <p className="font-bold text-slate-900">{vehicle.plateNumber}</p>
                <p className="text-xs text-slate-500">{vehicle.model ?? '—'}</p>
              </div>
              <Icon name="car" size={24} />
            </div>
          ))}
        </div>
      )}

      <PhotoModal preview={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
