import { useState } from 'react';
import type { PortalInvoiceView } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { PaymentQrBlock } from '../components/PaymentQrBlock';
import {
  ErrorBox,
  formatMoney,
  formatNumber,
  Loading,
  PageHeader,
  StatusBadge,
  SuccessNote,
} from '../components/ui';
import { Icon } from '../components/Icon';
import { useApi } from '../hooks/useApi';
import { downloadInvoicePdf } from '../utils/invoicePdf';

export function InvoicesPage() {
  const { data, error, loading, reload } = useApi<PortalInvoiceView[]>('/portal/billing/invoices');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const markPaid = async (invoice: PortalInvoiceView): Promise<void> => {
    setBusyId(invoice.id);
    setNotice(null);
    setActionError(null);
    try {
      await api(`/portal/billing/invoices/${invoice.id}/mark-paid`, { method: 'POST' });
      setNotice(
        `Квитанция за ${invoice.period} отправлена на проверку. Бухгалтер и председатель уведомлены.`,
      );
      reload();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const download = async (invoice: PortalInvoiceView): Promise<void> => {
    setBusyId(invoice.id);
    setActionError(null);
    try {
      await downloadInvoicePdf(invoice);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader title="Квитанции" subtitle="Начисления, оплата и платёжные реквизиты" />
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {actionError && <ErrorBox message={actionError} />}
      {loading && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data?.length === 0 && <p className="card text-sm text-slate-500">Квитанций пока нет.</p>}

      <div className="space-y-3">
        {data?.map((invoice) => (
          <div key={invoice.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-900">Место № {invoice.spotNumber}</p>
                <p className="text-sm text-slate-500">Период: {invoice.period}</p>
              </div>
              <StatusBadge status={invoice.status} />
            </div>

            <p className="mt-3 text-xs text-slate-500">{invoice.purposeText}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {formatMoney(invoice.totalKopecks)}
            </p>

            <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-slate-500">Взнос</p>
                <p className="text-sm font-semibold text-slate-800">
                  {formatMoney(invoice.baseFeeKopecks)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Электроэнергия</p>
                <p className="text-sm font-semibold text-slate-800">
                  {formatMoney(invoice.electricityKopecks)}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-[11px] text-slate-500">Расход, кВт·ч</p>
                <p className="text-sm font-semibold text-slate-800">
                  {invoice.consumption.hasReadings
                    ? `Т1 ${formatNumber(invoice.consumption.consumptionT1)} · Т2 ${formatNumber(invoice.consumption.consumptionT2)}`
                    : 'Нет показаний'}
                </p>
              </div>
            </div>

            {invoice.status === 'UNPAID' || invoice.status === 'OVERDUE' ? (
              invoice.qrString && (
                <>
                  <PaymentQrBlock
                    qrString={invoice.qrString}
                    requisites={invoice.requisites}
                  />
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      className="btn w-full sm:w-auto"
                      disabled={busyId === invoice.id}
                      onClick={() => void markPaid(invoice)}
                    >
                      <Icon name="check" size={16} />
                      Я оплатил
                    </button>
                    <button
                      type="button"
                      className="btn-secondary w-full sm:w-auto"
                      disabled={busyId === invoice.id}
                      onClick={() => void download(invoice)}
                    >
                      <Icon name="download" size={16} />
                      Скачать PDF-квитанцию
                    </button>
                  </div>
                </>
              )
            ) : (
              <p className="mt-3 text-xs text-slate-500">
                {invoice.status === 'VERIFYING'
                  ? 'Оплата отправлена на проверку правлением.'
                  : 'Квитанция оплачена.'}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
