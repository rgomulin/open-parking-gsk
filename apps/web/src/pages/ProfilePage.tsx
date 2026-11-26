import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { ErrorBox, formatDate, Loading, PageHeader, RolePill } from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { AppNotification } from '../types';

export function ProfilePage() {
  const { user } = useAuth();
  const notifications = useApi<AppNotification[]>('/portal/notifications');

  const markRead = async (id: string) => {
    await api(`/portal/notifications/${id}/read`, { method: 'PATCH' });
    notifications.reload();
  };

  return (
    <div>
      <PageHeader title="Профиль и уведомления" subtitle="Личные данные и сообщения ГСК" />

      <div className="card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-lg font-bold">{user?.fullName}</p>
            <p className="text-sm text-slate-500">
              {user?.isMember
                ? 'Член ГСК'
                : user?.isOwnerNonMember
                  ? 'Собственник без членства'
                  : 'Сотрудник ГСК (без машино-места)'}
            </p>
            {user?.isStaff && <p className="text-xs text-slate-400">Работает в ГСК</p>}
          </div>
          {user && <RolePill role={user.role} />}
        </div>
        <dl className="mt-4 grid gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-slate-500">Телефон</dt>
            <dd className="font-medium">{user?.phone ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Email</dt>
            <dd className="font-medium">{user?.email ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Реквизиты ЕГРН</dt>
            <dd className="font-medium">
              {user?.egrnDetails ?? 'Не заполнены — статус подтверждается реестром ГСК'}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500">Согласие на обработку ПДн</dt>
            <dd className="font-medium">
              {user?.pdnConsentAt ? formatDate(user.pdnConsentAt) : 'Не дано'}
            </dd>
          </div>
        </dl>
      </div>

      <section className="mt-6">
        <h2 className="mb-3 text-lg font-bold">Уведомления</h2>
        {notifications.loading && <Loading />}
        {notifications.error && <ErrorBox message={notifications.error} onRetry={notifications.reload} />}
        {notifications.data?.length === 0 && (
          <p className="card text-sm text-slate-500">Уведомлений нет.</p>
        )}
        <div className="space-y-2">
          {notifications.data?.map((item) => (
            <div
              key={item.id}
              className={`card flex items-start justify-between gap-3 ${
                item.isRead ? 'opacity-70' : 'border-brand-200'
              }`}
            >
              <div>
                <p className="font-semibold text-slate-900">{item.title}</p>
                <p className="mt-1 text-sm text-slate-600">{item.body}</p>
                <p className="mt-2 text-xs text-slate-400">{formatDate(item.createdAt)}</p>
              </div>
              {!item.isRead && (
                <button
                  type="button"
                  className="btn-secondary shrink-0 !px-3 !py-1.5 text-xs"
                  onClick={() => void markRead(item.id)}
                >
                  Прочитано
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
