import { useState } from 'react';
import type { ProxyDocumentView } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { AdminSectionNav } from '../components/AdminSectionNav';
import { Icon } from '../components/Icon';
import { ErrorBox, formatDate, Loading, PageHeader, StatusBadge, SuccessNote } from '../components/ui';
import { useApi } from '../hooks/useApi';

export function AdminProxiesPage() {
  const proxies = useApi<ProxyDocumentView[]>('/admin/proxies');
  const [reason, setReason] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const perform = async (id: string, path: string, body?: unknown) => {
    setBusy(id);
    setError(null);
    setNotice(null);
    try {
      await api(`/admin/proxies/${id}/${path}`, { method: 'POST', body });
      setNotice(path === 'approve' ? 'Доверенность подтверждена.' : 'Доверенность отклонена.');
      proxies.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Удалить доверенность и скан из хранилища?')) return;
    setBusy(id);
    setError(null);
    try {
      await api(`/admin/proxies/${id}`, { method: 'DELETE' });
      setNotice('Доверенность удалена.');
      proxies.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const openScan = async (proxy: ProxyDocumentView) => {
    try {
      const result = await api<{ url: string | null }>(`/admin/proxies/${proxy.id}/url`);
      if (result.url) window.open(result.url, '_blank', 'noopener');
      else setError('Скан недоступен');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div>
      <AdminSectionNav />
      <PageHeader title="Доверенности" subtitle="Проверка сканов и подтверждение права голоса по доверенности" />
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorBox message={error} />}
      {proxies.loading && <Loading />}
      {proxies.error && <ErrorBox message={proxies.error} onRetry={proxies.reload} />}
      {proxies.data?.length === 0 && <p className="card text-sm text-slate-500">Доверенностей нет.</p>}

      <div className="space-y-3">
        {proxies.data?.map((proxy) => (
          <div key={proxy.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900">
                  {proxy.principalName} → {proxy.agentName}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Действует до {formatDate(proxy.validUntil)} · выдана {formatDate(proxy.createdAt)}
                </p>
              </div>
              <StatusBadge status={proxy.isActive ? 'PAID' : proxy.isApproved ? 'VERIFYING' : 'NEW'} />
            </div>
            {proxy.rejectionReason && (
              <p className="mt-2 rounded-xl bg-rose-50 p-2 text-xs text-rose-700">
                Причина отклонения: {proxy.rejectionReason}
              </p>
            )}
            {proxy.isApproved && !proxy.isActive && (
              <p className="mt-2 text-xs text-amber-700">Срок действия доверенности истёк.</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className="btn-secondary !px-2.5 !py-1.5 text-[11px]" onClick={() => void openScan(proxy)}>
                <Icon name="download" size={14} />
                Посмотреть скан
              </button>
              {!proxy.isApproved && (
                <button
                  type="button"
                  className="btn !px-2.5 !py-1.5 text-[11px]"
                  disabled={busy === proxy.id}
                  onClick={() => void perform(proxy.id, 'approve')}
                >
                  <Icon name="check" size={14} />
                  Подтвердить
                </button>
              )}
              <button
                type="button"
                className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
                disabled={busy === proxy.id}
                onClick={() => void perform(proxy.id, 'reject', { reason: reason[proxy.id] ?? 'Скан не соответствует требованиям' })}
              >
                Отклонить
              </button>
              <button
                type="button"
                className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
                disabled={busy === proxy.id}
                onClick={() => void remove(proxy.id)}
              >
                Удалить
              </button>
            </div>
            {!proxy.isApproved && (
              <input
                className="input mt-2 text-xs"
                placeholder="Причина отклонения (по умолчанию — стандартная)"
                value={reason[proxy.id] ?? ''}
                onChange={(event) =>
                  setReason((current) => ({ ...current, [proxy.id]: event.target.value }))
                }
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
