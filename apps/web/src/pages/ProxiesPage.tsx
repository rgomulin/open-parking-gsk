import { useState, type FormEvent } from 'react';
import type { PortalProxyList, ProxyDocumentView } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { Icon } from '../components/Icon';
import { ErrorBox, formatDate, Loading, PageHeader, SuccessNote } from '../components/ui';
import { useApi } from '../hooks/useApi';

function statusLabel(proxy: ProxyDocumentView): string {
  if (proxy.rejectionReason) return 'Отклонена';
  if (!proxy.isApproved) return 'На проверке';
  return proxy.isActive ? 'Подтверждена' : 'Истекла';
}

function statusClass(proxy: ProxyDocumentView): string {
  if (proxy.rejectionReason) return 'bg-rose-100 text-rose-800';
  if (!proxy.isApproved) return 'bg-amber-100 text-amber-800';
  return proxy.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700';
}

export function ProxiesPage() {
  const [search, setSearch] = useState('');
  const list = useApi<PortalProxyList>(
    `/portal/proxies${search ? `?phone=${encodeURIComponent(search)}` : ''}`,
  );
  const [agentId, setAgentId] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const issue = async (event: FormEvent) => {
    event.preventDefault();
    if (!agentId || !validUntil || !file) {
      setError('Выберите представителя, срок действия и приложите скан доверенности');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append('agentId', agentId);
      form.append('validUntil', new Date(`${validUntil}T23:59:59`).toISOString());
      form.append('file', file);
      await api('/portal/proxies', { method: 'POST', body: form });
      setAgentId('');
      setValidUntil('');
      setFile(null);
      setNotice('Доверенность отправлена на проверку правлением.');
      list.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (proxy: ProxyDocumentView) => {
    if (!window.confirm('Отозвать доверенность?')) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/portal/proxies/${proxy.id}`, { method: 'DELETE' });
      setNotice('Доверенность отозвана.');
      list.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const openScan = async (proxy: ProxyDocumentView) => {
    try {
      const result = await api<{ url: string | null }>(`/portal/proxies/${proxy.id}/url`);
      if (result.url) window.open(result.url, '_blank', 'noopener');
      else setError('Скан недоступен');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const renderProxy = (proxy: ProxyDocumentView, incoming: boolean) => (
    <div key={proxy.id} className="rounded-xl border border-slate-100 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-800">
            {incoming ? `От: ${proxy.principalName}` : `Кому: ${proxy.agentName}`}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">Действует до {formatDate(proxy.validUntil)}</p>
        </div>
        <span className={`badge ${statusClass(proxy)}`}>{statusLabel(proxy)}</span>
      </div>
      {proxy.rejectionReason && (
        <p className="mt-2 text-xs text-rose-700">Причина: {proxy.rejectionReason}</p>
      )}
      {incoming && proxy.isActive && (
        <p className="mt-2 text-xs text-emerald-700">
          Вы можете голосовать за место {proxy.principalName} по этой доверенности.
        </p>
      )}
      <div className="mt-2 flex gap-2">
        {incoming ? (
          <button type="button" className="btn-secondary !px-2.5 !py-1.5 text-[11px]" onClick={() => void openScan(proxy)}>
            <Icon name="download" size={14} />
            Скан
          </button>
        ) : (
          <button
            type="button"
            className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
            disabled={busy}
            onClick={() => void revoke(proxy)}
          >
            Отозвать
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div>
      <PageHeader title="Мои доверенности" subtitle="Выданные и входящие доверенности на право голоса" />
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorBox message={error} />}

      <form onSubmit={(event) => void issue(event)} className="card mb-4">
        <h2 className="text-base font-bold text-slate-900">Выдать доверенность</h2>
        <p className="mt-1 text-xs text-slate-500">
          Представитель должен быть зарегистрирован в системе. После загрузки скана доверенность
          проверит правление.
        </p>
        <input
          className="input mt-3 text-base"
          placeholder="Поиск по телефону или имени представителя"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          className="input mt-2 text-base"
          value={agentId}
          onChange={(event) => setAgentId(event.target.value)}
        >
          <option value="">Выберите представителя</option>
          {list.data?.candidates.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.fullName}
              {candidate.phone ? ` · ${candidate.phone}` : ''}
            </option>
          ))}
        </select>
        <label className="label mt-3" htmlFor="proxy-valid-until">
          Срок действия
        </label>
        <input
          id="proxy-valid-until"
          type="date"
          className="input text-base"
          value={validUntil}
          onChange={(event) => setValidUntil(event.target.value)}
        />
        <input
          type="file"
          accept="application/pdf,image/*"
          className="mt-3 block w-full text-sm text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-700"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <button type="submit" className="btn mt-3 w-full sm:w-auto" disabled={busy}>
          <Icon name="plus" size={16} />
          Отправить на проверку
        </button>
      </form>

      <section className="card mb-4">
        <h2 className="text-base font-bold text-slate-900">Выданные мной</h2>
        {list.loading && <Loading />}
        {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
        {list.data?.given.length === 0 && <p className="mt-2 text-sm text-slate-500">Нет выданных доверенностей.</p>}
        <div className="mt-3 space-y-2">{list.data?.given.map((proxy) => renderProxy(proxy, false))}</div>
      </section>

      <section className="card">
        <h2 className="text-base font-bold text-slate-900">Входящие (я — представитель)</h2>
        {list.data?.received.length === 0 && (
          <p className="mt-2 text-sm text-slate-500">Нет входящих доверенностей.</p>
        )}
        <div className="mt-3 space-y-2">{list.data?.received.map((proxy) => renderProxy(proxy, true))}</div>
      </section>
    </div>
  );
}
