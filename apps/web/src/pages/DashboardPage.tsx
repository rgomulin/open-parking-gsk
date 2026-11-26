import { PersonType, UserRole } from '@gsk/shared';
import type { PortalSummary } from '@gsk/shared';
import { useAuth } from '../auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { ErrorBox, formatNumber, Loading, PageHeader } from '../components/ui';
import type { Spot } from '../types';

export function DashboardPage() {
  const { user } = useAuth();
  const summary = useApi<PortalSummary>('/portal/summary');
  const spots = useApi<Spot[]>('/portal/spots');

  const isAccountant = user?.role === UserRole.ACCOUNTANT;
  const personLabel =
    user?.personType === PersonType.MEMBER
      ? 'Вы — член ГСК'
      : user?.personType === PersonType.OWNER
        ? 'Вы — собственник без членства в ГСК'
        : 'Вы — сотрудник ГСК';
  const cards = [
    { label: 'Машино-мест', value: summary.data?.spots ?? '—', icon: 'home' },
    { label: 'Общая площадь', value: summary.data ? `${formatNumber(summary.data.totalAreaSqm)} м²` : '—', icon: 'meter' },
    { label: 'Счётчики', value: summary.data?.meters ?? '—', icon: 'meter' },
    { label: 'Квитанции к оплате', value: summary.data?.unpaidInvoices ?? '—', icon: 'invoice' },
    { label: 'Активные голосования', value: summary.data?.activePolls ?? '—', icon: 'poll' },
    { label: 'Открытые заявки', value: summary.data?.openTickets ?? '—', icon: 'ticket' },
  ];
  const visibleCards = isAccountant
    ? cards.filter((card) => !['Активные голосования', 'Открытые заявки'].includes(card.label))
    : cards;

  return (
    <div>
      <PageHeader
        title={`Здравствуйте, ${user?.fullName.split(' ')[0] ?? ''}!`}
        subtitle={isAccountant ? 'Бухгалтер ГСК' : personLabel}
      />

      {user?.personType === PersonType.OWNER && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Как собственник-нечлен вы участвуете в голосованиях по общему имуществу и смете.
          Назначение платежа в квитанции — «Плата за содержание общего имущества».
        </div>
      )}

      {summary.error && <ErrorBox message={summary.error} onRetry={summary.reload} />}
      {summary.loading && <Loading />}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {visibleCards.map((card) => (
          <div key={card.label} className="card">
            <p className="text-xs font-medium text-slate-500">{card.label}</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{card.value}</p>
          </div>
        ))}
      </div>

      <section className="mt-6">
        <h2 className="mb-3 text-lg font-bold">Мои машино-места</h2>
        {spots.loading && <Loading />}
        {spots.error && <ErrorBox message={spots.error} onRetry={spots.reload} />}
        {spots.data?.length === 0 && <p className="card text-sm text-slate-500">Мест не найдено.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {spots.data?.map((spot) => (
            <div key={spot.id} className="card flex items-center justify-between">
              <div>
                <p className="font-bold text-slate-900">№ {spot.number}</p>
                <p className="text-sm text-slate-500">Уровень {spot.level ?? '—'}</p>
              </div>
              <div className="text-right">
                <p className="text-lg font-semibold text-brand-700">
                  {formatNumber(spot.areaSqm)} м²
                </p>
                <p className="text-xs text-slate-400">площадь</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
