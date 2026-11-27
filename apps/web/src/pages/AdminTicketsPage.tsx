import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  TICKET_CATEGORIES,
  TICKET_STATUSES,
  UserRole,
} from '@gsk/shared';
import { useAuth } from '../auth/AuthContext';
import { api, errorMessage } from '../api/client';
import { AdminBackButton } from '../components/AdminBackButton';
import { AdminSectionNav } from '../components/AdminSectionNav';
import { PhotoModal, type PhotoPreview } from '../components/PhotoModal';
import { EmptyState, ErrorBox, formatDate, Loading, PageHeader, StatusBadge } from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { Ticket } from '../types';

const categoryLabels: Record<string, string> = {
  GATES: 'Ворота / шлагбаум',
  ELECTRICITY: 'Электроэнергия',
  LEAK: 'Протечка',
  CLEANING: 'Уборка',
  PASS: 'Пропуск / доступ',
  OTHER: 'Другое',
  MAINTENANCE: 'Обход охраны',
};

const statusLabels: Record<string, string> = {
  NEW: 'Новая',
  IN_PROGRESS: 'В работе',
  RESOLVED: 'Выполнена',
  REJECTED: 'Отклонена',
};

export function AdminTicketsPage() {
  const { user } = useAuth();
  const [status, setStatus] = useState('ALL');
  const [category, setCategory] = useState('ALL');
  const isSecurity = user?.role === UserRole.SECURITY;
  const path =
    `/admin/tickets?` +
    new URLSearchParams({
      ...(status === 'ALL' ? {} : { status }),
      ...(category === 'ALL' ? {} : { category }),
    }).toString();
  const tickets = useApi<Ticket[]>(path);
  const [preview, setPreview] = useState<PhotoPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { status: string; comment: string }>>({});

  const draftOf = (ticket: Ticket) =>
    drafts[ticket.id] ?? { status: ticket.status, comment: ticket.adminComment ?? '' };

  const save = async (event: FormEvent, ticket: Ticket) => {
    event.preventDefault();
    const draft = draftOf(ticket);
    setBusyId(ticket.id);
    setError(null);
    try {
      await api(`/admin/tickets/${ticket.id}`, {
        method: 'PATCH',
        body: { status: draft.status, adminComment: draft.comment || null },
      });
      tickets.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const visibleCategories = isSecurity
    ? TICKET_CATEGORIES.filter((item) => item === 'GATES' || item === 'PASS')
    : TICKET_CATEGORIES;

  return (
    <div>
      <PageHeader
        title="Обработка заявок"
        subtitle={isSecurity ? 'Заявки по воротам и пропускам' : 'Все обращения пайщиков'}
        action={<AdminBackButton />}
      />
      <AdminSectionNav />

      <div className="mb-4 grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="filter-status">Статус</label>
          <select
            id="filter-status"
            className="input"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="ALL">Все</option>
            {TICKET_STATUSES.map((item) => (
              <option key={item} value={item}>{statusLabels[item]}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="filter-category">Категория</label>
          <select
            id="filter-category"
            className="input"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="ALL">Все</option>
            {visibleCategories.map((item) => (
              <option key={item} value={item}>{categoryLabels[item]}</option>
            ))}
          </select>
        </div>
      </div>

      {error && <ErrorBox message={error} />}
      {tickets.loading && <Loading />}
      {tickets.error && <ErrorBox message={tickets.error} onRetry={tickets.reload} />}
      {tickets.data?.length === 0 && <EmptyState>Заявок по фильтру нет.</EmptyState>}

      <div className="space-y-3">
        {tickets.data?.map((ticket) => {
          const draft = draftOf(ticket);
          return (
            <div key={ticket.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">{categoryLabels[ticket.category] ?? ticket.category}</p>
                  <p className="text-xs text-slate-500">
                    {ticket.user.fullName} · {formatDate(ticket.createdAt)}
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
                      onClick={() => setPreview({ url, caption: `Заявка ${ticket.user.fullName}: фото ${index + 1}` })}
                    >
                      <img src={url} alt={`Фото ${index + 1}`} className="h-20 w-20 rounded-lg object-cover" />
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(event) => void save(event, ticket)}
                className="mt-3 space-y-2 border-t border-slate-100 pt-3"
              >
                <div>
                  <label className="label" htmlFor={`status-${ticket.id}`}>Статус</label>
                  <select
                    id={`status-${ticket.id}`}
                    className="input"
                    value={draft.status}
                    onChange={(event) =>
                      setDrafts((current) => ({
                        ...current,
                        [ticket.id]: { ...draft, status: event.target.value },
                      }))
                    }
                  >
                    {TICKET_STATUSES.filter((item) => !isSecurity || item !== 'RESOLVED').map((item) => (
                      <option key={item} value={item}>{statusLabels[item]}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor={`comment-${ticket.id}`}>Комментарий</label>
                  <textarea
                    id={`comment-${ticket.id}`}
                    className="input min-h-16"
                    value={draft.comment}
                    onChange={(event) =>
                      setDrafts((current) => ({
                        ...current,
                        [ticket.id]: { ...draft, comment: event.target.value },
                      }))
                    }
                    placeholder="Что сделано или почему отклонено"
                  />
                </div>
                <button type="submit" className="btn w-full !py-2 text-xs" disabled={busyId === ticket.id}>
                  {busyId === ticket.id ? 'Сохраняем…' : 'Сохранить и уведомить автора'}
                </button>
              </form>
            </div>
          );
        })}
      </div>

      <PhotoModal preview={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
