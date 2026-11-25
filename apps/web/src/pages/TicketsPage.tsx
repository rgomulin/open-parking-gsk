import { useState } from 'react';
import type { FormEvent } from 'react';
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
import { useApi } from '../hooks/useApi';
import type { Spot, Ticket } from '../types';

const labels: Record<string, string> = {
  GATES: 'Ворота / шлагбаум',
  ELECTRICITY: 'Электроэнергия',
  LEAK: 'Протечка',
  CLEANING: 'Уборка',
  OTHER: 'Другое',
};

export function TicketsPage() {
  const tickets = useApi<Ticket[]>('/portal/tickets');
  const spots = useApi<Spot[]>('/portal/spots');
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof TICKET_CATEGORIES)[number]>('GATES');
  const [description, setDescription] = useState('');
  const [spotId, setSpotId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/portal/tickets', {
        method: 'POST',
        body: { category, description, spotId: spotId || null },
      });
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
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <button type="submit" className="btn w-full" disabled={busy}>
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
                  {ticket.user.fullName} · {formatDate(ticket.createdAt)}
                  {ticket.spot ? ` · место № ${ticket.spot.number}` : ''}
                </p>
              </div>
              <StatusBadge status={ticket.status} />
            </div>
            <p className="mt-2 text-sm text-slate-700">{ticket.description}</p>
            {ticket.adminComment && (
              <p className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                <span className="font-semibold">Ответ правления: </span>
                {ticket.adminComment}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
