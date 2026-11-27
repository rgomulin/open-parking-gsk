import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import type { PortalViolationView } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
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

interface PendingPhoto {
  key: string;
  url: string;
}

export function ViolationsPage() {
  const violations = useApi<PortalViolationView[]>('/portal/violations');
  const [photos, setPhotos] = useState<Record<string, PendingPhoto[]>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PhotoPreview | null>(null);

  const onFiles = async (event: ChangeEvent<HTMLInputElement>, id: string) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    if ((photos[id]?.length ?? 0) + files.length > 3) {
      setError('Можно приложить не более 3 фотографий');
      return;
    }
    setError(null);
    try {
      const form = new FormData();
      files.forEach((file) => form.append('photos', file));
      const result = await api<{ keys: string[] }>('/portal/violations/photos', {
        method: 'POST',
        body: form,
      });
      setPhotos((current) => ({
        ...current,
        [id]: [
          ...(current[id] ?? []),
          ...result.keys.map((key, index) => ({ key, url: URL.createObjectURL(files[index]) })),
        ],
      }));
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const submit = async (event: FormEvent, violation: PortalViolationView) => {
    event.preventDefault();
    const keys = (photos[violation.id] ?? []).map((photo) => photo.key);
    if (keys.length === 0) {
      setError('Приложите фотоотчёт об устранении');
      return;
    }
    setBusyId(violation.id);
    setError(null);
    try {
      await api(`/portal/violations/${violation.id}/resolve`, {
        method: 'POST',
        body: { photoKeys: keys, comment: comments[violation.id] || null },
      });
      (photos[violation.id] ?? []).forEach((photo) => URL.revokeObjectURL(photo.url));
      setPhotos((current) => ({ ...current, [violation.id]: [] }));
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
        subtitle="Только ваши нарушения. Правление указывает срок, вы присылаете фотоотчёт."
      />
      <p className="mb-4 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600">
        Блокировка — не штраф: это пометка о приостановке автоматического проезда до устранения.
        Данные других пайщиков здесь не показываются.
      </p>
      {error && <ErrorBox message={error} />}
      {violations.loading && <Loading />}
      {violations.error && <ErrorBox message={violations.error} onRetry={violations.reload} />}
      {violations.data?.length === 0 && (
        <EmptyState>У вас нет предупреждений и нарушений.</EmptyState>
      )}

      <div className="space-y-3">
        {violations.data?.map((violation) => {
          const waitCheck = violation.resolutionPhotoUrls.length > 0 && violation.status !== 'RESOLVED';
          const canResolve =
            (violation.status === 'WARNING_ACTIVE' || violation.status === 'BLOCKED') &&
            !waitCheck;
          return (
            <div key={violation.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">
                    {categoryLabels[violation.category] ?? violation.category}
                  </p>
                  <p className="text-xs text-slate-500">{formatDate(violation.createdAt)}</p>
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

              {violation.decisionComment && (
                <p className="mt-3 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
                  Правление: {violation.decisionComment}
                </p>
              )}
              {violation.deadlineAt && (
                <p className="mt-2 text-xs font-semibold text-rose-700">
                  Срок устранения: {formatDate(violation.deadlineAt)}
                </p>
              )}
              {violation.isBlocked && (
                <p className="mt-2 rounded-lg bg-rose-50 p-2 text-xs font-semibold text-rose-800">
                  Проезд может быть приостановлен до устранения нарушения.
                </p>
              )}
              {waitCheck && (
                <p className="mt-3 rounded-lg bg-blue-50 p-2 text-xs text-blue-800">
                  Фотоотчёт отправлен, ожидает проверки правлением.
                </p>
              )}
              {violation.resolutionPhotoUrls.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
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
              )}

              {canResolve && (
                <form onSubmit={(event) => void submit(event, violation)} className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                  <label className="label" htmlFor={`report-${violation.id}`}>Нарушение устранено — фотоотчёт</label>
                  <input
                    id={`report-${violation.id}`}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    multiple
                    className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-700"
                    onChange={(event) => void onFiles(event, violation.id)}
                  />
                  {(photos[violation.id]?.length ?? 0) > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {(photos[violation.id] ?? []).map((photo) => (
                        <img key={photo.key} src={photo.url} alt="Фотоотчёт" className="h-16 w-16 rounded-lg object-cover" />
                      ))}
                    </div>
                  )}
                  <textarea
                    className="input min-h-14"
                    placeholder="Комментарий (необязательно)"
                    value={comments[violation.id] ?? ''}
                    onChange={(event) =>
                      setComments((current) => ({ ...current, [violation.id]: event.target.value }))
                    }
                  />
                  <button type="submit" className="btn w-full !py-3" disabled={busyId === violation.id}>
                    {busyId === violation.id ? 'Отправляем…' : 'Нарушение устранено'}
                  </button>
                </form>
              )}
            </div>
          );
        })}
      </div>

      <PhotoModal preview={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
