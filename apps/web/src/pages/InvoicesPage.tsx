import {
  ErrorBox,
  formatMoney,
  Loading,
  PageHeader,
  StatusBadge,
} from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { Invoice } from '../types';

export function InvoicesPage() {
  const { data, error, loading, reload } = useApi<Invoice[]>('/portal/invoices');

  return (
    <div>
      <PageHeader title="Взносы" subtitle="Квитанции и платежные реквизиты" />
      {loading && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data?.length === 0 && <p className="card text-sm text-slate-500">Квитанций пока нет.</p>}

      <div className="space-y-3">
        {data?.map((invoice) => (
          <div key={invoice.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900">Место № {invoice.spot.number}</p>
                <p className="text-sm text-slate-500">Период: {invoice.period}</p>
              </div>
              <StatusBadge status={invoice.status} />
            </div>
            <div className="mt-3 flex items-end justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">{invoice.purposeText}</p>
                <p className="text-2xl font-bold text-slate-900">
                  {formatMoney(invoice.totalKopecks)}
                </p>
              </div>
              <p className="text-right text-xs text-slate-400">
                взнос {formatMoney(invoice.baseFeeKopecks)}
                <br />электроэнергия {formatMoney(invoice.electricityKopecks)}
              </p>
            </div>
            {invoice.qrString && (
              <details className="mt-3 border-t border-slate-100 pt-3">
                <summary className="cursor-pointer text-xs font-semibold text-brand-700">
                  Реквизиты для оплаты (ГОСТ Р 56042-2014)
                </summary>
                <p className="mt-2 break-all rounded-lg bg-slate-50 p-2 font-mono text-[10px] text-slate-600">
                  {invoice.qrString}
                </p>
              </details>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
