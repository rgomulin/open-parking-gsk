import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import type { AdminInvoiceRow, AdminInvoiceSummary } from '@gsk/shared';
import { useAuth } from '../auth/AuthContext';
import { AdminBackButton } from '../components/AdminBackButton';
import {
  ErrorBox,
  formatDate,
  formatMoney,
  Loading,
  PageHeader,
  StatusBadge,
} from '../components/ui';
import { useApi } from '../hooks/useApi';

/** Платежи и начисления — только администратор и бухгалтер. */
export function FinancePage() {
  const { user } = useAuth();
  const summary = useApi<AdminInvoiceSummary>('/admin/invoices/summary');
  const invoices = useApi<AdminInvoiceRow[]>('/admin/invoices');
  const [period, setPeriod] = useState('ALL');

  const periods = [...new Set(invoices.data?.map((invoice) => invoice.period) ?? [])].sort(
    (a, b) => b.localeCompare(a),
  );
  const rows =
    period === 'ALL'
      ? invoices.data ?? []
      : (invoices.data ?? []).filter((invoice) => invoice.period === period);

  return (
    <div>
      <PageHeader
        title="Начисления и платежи"
        subtitle={`Все квитанции ГСК · ${user?.fullName ?? ''}`}
        action={<AdminBackButton />}
      />

      <nav className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
        <NavLink
          to="/admin"
          className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600"
        >
          Обзор панели
        </NavLink>
        <NavLink
          to="/admin/meters"
          className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600"
        >
          Показания счётчиков
        </NavLink>
        <NavLink
          to="/admin/finance"
          className="shrink-0 rounded-xl bg-brand-600 px-3 py-2 text-sm font-semibold text-white"
        >
          Начисления и платежи
        </NavLink>
      </nav>

      {summary.error && <ErrorBox message={summary.error} onRetry={summary.reload} />}
      {summary.loading && <Loading />}
      {summary.data && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="card">
            <p className="text-xs text-slate-500">Начислено</p>
            <p className="mt-1 text-lg font-bold text-slate-900">
              {formatMoney(summary.data.totalKopecks)}
            </p>
          </div>
          <div className="card">
            <p className="text-xs text-slate-500">Оплачено</p>
            <p className="mt-1 text-lg font-bold text-emerald-700">
              {formatMoney(summary.data.paidKopecks)}
            </p>
          </div>
          <div className="card">
            <p className="text-xs text-slate-500">К оплате</p>
            <p className="mt-1 text-lg font-bold text-amber-700">
              {formatMoney(summary.data.unpaidKopecks)}
            </p>
          </div>
          <div className="card">
            <p className="text-xs text-slate-500">Квитанций</p>
            <p className="mt-1 text-lg font-bold text-slate-900">
              {summary.data.paidCount} / {summary.data.count}
            </p>
          </div>
        </div>
      )}

      <section className="card mb-4">
        <label className="label" htmlFor="finance-period">Период</label>
        <select
          id="finance-period"
          className="input text-base"
          value={period}
          onChange={(event) => setPeriod(event.target.value)}
        >
          <option value="ALL">Все периоды</option>
          {periods.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
      </section>

      {invoices.error && <ErrorBox message={invoices.error} onRetry={invoices.reload} />}
      {invoices.loading && <Loading />}
      {rows.length === 0 && !invoices.loading && (
        <p className="card text-sm text-slate-500">Квитанций нет.</p>
      )}

      <div className="space-y-3">
        {rows.map((invoice) => (
          <section key={invoice.id} className="card">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-slate-900">
                  Место № {invoice.spotNumber} · {invoice.period}
                </p>
                <p className="truncate text-xs text-slate-500">{invoice.ownerName}</p>
                <p className="mt-1 text-xs text-slate-400">{invoice.purposeText}</p>
              </div>
              <StatusBadge status={invoice.status} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
              <div>
                <p className="text-xs text-slate-500">Взнос</p>
                <p className="font-semibold">{formatMoney(invoice.baseFeeKopecks)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Электроэнергия</p>
                <p className="font-semibold">{formatMoney(invoice.electricityKopecks)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Целевой взнос</p>
                <p className="font-semibold">{formatMoney(invoice.targetFeeKopecks)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Итого</p>
                <p className="font-semibold text-brand-700">
                  {formatMoney(invoice.totalKopecks)}
                </p>
              </div>
            </div>
            {invoice.paidAt && (
              <p className="mt-2 text-xs text-emerald-700">
                Оплачена: {formatDate(invoice.paidAt)}
              </p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
