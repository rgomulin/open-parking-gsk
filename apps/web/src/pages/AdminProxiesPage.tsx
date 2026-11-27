import { useState } from 'react';
import type { ProxyDocumentView } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { AdminBackButton } from '../components/AdminBackButton';
import { AdminSectionNav } from '../components/AdminSectionNav';
import { Icon } from '../components/Icon';
import {
  ErrorBox,
  formatDate,
  Loading,
  PageHeader,
  SuccessNote,
} from '../components/ui';
import { useApi } from '../hooks/useApi';

function statusLabel(proxy: ProxyDocumentView): string {
  if (proxy.isRevoked) return 'Аннулирована';
  if (!proxy.isActive) return 'Истекла';
  return proxy.isApproved ? 'Скан подтверждён' : 'Скан на проверке';
}

function statusClass(proxy: ProxyDocumentView): string {
  if (proxy.isRevoked) return 'bg-rose-100 text-rose-800';
  if (!proxy.isActive) return 'bg-slate-200 text-slate-700';
  return proxy.isApproved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800';
}

export function AdminProxiesPage() {
  const proxies = useApi<ProxyDocumentView[]>('/admin/proxies');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scan, setScan] = useState<{ url: string; title: string; mime: string } | null>(null);

  const perform = async (id: string, action: 'approve' | 'revoke') => {
    setBusy(id);
    setError(null);
    setNotice(null);
    try {
      await api(`/admin/proxies/${id}/${action}`, { method: 'PATCH' });
      setNotice(action === 'approve' ? 'Скан доверенности подтверждён.' : 'Доверенность аннулирована.');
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
      if (!result.url) {
        setError('Скан недоступен');
        return;
      }
      setScan({
        url: result.url,
        title: `${proxy.agentFullName} — ${proxy.principalName}`,
        mime: proxy.fileKey.endsWith('.pdf') ? 'application/pdf' : 'image',
      });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div>
      <AdminSectionNav />
      <PageHeader
        title="Доверенности"
        subtitle="Проверка сканов и контроль голосования внешних представителей"
        action={<AdminBackButton />}
      />
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorBox message={error} />}
      {proxies.loading && <Loading />}
      {proxies.error && <ErrorBox message={proxies.error} onRetry={proxies.reload} />}
      {proxies.data?.length === 0 && <p className="card text-sm text-slate-500">Доверенностей нет.</p>}

      <div className="space-y-3">
        {proxies.data?.map((proxy) => (
          <div key={proxy.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-slate-900">
                  {proxy.principalName} → {proxy.agentFullName}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Места: {proxy.spotNumbers.join(', ') || '—'} · действует до{' '}
                  {formatDate(proxy.validUntil)}
                </p>
              </div>
              <span className={`badge ${statusClass(proxy)}`}>{statusLabel(proxy)}</span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
              <span className="rounded-lg bg-slate-50 p-2">
                Переходов: <b>{proxy.accessCount}</b>
              </span>
              <span className="rounded-lg bg-slate-50 p-2">
                Проголосовал: <b>{proxy.hasVoted ? 'Да' : 'Нет'}</b>
              </span>
              <span className="rounded-lg bg-slate-50 p-2">
                Первый визит: <b>{proxy.firstAccessedAt ? formatDate(proxy.firstAccessedAt) : '—'}</b>
              </span>
              <span className="rounded-lg bg-slate-50 p-2">
                Последний IP: <b>{proxy.lastAccessIp ?? '—'}</b>
              </span>
            </div>
            {proxy.lastAccessedAt && (
              <p className="mt-1 text-[11px] text-slate-500">
                Последний визит: {formatDate(proxy.lastAccessedAt)}
              </p>
            )}
            {proxy.rejectionReason && (
              <p className="mt-2 rounded-xl bg-rose-50 p-2 text-xs text-rose-700">
                Причина отклонения: {proxy.rejectionReason}
              </p>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
                onClick={() => void openScan(proxy)}
              >
                <Icon name="download" size={14} />
                Посмотреть скан
              </button>
              {!proxy.isApproved && !proxy.isRevoked && (
                <button
                  type="button"
                  className="btn !px-2.5 !py-1.5 text-[11px]"
                  disabled={busy === proxy.id}
                  onClick={() => void perform(proxy.id, 'approve')}
                >
                  <Icon name="check" size={14} />
                  Подтвердить скан
                </button>
              )}
              {!proxy.isRevoked && (
                <button
                  type="button"
                  className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
                  disabled={busy === proxy.id}
                  onClick={() => void perform(proxy.id, 'revoke')}
                >
                  Аннулировать
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {scan && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 sm:items-center"
          onClick={() => setScan(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="truncate text-sm font-bold text-slate-900">{scan.title}</p>
              <button type="button" className="btn-secondary !px-2 !py-1" onClick={() => setScan(null)}>
                <Icon name="close" size={16} />
              </button>
            </div>
            {scan.mime === 'application/pdf' ? (
              <iframe title="Скан доверенности" src={scan.url} className="h-[70vh] w-full" />
            ) : (
              <img src={scan.url} alt="Скан доверенности" className="mx-auto max-h-[70vh] max-w-full" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
