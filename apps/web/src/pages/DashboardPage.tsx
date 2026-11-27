import { Link } from 'react-router-dom';
import { greetingName, UserRole } from '@gsk/shared';
import type { PortalSummary, PortalViolationView } from '@gsk/shared';
import { useAuth } from '../auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { Icon } from '../components/Icon';
import { ErrorBox, formatNumber, Loading, PageHeader } from '../components/ui';
import type { Spot } from '../types';

export function DashboardPage() {
  const { user } = useAuth();
  const summary = useApi<PortalSummary>('/portal/summary');
  const spots = useApi<Spot[]>('/portal/spots');
  // Охрана не участвует в портальном кабинете, поэтому баннер ей не нужен.
  const violations = useApi<PortalViolationView[]>(
    user && user.role !== UserRole.SECURITY ? '/portal/violations' : null,
  );

  const isAccountant = user?.role === UserRole.ACCOUNTANT;
  const personLabel = user?.isMember
    ? 'Вы — член ГСК'
    : user?.isOwnerNonMember
      ? 'Вы — собственник без членства в ГСК'
      : 'Вы — сотрудник ГСК (без машино-места)';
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
        title={`Здравствуйте, ${greetingName(user?.fullName)}!`}
        subtitle={isAccountant ? 'Бухгалтер ГСК' : personLabel}
      />

      {violations.data?.some((item) => item.status === 'WARNING_ACTIVE' || item.status === 'BLOCKED') && (
        <div className="mb-4 rounded-xl border-2 border-rose-300 bg-rose-50 p-4">
          <p className="text-sm font-bold text-rose-900">
            {violations.data.some((item) => item.isBlocked)
              ? 'Проезд приостановлен до устранения нарушения'
              : 'У вас есть предупреждение о нарушении'}
          </p>
          <p className="mt-1 text-xs text-rose-700">
            Проверьте фото, срок устранения и приложите фотоотчёт в разделе «Нарушения».
            Это не штраф и не денежное взыскание.
          </p>
          <Link
            to="/violations"
            className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-rose-600 px-4 py-3 text-sm font-bold text-white"
          >
            Открыть нарушения
          </Link>
        </div>
      )}

      {/* Экстренная связь доступна всем авторизованным, включая охрану. */}
      <div className="mb-5 rounded-2xl border-2 border-rose-200 bg-rose-50 p-4">
        <p className="text-sm font-bold text-rose-900">Мешает выехать или сработала сигнализация?</p>
        <p className="mt-1 text-xs text-rose-700">
          Сообщим владельцу по его госномеру, не раскрывая его данные. Ваши данные для обратной
          связи можете указать по желанию.
        </p>
        <Link
          to="/vehicles?notify=1"
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-4 text-base font-bold text-white shadow-sm active:bg-rose-700"
        >
          <Icon name="bell" size={22} />
          Мешает выехать / Сработала сигнализация / Сообщение водителю
        </Link>
      </div>

      {!user?.isMember && user?.isOwnerNonMember && (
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
