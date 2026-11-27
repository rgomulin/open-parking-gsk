import { useState } from 'react';
import { Link } from 'react-router-dom';
import { VEHICLE_BLOCK_REASONS } from '@gsk/shared';
import type { VehicleAlertView } from '@gsk/shared';
import { EmptyState, ErrorBox, formatDate, Loading, PageHeader } from '../components/ui';
import { useApi } from '../hooks/useApi';

const reasonLabels: Record<string, string> = {
  BLOCK_EXIT: 'Перекрыл выезд',
  ALARM: 'Сработала сигнализация',
  WINDOW_LIGHTS: 'Открыто окно / горят фары',
  FREE_TEXT: 'Свободное обращение',
};

/** Обращения «Мешает выехать»: админ, председатель и правление видят все сообщения. */
export function AdminVehicleAlertsPage() {
  const [reason, setReason] = useState('ALL');
  const alerts = useApi<VehicleAlertView[]>(
    reason === 'ALL' ? '/admin/vehicle-alerts' : `/admin/vehicle-alerts?reason=${reason}`,
  );

  return (
    <div>
      <PageHeader
        title="Обращения по автомобилям"
        subtitle="Все сообщения «Мешает выехать» — свободные и по предустановленным причинам"
        action={
          <Link to="/admin" className="btn-secondary shrink-0 !px-3 !py-2 text-xs">
            ← Назад
          </Link>
        }
      />

      <div className="mb-4">
        <label className="label" htmlFor="filter-alert-reason">Причина</label>
        <select
          id="filter-alert-reason"
          className="input"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        >
          <option value="ALL">Все</option>
          {VEHICLE_BLOCK_REASONS.map((item) => (
            <option key={item} value={item}>{reasonLabels[item]}</option>
          ))}
        </select>
      </div>

      {alerts.loading && <Loading />}
      {alerts.error && <ErrorBox message={alerts.error} onRetry={alerts.reload} />}
      {alerts.data?.length === 0 && <EmptyState>Обращений пока нет.</EmptyState>}

      <div className="space-y-3">
        {alerts.data?.map((alert) => (
          <div key={alert.id} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-lg font-bold tracking-wide text-slate-900">{alert.plateNumber}</p>
                <p className="text-xs text-slate-500">
                  {reasonLabels[alert.reason] ?? alert.reason} · {formatDate(alert.createdAt)}
                </p>
              </div>
              {alert.replyRequested ? (
                <span className="badge bg-emerald-100 text-emerald-800">Есть обратная связь</span>
              ) : (
                <span className="badge bg-slate-100 text-slate-600">Без контакта</span>
              )}
            </div>
            {alert.message && <p className="mt-2 text-sm text-slate-700">{alert.message}</p>}
            <div className="mt-3 grid gap-1 text-xs text-slate-600">
              <p>
                <span className="font-semibold">Кто отправил: </span>
                {alert.fromUser.fullName}
                {alert.fromUser.phone ? ` · ${alert.fromUser.phone}` : ''}
                {alert.replyRequested && alert.senderName
                  ? ` · указал для связи: ${alert.senderName}${alert.senderPhone ? `, ${alert.senderPhone}` : ''}`
                  : ' · без запроса обратной связи'}
              </p>
              <p>
                <span className="font-semibold">Кому: </span>
                {alert.toUser.fullName}
                {alert.toUser.phone ? ` · ${alert.toUser.phone}` : ''}
                {` · ${alert.plateNumber}`}
              </p>
            </div>
            {alert.notificationBody && (
              <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                <span className="font-semibold">Отправленное уведомление: </span>
                {alert.notificationBody}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
