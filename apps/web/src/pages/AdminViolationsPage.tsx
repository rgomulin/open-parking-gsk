import { useState } from 'react';
import {
  VIOLATION_CATEGORIES,
  VIOLATION_STATUSES,
  type ViolationView,
} from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { AdminBackButton } from '../components/AdminBackButton';
import { PhotoModal, type PhotoPreview } from '../components/PhotoModal';
import { EmptyState, ErrorBox, formatDate, Loading, PageHeader, StatusBadge } from '../components/ui';
import { useApi } from '../hooks/useApi';

const categoryLabels: Record<string, string> = {
  PARKING_OUTSIDE: 'Стоянка вне машино-места',
  CROSSING_LINE: 'Заезд за разметку',
  STORAGE: 'Складирование вещей',
  FLUID_SPILL: 'Разлив технических жидкостей',
  WASH_REPAIR: 'Мойка или ремонт',
  UNREGISTERED_VEHICLE: 'Незарегистрированный автомобиль',
  UNAUTHORIZED_CHARGING: 'Зарядка от общей сети',
  OTHER: 'Другое',
};
const statusLabels: Record<string, string> = {
  PENDING_APPROVAL: 'На утверждении',
  WARNING_ACTIVE: 'Предупреждение',
  RESOLVED: 'Устранено',
  BLOCKED: 'Проезд приостановлен',
  REJECTED: 'Отклонено',
};

const localDateTime = (daysAhead: number) => {
  const date = new Date(Date.now() + daysAhead * 864e5);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export function AdminViolationsPage() {
  const [status, setStatus] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const path =
    `/admin/violations?` +
    new URLSearchParams({
      ...(status === 'ALL' ? {} : { status }),
      ...(category === 'ALL' ? {} : { category }),
    }).toString();
  const violations = useApi<ViolationView[]>(path);
  const [preview, setPreview] = useState<PhotoPreview | null>(null);
  const [deadlines, setDeadlines] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (id: string, action: 'approve' | 'reject' | 'confirm', body: unknown) => {
    setBusyId(id);
    setError(null);
    try {
      await api(`/admin/violations/${id}/${action}`, { method: 'PATCH', body });
      violations.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Нарушения и предупреждения"
        subtitle="Правление проверяет фото, задаёт срок и подтверждает устранение"
        action={<AdminBackButton />}
      />
      <p className="mb-4 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
        Это служебный журнал, а не личная переписка. Блокировка — не денежное взыскание,
        а пометка о приостановке проезда до устранения. Охрана и бухгалтер сюда не допускаются.
      </p>

      <div className="mb-4 grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="violation-status">Статус</label>
          <select id="violation-status" className="input" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="ALL">Все</option>
            {VIOLATION_STATUSES.map((item) => (
              <option key={item} value={item}>{statusLabels[item]}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="violation-category">Категория</label>
          <select id="violation-category" className="input" value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="ALL">Все</option>
            {VIOLATION_CATEGORIES.map((item) => (
              <option key={item} value={item}>{categoryLabels[item]}</option>
            ))}
          </select>
        </div>
      </div>

      {error && <ErrorBox message={error} />}
      {violations.loading && <Loading />}
      {violations.error && <ErrorBox message={violations.error} onRetry={violations.reload} />}
      {violations.data?.length === 0 && <EmptyState>Нарушений по фильтру нет.</EmptyState>}

      <div className="space-y-3">
        {violations.data?.map((violation) => (
          <div key={violation.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900">
                  {categoryLabels[violation.category] ?? violation.category}
                </p>
                <p className="text-xs text-slate-500">
                  {violation.spotNumber ? `место № ${violation.spotNumber}` : violation.plateNumber ?? '—'}
                  {' · '}
                  {formatDate(violation.createdAt)}
                  {violation.reporterName ? ` · ${violation.reporterName}` : ''}
                </p>
              </div>
              <StatusBadge status={violation.status} />
            </div>
            <p className="mt-2 text-sm text-slate-700">{violation.description}</p>

            {violation.photoUrls.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {violation.photoUrls.map((url, index) => (
                  <button
                    key={`photo-${index}`}
                    type="button"
                    onClick={() => setPreview({ url, caption: `Фото нарушения ${index + 1}` })}
                  >
                    <img src={url} alt={`Фото нарушения ${index + 1}`} className="h-20 w-20 rounded-lg object-cover" />
                  </button>
                ))}
              </div>
            )}

            {violation.resolutionPhotoUrls.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-semibold text-slate-600">Фотоотчёт пайщика:</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {violation.resolutionPhotoUrls.map((url, index) => (
                    <button
                      key={`report-${index}`}
                      type="button"
                      onClick={() => setPreview({ url, caption: `Фотоотчёт ${index + 1}` })}
                    >
                      <img src={url} alt={`Фотоотчёт ${index + 1}`} className="h-20 w-20 rounded-lg object-cover" />
                    </button>
                  ))}
                </div>
                {violation.resolutionComment && (
                  <p className="mt-2 text-xs text-slate-600">Комментарий: {violation.resolutionComment}</p>
                )}
              </div>
            )}

            {violation.deadlineAt && (
              <p className="mt-2 text-xs text-slate-600">Срок: {formatDate(violation.deadlineAt)}</p>
            )}
            {violation.decisionComment && (
              <p className="mt-1 text-xs text-slate-600">Решение: {violation.decisionComment}</p>
            )}
            {violation.approverName && (
              <p className="mt-1 text-xs text-slate-400">Рассмотрел: {violation.approverName}</p>
            )}

            {violation.status === 'PENDING_APPROVAL' && (
              <form
                className="mt-3 space-y-2 border-t border-slate-100 pt-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void act(violation.id, 'approve', {
                    deadlineAt: new Date(
                      deadlines[violation.id] || localDateTime(2),
                    ).toISOString(),
                    comment: comments[violation.id] || 'Устранить нарушение',
                  });
                }}
              >
                <label className="label" htmlFor={`deadline-${violation.id}`}>Срок устранения</label>
                <input
                  id={`deadline-${violation.id}`}
                  type="datetime-local"
                  className="input"
                  value={deadlines[violation.id] ?? localDateTime(2)}
                  onChange={(event) => setDeadlines((current) => ({ ...current, [violation.id]: event.target.value }))}
                />
                <textarea
                  className="input min-h-14"
                  placeholder="Что нужно устранить"
                  value={comments[violation.id] ?? ''}
                  onChange={(event) => setComments((current) => ({ ...current, [violation.id]: event.target.value }))}
                />
                <div className="grid grid-cols-2 gap-2">
                  <button type="submit" className="btn !py-3 text-sm" disabled={busyId === violation.id}>
                    Утвердить
                  </button>
                  <button
                    type="button"
                    className="btn-secondary !py-3 text-sm"
                    disabled={busyId === violation.id}
                    onClick={() =>
                      void act(violation.id, 'reject', {
                        reason: comments[violation.id] || 'Не подтверждено',
                      })
                    }
                  >
                    Отклонить
                  </button>
                </div>
              </form>
            )}

            {(violation.status === 'WARNING_ACTIVE' || violation.status === 'BLOCKED') &&
              violation.resolutionPhotoUrls.length > 0 && (
                <button
                  type="button"
                  className="btn mt-3 w-full !py-3 text-sm"
                  disabled={busyId === violation.id}
                  onClick={() => void act(violation.id, 'confirm', { comment: null })}
                >
                  Подтвердить устранение
                </button>
              )}
          </div>
        ))}
      </div>

      <PhotoModal preview={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
