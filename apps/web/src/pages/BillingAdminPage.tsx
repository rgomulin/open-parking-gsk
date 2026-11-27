import { useState } from 'react';
import {
  kopecksToRubles,
  rublesToKopecks,
  type AdminInvoiceRow,
  type InvoiceGenerationResult,
  type StatementPreview,
  type TargetFundView,
} from '@gsk/shared';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import { AdminBackButton } from '../components/AdminBackButton';
import { Icon } from '../components/Icon';
import {
  ErrorBox,
  formatMoney,
  Loading,
  PageHeader,
  StatusBadge,
  SuccessNote,
} from '../components/ui';
import { useApi } from '../hooks/useApi';

export function BillingAdminPage() {
  const currentPeriod = new Date().toISOString().slice(0, 7);
  const [period, setPeriod] = useState(currentPeriod);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<InvoiceGenerationResult | null>(null);

  const invoices = useApi<AdminInvoiceRow[]>('/admin/invoices');
  const funds = useApi<TargetFundView[]>('/admin/billing/funds');

  // --- генерация ---
  const generate = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const generated = await api<InvoiceGenerationResult>('/admin/billing/invoices/generate', {
        method: 'POST',
        body: { period },
      });
      setResult(generated);
      setNotice(
        `Готово: создано ${generated.created}, обновлено ${generated.updated}, оплачено ${generated.skipped}.`,
      );
      invoices.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const changeStatus = async (invoice: AdminInvoiceRow, status: 'PAID' | 'UNPAID'): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/billing/invoices/${invoice.id}/status`, { method: 'PATCH', body: { status } });
      setNotice(`Статус квитанции за ${invoice.period} обновлён.`);
      invoices.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Начисления и квитанции"
        subtitle="Формирование взносов, сверка оплат и целевые сборы"
        action={
          <div className="flex shrink-0 items-center gap-2">
            <AdminBackButton />
            <Link to="/admin/finance" className="btn-secondary !px-3 !py-2 text-xs">
              Сводка
            </Link>
          </div>
        }
      />
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorBox message={error} />}

      <section className="card mb-4">
        <h2 className="text-base font-bold text-slate-900">Формирование начислений</h2>
        <p className="mt-1 text-xs text-slate-500">
          Взнос по тарифу и площади + электроэнергия по сданным показаниям. Оплаченные квитанции не меняются.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="sm:w-48">
            <label className="label" htmlFor="billing-period">Период (YYYY-MM)</label>
            <input
              id="billing-period"
              type="month"
              className="input text-base"
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
            />
          </div>
          <button type="button" className="btn w-full sm:w-auto" disabled={busy} onClick={() => void generate()}>
            <Icon name="invoice" size={16} />
            Сформировать начисления за месяц
          </button>
        </div>
        {result && (
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <span className="rounded-lg bg-slate-50 p-2">Создано: <b>{result.created}</b></span>
            <span className="rounded-lg bg-slate-50 p-2">Обновлено: <b>{result.updated}</b></span>
            <span className="rounded-lg bg-slate-50 p-2">Оплачено: <b>{result.skipped}</b></span>
            <span className="rounded-lg bg-slate-50 p-2">Без показаний: <b>{result.spotsWithoutReadings}</b></span>
          </div>
        )}
      </section>

      <StatementImport onError={setError} onNotice={setNotice} />

      <section className="card mb-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">Квитанции</h2>
          {invoices.loading && <Loading />}
        </div>
        {invoices.error && <ErrorBox message={invoices.error} onRetry={invoices.reload} />}
        <div className="mt-3 space-y-2">
          {invoices.data?.slice(0, 40).map((invoice) => (
            <div
              key={invoice.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800">
                  {invoice.period} · место №{invoice.spotNumber}
                </p>
                <p className="text-xs text-slate-500">
                  {invoice.ownerName} · {formatMoney(invoice.totalKopecks)} · э/э{' '}
                  {formatMoney(invoice.electricityKopecks)}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={invoice.status} />
                {invoice.status !== 'PAID' && (
                  <button
                    type="button"
                    className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
                    disabled={busy}
                    onClick={() => void changeStatus(invoice, 'PAID')}
                  >
                    Оплачено
                  </button>
                )}
                {invoice.status !== 'UNPAID' && (
                  <button
                    type="button"
                    className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
                    disabled={busy}
                    onClick={() => void changeStatus(invoice, 'UNPAID')}
                  >
                    Снять оплату
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <FundsAdmin funds={funds} onError={setError} onNotice={setNotice} />
    </div>
  );
}

function StatementImport({
  onError,
  onNotice,
}: {
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [preview, setPreview] = useState<StatementPreview | null>(null);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const loadFile = async (file: File): Promise<void> => {
    const buffer = await file.arrayBuffer();
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      text = new TextDecoder('windows-1251').decode(buffer);
    }
    setBusy(true);
    onError('');
    try {
      const result = await api<StatementPreview>('/admin/billing/statements/preview', {
        method: 'POST',
        body: { text },
      });
      setPreview(result);
      const initial: Record<string, string> = {};
      for (const match of result.matches) {
        if (match.candidates[0]) initial[match.payment.externalId] = match.candidates[0].invoice.id;
      }
      setSelected(initial);
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const apply = async (): Promise<void> => {
    const matches = (preview?.matches ?? [])
      .filter((match) => selected[match.payment.externalId])
      .filter((match) => !preview?.appliedExternalIds.includes(match.payment.externalId))
      .map((match) => ({ payment: match.payment, invoiceId: selected[match.payment.externalId] }));
    if (matches.length === 0) {
      onError('Выберите хотя бы один платёж с подходящей квитанцией');
      return;
    }
    setBusy(true);
    try {
      const result = await api<{ applied: number; skipped: number }>(
        '/admin/billing/statements/apply',
        { method: 'POST', body: { matches } },
      );
      onNotice(`Проведено платежей: ${result.applied}, пропущено: ${result.skipped}.`);
      setPreview(null);
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card mb-4">
      <h2 className="text-base font-bold text-slate-900">Импорт банковской выписки</h2>
      <p className="mt-1 text-xs text-slate-500">
        Файл 1С Клиент-Банк (1c_to_kl.txt, Windows-1251 или UTF-8). Платежи сопоставляются с
        квитанциями по номеру места, ФИО и сумме — проверьте выбор перед проведением.
      </p>
      <input
        type="file"
        accept=".txt,text/plain"
        className="input mt-3 text-xs"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void loadFile(file);
        }}
      />
      {busy && <Loading />}
      {preview && (
        <div className="mt-3 space-y-2">
          {preview.matches.length === 0 && (
            <p className="text-sm text-slate-500">Платежи в выписке не найдены.</p>
          )}
          {preview.matches.map((match) => {
            const applied = preview.appliedExternalIds.includes(match.payment.externalId);
            return (
              <div key={match.payment.externalId} className="rounded-xl border border-slate-100 p-3">
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <span className="font-semibold text-slate-800">
                    {formatMoney(match.payment.amountKopecks)} · {match.payment.date}
                  </span>
                  <span className="text-xs text-slate-500">{match.payment.payerName}</span>
                </div>
                <p className="mt-1 break-words text-[11px] text-slate-500">{match.payment.purpose}</p>
                <select
                  className="input mt-2 text-xs"
                  value={selected[match.payment.externalId] ?? ''}
                  disabled={applied || match.candidates.length === 0}
                  onChange={(event) =>
                    setSelected((current) => ({
                      ...current,
                      [match.payment.externalId]: event.target.value,
                    }))
                  }
                >
                  <option value="">Не проводить</option>
                  {match.candidates.map((candidate) => (
                    <option key={candidate.invoice.id} value={candidate.invoice.id}>
                      {candidate.invoice.period} · место {candidate.invoice.spotNumber} ·{' '}
                      {formatMoney(candidate.invoice.totalKopecks)} — {candidate.reason}
                    </option>
                  ))}
                </select>
                {applied && <p className="mt-1 text-[11px] text-emerald-700">Уже импортирован ранее.</p>}
              </div>
            );
          })}
          <button type="button" className="btn w-full sm:w-auto" disabled={busy} onClick={() => void apply()}>
            <Icon name="check" size={16} />
            Провести выбранные платежи
          </button>
        </div>
      )}
    </section>
  );
}

function FundsAdmin({
  funds,
  onError,
  onNotice,
}: {
  funds: ReturnType<typeof useApi<TargetFundView[]>>;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [goal, setGoal] = useState('');
  const [busy, setBusy] = useState(false);
  const [raisedDraft, setRaisedDraft] = useState<Record<string, string>>({});

  const create = async (): Promise<void> => {
    const goalKopecks = rublesToKopecks(goal);
    if (!title.trim() || goalKopecks == null || goalKopecks <= 0) {
      onError('Укажите название и целевую сумму больше нуля');
      return;
    }
    setBusy(true);
    try {
      await api('/admin/billing/funds', {
        method: 'POST',
        body: { title: title.trim(), description: description.trim() || null, goalKopecks },
      });
      setTitle('');
      setDescription('');
      setGoal('');
      onNotice('Целевой сбор создан.');
      funds.reload();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const updateRaised = async (fund: TargetFundView): Promise<void> => {
    const raisedKopecks = rublesToKopecks(raisedDraft[fund.id] ?? kopecksToRubles(fund.raisedKopecks));
    if (raisedKopecks == null) {
      onError('Укажите корректную собранную сумму');
      return;
    }
    setBusy(true);
    try {
      await api(`/admin/billing/funds/${fund.id}`, { method: 'PATCH', body: { raisedKopecks } });
      onNotice('Сумма сбора обновлена.');
      funds.reload();
    } catch (err) {
      onError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <h2 className="text-base font-bold text-slate-900">Целевые сборы</h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <input className="input text-base" placeholder="Название сбора" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="input text-base" placeholder="Цель, ₽" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} />
        <input className="input text-base" placeholder="Описание (необязательно)" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <button type="button" className="btn mt-2 w-full sm:w-auto" disabled={busy} onClick={() => void create()}>
        <Icon name="plus" size={16} />
        Создать сбор
      </button>

      <div className="mt-4 space-y-2">
        {funds.loading && <Loading />}
        {funds.error && <ErrorBox message={funds.error} onRetry={funds.reload} />}
        {funds.data?.map((fund) => (
          <div key={fund.id} className="rounded-xl border border-slate-100 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-800">{fund.title}</p>
              <span className="badge bg-brand-50 text-brand-700">{fund.progressPercent}%</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {formatMoney(fund.raisedKopecks)} из {formatMoney(fund.goalKopecks)}
            </p>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                className="input text-base"
                inputMode="decimal"
                aria-label={`Собрано по сбору ${fund.title}`}
                value={raisedDraft[fund.id] ?? kopecksToRubles(fund.raisedKopecks)}
                onChange={(event) =>
                  setRaisedDraft((current) => ({ ...current, [fund.id]: event.target.value }))
                }
              />
              <button
                type="button"
                className="btn-secondary shrink-0 text-xs"
                disabled={busy}
                onClick={() => void updateRaised(fund)}
              >
                Обновить собрано
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
