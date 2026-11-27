import { useState, type FormEvent } from 'react';
import type { PortalProxyList, ProxyDocumentView } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { Icon } from '../components/Icon';
import { ErrorBox, formatDate, formatNumber, Loading, PageHeader, SuccessNote } from '../components/ui';
import { useApi } from '../hooks/useApi';

function statusLabel(proxy: ProxyDocumentView): string {
  if (proxy.isRevoked) return 'Отозвана';
  if (!proxy.isActive) return 'Истекла';
  if (!proxy.isApproved) return 'На проверке';
  return 'Подтверждена';
}

function statusClass(proxy: ProxyDocumentView): string {
  if (proxy.isRevoked) return 'bg-rose-100 text-rose-800';
  if (!proxy.isActive) return 'bg-slate-200 text-slate-700';
  if (!proxy.isApproved) return 'bg-amber-100 text-amber-800';
  return 'bg-emerald-100 text-emerald-800';
}

export function ProxiesPage() {
  const list = useApi<PortalProxyList>('/portal/proxies');
  const [agentFullName, setAgentFullName] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [created, setCreated] = useState<ProxyDocumentView | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const issue = async (event: FormEvent) => {
    event.preventDefault();
    if (agentFullName.trim().length < 3 || !validUntil || !file) {
      setError('Укажите ФИО представителя, срок действия и приложите скан доверенности');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append('agentFullName', agentFullName.trim());
      form.append('validUntil', new Date(`${validUntil}T23:59:59`).toISOString());
      form.append('file', file);
      const proxy = await api<ProxyDocumentView>('/portal/proxies', { method: 'POST', body: form });
      setAgentFullName('');
      setValidUntil('');
      setFile(null);
      setCreated(proxy);
      setNotice('Доверенность создана. Скопируйте ссылку и отправьте её представителю.');
      list.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  /** Полный адрес с учётом базы GitHub Pages (/<repo-name>/). */
  const proxyUrl = (proxy: ProxyDocumentView) =>
    `${window.location.origin}${import.meta.env.BASE_URL}${proxy.link.replace(/^\//, '')}`;

  /** Clipboard API недоступен в незащищённом контексте — оставляем запасной способ. */
  const copyText = async (url: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        return true;
      }
    } catch {
      // Переходим к textarea + execCommand.
    }
    const input = document.createElement('textarea');
    input.value = url;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand('copy');
    input.remove();
    return copied;
  };

  const share = async (proxy: ProxyDocumentView) => {
    const url = proxyUrl(proxy);
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Голосование по доверенности',
          text: `Голосование по доверенности от ${proxy.principalName}`,
          url,
        });
        return;
      } catch {
        // Пользователь отменил системный диалог — fallback на копирование.
      }
    }
    setError(null);
    if (await copyText(url)) setNotice('Ссылка скопирована в буфер обмена.');
    else setError('Не удалось скопировать ссылку — откройте её в новой вкладке и скопируйте из адресной строки.');
  };

  const revoke = async (proxy: ProxyDocumentView) => {
    if (!window.confirm('Отозвать доверенность? Ссылка перестанет работать сразу.')) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/portal/proxies/${proxy.id}/revoke`, { method: 'PATCH' });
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

  const renderCard = (proxy: ProxyDocumentView) => (
    <div key={proxy.id} className="rounded-xl border border-slate-100 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-800">{proxy.agentFullName}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Места: {proxy.spotNumbers.join(', ') || '—'} · до {formatDate(proxy.validUntil)}
          </p>
        </div>
        <span className={`badge ${statusClass(proxy)}`}>{statusLabel(proxy)}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-500">
        <span className="rounded-lg bg-slate-50 px-2 py-1">Переходов: {proxy.accessCount}</span>
        <span className="rounded-lg bg-slate-50 px-2 py-1">
          {proxy.hasVoted ? 'Проголосовал' : 'Ожидает голосования'}
        </span>
        <span className="rounded-lg bg-slate-50 px-2 py-1">
          Скан: {proxy.isApproved ? 'подтверждён' : 'на проверке'}
        </span>
        {proxy.lastAccessedAt && (
          <span className="rounded-lg bg-slate-50 px-2 py-1">
            Последний визит: {formatDate(proxy.lastAccessedAt)}
          </span>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn !px-2.5 !py-1.5 text-[11px]" onClick={() => void share(proxy)}>
          <Icon name="copy" size={14} />
          Скопировать ссылку
        </button>
        <a
          href={proxyUrl(proxy)}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
        >
          <Icon name="proxy" size={14} />
          Открыть в новой вкладке
        </a>
        <button type="button" className="btn-secondary !px-2.5 !py-1.5 text-[11px]" onClick={() => void openScan(proxy)}>
          <Icon name="download" size={14} />
          Скан
        </button>
        {!proxy.isRevoked && (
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
      <PageHeader
        title="Доверенности на голосование"
        subtitle="Выдавайте доверенности внешним представителям — им не нужен аккаунт в кабинете"
      />
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorBox message={error} />}

      <form onSubmit={(event) => void issue(event)} className="card mb-4">
        <h2 className="text-base font-bold text-slate-900">Выдать доверенность</h2>
        <p className="mt-1 text-xs text-slate-500">
          После загрузки скана правление проверит его. Представитель сможет голосовать по ссылке
          сразу, до подтверждения скана.
        </p>
        <label className="label mt-3" htmlFor="proxy-agent-name">
          ФИО представителя
        </label>
        <input
          id="proxy-agent-name"
          className="input text-base"
          placeholder="Например, Иванов Иван Иванович"
          value={agentFullName}
          onChange={(event) => setAgentFullName(event.target.value)}
        />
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
          Создать ссылку
        </button>
      </form>

      {created && (
        <div className="card mb-4 border-brand-200 bg-brand-50">
          <p className="text-sm font-semibold text-brand-800">Ссылка для представителя</p>
          <p className="mt-1 break-all text-xs text-brand-700">
            {window.location.origin}{created.link}
          </p>
          <button type="button" className="btn mt-2 !px-3 !py-2 text-xs" onClick={() => void share(created)}>
            <Icon name="copy" size={14} />
            Скопировать / Поделиться
          </button>
        </div>
      )}

      <section className="card">
        <h2 className="text-base font-bold text-slate-900">Выданные доверенности</h2>
        {list.loading && <Loading />}
        {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
        {list.data?.items.length === 0 && (
          <p className="mt-2 text-sm text-slate-500">Выданных доверенностей пока нет.</p>
        )}
        <div className="mt-3 space-y-2">{list.data?.items.map(renderCard)}</div>
      </section>
      <p className="mt-3 text-[11px] text-slate-400">
        Всего переходов по вашим ссылкам: {formatNumber(list.data?.items.reduce((sum, p) => sum + p.accessCount, 0) ?? 0)}
      </p>
    </div>
  );
}
