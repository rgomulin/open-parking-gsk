import { useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { TICKET_CATEGORIES } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import {
  EmptyState,
  ErrorBox,
  formatDate,
  Loading,
  PageHeader,
  StatusBadge,
} from '../components/ui';
import { PhotoModal, type PhotoPreview } from '../components/PhotoModal';
import { useApi } from '../hooks/useApi';
import type { Spot, Ticket } from '../types';

const labels: Record<string, string> = {
  GATES: 'Ворота / шлагбаум',
  ELECTRICITY: 'Электроэнергия',
  LEAK: 'Протечка',
  CLEANING: 'Уборка',
  PASS: 'Пропуск / доступ',
  OTHER: 'Другое',
  MAINTENANCE: 'Обход охраны',
};

interface PendingPhoto {
  key: string;
  url: string;
}

export function TicketsPage() {
  const tickets = useApi<Ticket[]>('/portal/tickets');
  const spots = useApi<Spot[]>('/portal/spots');
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof TICKET_CATEGORIES)[number]>('GATES');
  const [description, setDescription] = useState('');
  const [spotId, setSpotId] = useState('');
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PhotoPreview | null>(null);

  const onFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length === 0) return;
    if (photos.length + files.length > 3) {
      setError('Можно приложить не более 3 фотографий');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      files.forEach((file) => form.append('photos', file));
      const result = await api<{ keys: string[] }>('/portal/tickets/photos', {
        method: 'POST',
        body: form,
      });
      setPhotos((current) => [
        ...current,
        ...result.keys.map((key, index) => ({ key, url: URL.createObjectURL(files[index]) })),
      ]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = (key: string) => {
    setPhotos((current) => {
      const found = current.find((photo) => photo.key === key);
      if (found) URL.revokeObjectURL(found.url);
      return current.filter((photo) => photo.key !== key);
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/portal/tickets', {
        method: 'POST',
        body: {
          category,
          description,
          spotId: spotId || null,
          photoKeys: photos.map((photo) => photo.key),
        },
      });
      photos.forEach((photo) => URL.revokeObjectURL(photo.url));
      setPhotos([]);
      setDescription('');
      setSpotId('');
      setOpen(false);
      tickets.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Заявки"
        subtitle="Обращения в правление и охрану"
        action={
          <button type="button" className="btn" onClick={() => setOpen(!open)}>
            {open ? 'Закрыть' : 'Новая заявка'}
          </button>
        }
      />

      {open && (
        <form onSubmit={(event) => void submit(event)} className="card mb-4 space-y-3">
          <div>
            <label className="label" htmlFor="ticket-category">Категория</label>
            <select
              id="ticket-category"
              className="input"
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as (typeof TICKET_CATEGORIES)[number])
              }
            >
              {TICKET_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {labels[item]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ticket-spot">Машино-место (необязательно)</label>
            <select
              id="ticket-spot"
              className="input"
              value={spotId}
              onChange={(event) => setSpotId(event.target.value)}
            >
              <option value="">Без привязки</option>
              {spots.data?.map((spot) => (
                <option key={spot.id} value={spot.id}>
                  № {spot.number}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ticket-description">Описание</label>
            <textarea
              id="ticket-description"
              className="input min-h-24"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Что произошло?"
              required
              minLength={5}
            />
          </div>
          <div>
            <label className="label" htmlFor="ticket-photos">Фото (до 3)</label>
            <input
              id="ticket-photos"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic"
              multiple
              onChange={(event) => void onFiles(event)}
              className="input"
            />
            {uploading && <p className="mt-1 text-xs text-slate-500">Загружаем фото…</p>}
            {photos.length > 0 && (
              <div className="mt-2 flex gap-2">
                {photos.map((photo) => (
                  <div key={photo.key} className="relative">
                    <img src={photo.url} alt="Фото заявки" className="h-16 w-16 rounded-lg object-cover" />
                    <button
                      type="button"
                      aria-label="Убрать фото"
                      onClick={() => removePhoto(photo.key)}
                      className="absolute -right-1 -top-1 rounded-full bg-slate-900 px-1.5 text-xs text-white"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <button type="submit" className="btn w-full" disabled={busy || uploading}>
            {busy ? 'Отправляем…' : 'Отправить заявку'}
          </button>
        </form>
      )}

      {tickets.loading && <Loading />}
      {tickets.error && <ErrorBox message={tickets.error} onRetry={tickets.reload} />}
      {tickets.data?.length === 0 && <EmptyState>Заявок пока нет.</EmptyState>}

      <div className="space-y-3">
        {tickets.data?.map((ticket) => (
          <div key={ticket.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900">{labels[ticket.category] ?? ticket.category}</p>
                <p className="text-xs text-slate-500">
                  {formatDate(ticket.createdAt)}
                  {ticket.spot ? ` · место № ${ticket.spot.number}` : ''}
                </p>
              </div>
              <StatusBadge status={ticket.status} />
            </div>
            <p className="mt-2 text-sm text-slate-700">{ticket.description}</p>
            {ticket.photoUrls.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {ticket.photoUrls.map((url, index) => (
                  <button
                    key={`${ticket.id}-${index}`}
                    type="button"
                    onClick={() =>
                      setPreview({ url, caption: `${labels[ticket.category]} — фото ${index + 1}` })
                    }
                  >
                    <img src={url} alt={`Фото заявки ${index + 1}`} className="h-20 w-20 rounded-lg object-cover" />
                  </button>
                ))}
              </div>
            )}
            {ticket.adminComment && (
              <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                <span className="font-semibold">Ответ правления: </span>
                {ticket.adminComment}
              </p>
            )}
          </div>
        ))}
      </div>

      <PhotoModal preview={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
