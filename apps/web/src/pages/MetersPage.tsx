import { ErrorBox, formatNumber, Loading, PageHeader } from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { Meter } from '../types';

export function MetersPage() {
  const { data, error, loading, reload } = useApi<Meter[]>('/portal/meters');

  return (
    <div>
      <PageHeader title="Счётчики" subtitle="Последние показания по вашим машино-местам" />
      {loading && <Loading />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data?.length === 0 && <p className="card text-sm text-slate-500">Счётчики не найдены.</p>}

      <div className="space-y-3">
        {data?.map((meter) => {
          const last = meter.readings[0];
          return (
            <div key={meter.id} className="card">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900">Место № {meter.spot.number}</p>
                  <p className="text-xs text-slate-500">Заводской номер: {meter.serialNumber}</p>
                </div>
                <span className="badge bg-slate-100 text-slate-600">
                  {meter.isTwoTariff ? 'Двухтарифный' : 'Однотарифный'}
                </span>
              </div>
              {last ? (
                <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                  <div>
                    <p className="text-xs text-slate-500">Период</p>
                    <p className="font-semibold">{last.period}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Показание Т1</p>
                    <p className="font-semibold">{formatNumber(last.valueT1)} кВт·ч</p>
                  </div>
                  {last.valueT2 !== null && (
                    <div>
                      <p className="text-xs text-slate-500">Показание Т2</p>
                      <p className="font-semibold">{formatNumber(last.valueT2)} кВт·ч</p>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-400">Показаний пока нет</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
