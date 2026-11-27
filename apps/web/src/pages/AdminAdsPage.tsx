import { useState } from 'react';
import { AD_CATEGORIES } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { AdminBackButton } from '../components/AdminBackButton';
import { AdminSectionNav } from '../components/AdminSectionNav';
import { EmptyState, ErrorBox, formatDate, Loading, PageHeader } from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { Ad } from '../types';

const labels: Record<string, string> = {
  RENT_OUT: 'Сдаю',
  RENT_WANTED: 'Ищу в аренду',
  SELL: 'Продаю',
  BUY: 'Куплю',
  LOST_FOUND: 'Бюро находок',
};

export function AdminAdsPage() {
  const [category, setCategory] = useState('ALL');
  const ads = useApi<Ad[]>(category === 'ALL' ? '/admin/ads' : `/admin/ads?category=${category}`);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const act = async (ad: Ad, action: 'hide' | 'delete') => {
    setBusyId(ad.id);
    setError(null);
    try {
      await api(`/admin/ads/${ad.id}${action === 'hide' ? '/hide' : ''}`, {
        method: action === 'hide' ? 'PATCH' : 'DELETE',
      });
      ads.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Модерация объявлений"
        subtitle="Скрытие и удаление некорректных объявлений"
        action={<AdminBackButton />}
      />
      <AdminSectionNav />

      <div className="mb-4">
        <label className="label" htmlFor="filter-ad-category">Категория</label>
        <select
          id="filter-ad-category"
          className="input"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="ALL">Все</option>
          {AD_CATEGORIES.map((item) => (
            <option key={item} value={item}>{labels[item]}</option>
          ))}
        </select>
      </div>

      {error && <ErrorBox message={error} />}
      {ads.loading && <Loading />}
      {ads.error && <ErrorBox message={ads.error} onRetry={ads.reload} />}
      {ads.data?.length === 0 && <EmptyState>Объявлений пока нет.</EmptyState>}

      <div className="space-y-3">
        {ads.data?.map((ad) => (
          <div key={ad.id} className={`card ${ad.isActive ? '' : 'opacity-60'}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900">{ad.title}</p>
                <p className="text-xs text-slate-500">
                  {ad.user.fullName} · {labels[ad.category] ?? ad.category} · {formatDate(ad.createdAt)}
                </p>
              </div>
              {!ad.isActive && <span className="badge bg-slate-200 text-slate-700">Скрыто</span>}
            </div>
            <p className="mt-2 text-sm text-slate-700">{ad.description}</p>
            <p className="mt-1 text-xs text-slate-500">Цена: {ad.priceText ?? '—'} · Связь: {ad.contactInfo}</p>
            <div className="mt-3 flex gap-2">
              {ad.isActive && (
                <button
                  type="button"
                  className="btn-secondary flex-1 !py-2 text-xs"
                  disabled={busyId === ad.id}
                  onClick={() => void act(ad, 'hide')}
                >
                  Скрыть
                </button>
              )}
              <button
                type="button"
                className="btn-secondary flex-1 !py-2 text-xs text-rose-600"
                disabled={busyId === ad.id}
                onClick={() => void act(ad, 'delete')}
              >
                Удалить
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
