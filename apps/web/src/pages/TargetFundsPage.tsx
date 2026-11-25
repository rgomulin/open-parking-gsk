import { useState } from 'react';
import { buildPaymentQR, rublesToKopecks } from '@gsk/shared';
import type { TargetFundView } from '@gsk/shared';
import { PaymentQrBlock } from '../components/PaymentQrBlock';
import { Icon } from '../components/Icon';
import { EmptyState, ErrorBox, formatMoney, Loading, PageHeader } from '../components/ui';
import { useApi } from '../hooks/useApi';

export function TargetFundsPage() {
  const { data, error, loading, reload } = useApi<TargetFundView[]>('/portal/billing/funds');
  const [active, setActive] = useState<TargetFundView | null>(null);
  const [amount, setAmount] = useState('');

  const openQr = (fund: TargetFundView): void => {
    setActive(fund);
    setAmount(
      (
        Math.max(0, fund.goalKopecks - fund.raisedKopecks) / 100 || 1000
      ).toFixed(2),
    );
  };

  const amountKopecks = rublesToKopecks(amount) ?? 0;
  const qrString =
    active?.requisites && amountKopecks > 0
      ? buildPaymentQR(active.requisites, {
          purpose: `Целевой взнос «${active.title}»`,
          amountKopecks,
        })
      : null;

  return (
    <div>
      <PageHeader title="Целевые сборы" subtitle="Добровольные взносы на общие нужды ГСК" />
      {loading && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data?.length === 0 && <EmptyState>Активных целевых сборов пока нет.</EmptyState>}

      <div className="space-y-3">
        {data?.map((fund) => (
          <div key={fund.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-slate-900">{fund.title}</p>
                {fund.description && <p className="mt-1 text-sm text-slate-500">{fund.description}</p>}
              </div>
              <span className="badge bg-brand-50 text-brand-700">{fund.progressPercent}%</span>
            </div>

            <div
              className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={fund.progressPercent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-brand-600 transition-all"
                style={{ width: `${fund.progressPercent}%` }}
              />
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2 text-xs text-slate-500">
              <span>Собрано {formatMoney(fund.raisedKopecks)}</span>
              <span>Цель {formatMoney(fund.goalKopecks)}</span>
            </div>
            <button
              type="button"
              className="btn-secondary mt-4 w-full sm:w-auto"
              onClick={() => openQr(fund)}
            >
              <Icon name="target" size={16} />
              Перевести взнос
            </button>
          </div>
        ))}
      </div>

      {active && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/60 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label={`QR для сбора ${active.title}`}
          onClick={() => setActive(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="font-bold text-slate-900">{active.title}</p>
                <p className="text-xs text-slate-500">Перевод по реквизитам ГСК</p>
              </div>
              <button
                type="button"
                aria-label="Закрыть"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                onClick={() => setActive(null)}
              >
                <Icon name="close" size={20} />
              </button>
            </div>
            <label className="label" htmlFor="fund-amount">
              Сумма взноса, ₽
            </label>
            <input
              id="fund-amount"
              className="input text-base"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            {qrString ? (
              <PaymentQrBlock
                qrString={qrString}
                requisites={active.requisites}
                caption="Реквизиты целевого взноса (ГОСТ Р 56042-2014)"
              />
            ) : (
              <p className="mt-4 text-sm text-rose-600">Укажите корректную сумму (например, 1500.50).</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
