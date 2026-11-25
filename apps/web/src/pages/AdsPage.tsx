import { useState } from 'react';
import type { FormEvent } from 'react';
import { AD_CATEGORIES } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { EmptyState, ErrorBox, Loading, PageHeader } from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { Ad } from '../types';

const labels: Record<string, string> = {
  RENT_OUT: 'Сдаю',
  RENT_WANTED: 'Ищу в аренду',
  SELL: 'Продаю',
  BUY: 'Куплю',
  LOST_FOUND: 'Потерянное/найденное',
};

export function AdsPage() {
  const ads = useApi<Ad[]>('/portal/ads');
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof AD_CATEGORIES)[number]>('RENT_OUT');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priceText, setPriceText] = useState('');
  const [contactInfo, setContactInfo] = useState('через личный кабинет');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/portal/ads', {
        method: 'POST',
        body: { category, title, description, priceText: priceText || null, contactInfo },
      });
      setTitle('');
      setDescription('');
      setPriceText('');
      setOpen(false);
      ads.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Доска объявлений"
        subtitle="Только для пайщиков и собственников паркинга"
        action={
          <button type="button" className="btn" onClick={() => setOpen(!open)}>
            {open ? 'Закрыть' : 'Разместить'}
          </button>
        }
      />

      {open && (
        <form onSubmit={(event) => void submit(event)} className="card mb-4 space-y-3">
          <div>
            <label className="label" htmlFor="ad-category">Категория</label>
            <select
              id="ad-category"
              className="input"
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as (typeof AD_CATEGORIES)[number])
              }
            >
              {AD_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {labels[item]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ad-title">Заголовок</label>
            <input id="ad-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} />
          </div>
          <div>
            <label className="label" htmlFor="ad-description">Описание</label>
            <textarea
              id="ad-description"
              className="input min-h-20"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              minLength={5}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ad-price">Цена</label>
              <input id="ad-price" className="input" value={priceText} onChange={(e) => setPriceText(e.target.value)} placeholder="не указана" />
            </div>
            <div>
              <label className="label" htmlFor="ad-contact">Контакт</label>
              <input id="ad-contact" className="input" value={contactInfo} onChange={(e) => setContactInfo(e.target.value)} required />
            </div>
          </div>
          {error && <p className="text-sm text-rose-600">{error}</p>}
          <button type="submit" className="btn w-full" disabled={busy}>
            {busy ? 'Публикуем…' : 'Опубликовать'}
          </button>
        </form>
      )}

      {ads.loading && <Loading />}
      {ads.error && <ErrorBox message={ads.error} onRetry={ads.reload} />}
      {ads.data?.length === 0 && <EmptyState>Объявлений пока нет.</EmptyState>}

      <div className="grid gap-3 sm:grid-cols-2">
        {ads.data?.map((ad) => (
          <div key={ad.id} className="card">
            <span className="badge bg-brand-50 text-brand-700">{labels[ad.category] ?? ad.category}</span>
            <p className="mt-2 font-bold text-slate-900">{ad.title}</p>
            <p className="mt-1 text-sm text-slate-600">{ad.description}</p>
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
              <span>{ad.user.fullName}</span>
              <span className="font-semibold text-slate-800">{ad.priceText ?? '—'}</span>
            </div>
            <p className="mt-1 text-xs text-slate-400">Связь: {ad.contactInfo}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
