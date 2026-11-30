import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import { APP_NAME, DEMO_FULL_MODE, DEMO_MODE } from '../api/demo/flag';
import { useAuth } from '../auth/AuthContext';
import { ErrorBox, formatDate, Loading, PageHeader, RolePill, SuccessNote } from '../components/ui';
import { useApi } from '../hooks/useApi';
import type { AppNotification, MaxBindingStatus, NotificationPreferenceView } from '../types';
import { NOTIFICATIONS_READ_EVENT, PREFERENCES_SAVED_EVENT } from '../utils/notificationEvents';
import { urlBase64ToUint8Array } from '../utils/webPush';

const PREFERENCE_FLAGS = [
  { key: 'remindMeters', label: 'Напоминания о передаче показаний счётчиков', group: 'events' },
  { key: 'remindInvoices', label: 'Новые квитанции', group: 'events' },
  { key: 'remindPolls', label: 'Скорое завершение голосований', group: 'events' },
  { key: 'notifyTickets', label: 'Изменение статуса заявок', group: 'events' },
  { key: 'notifyVehicleBlock', label: 'Сообщения по вашему авто', group: 'events' },
  { key: 'notifyViolations', label: 'Нарушения и предупреждения', group: 'events' },
  { key: 'notifyProxy', label: 'Доверенности', group: 'events' },
  { key: 'channelInApp', label: 'Личный кабинет (колокольчик)', group: 'channels' },
  { key: 'channelMax', label: 'Чат-бот MAX', group: 'channels' },
  { key: 'channelWebPush', label: 'Web Push на это устройство', group: 'channels' },
] as const;

type PreferenceKey = (typeof PREFERENCE_FLAGS)[number]['key'];
type PreferenceDraft = Record<PreferenceKey, boolean>;

const DEFAULT_PREFERENCES: PreferenceDraft = {
  remindMeters: true,
  remindInvoices: true,
  remindPolls: true,
  notifyTickets: true,
  notifyVehicleBlock: true,
  notifyViolations: true,
  notifyProxy: true,
  channelInApp: true,
  channelMax: true,
  channelWebPush: true,
};

// Username появится после регистрации ГСК в MAX; до тех пор — только пояснение.
const MAX_BOT_USERNAME = '';
const DEMO_CHANNELS = DEMO_MODE || DEMO_FULL_MODE;
const DEMO_MAX_KEY = 'gsk_demo_max_bound';

function readDemoMaxBound(): boolean {
  try {
    return localStorage.getItem(DEMO_MAX_KEY) === 'true';
  } catch {
    return false;
  }
}

function readChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_READ_EVENT));
}

export function ProfilePage() {
  const { user } = useAuth();
  const notifications = useApi<AppNotification[]>('/portal/notifications');
  const preferences = useApi<NotificationPreferenceView>('/portal/notifications/preferences');
  const maxStatus = useApi<MaxBindingStatus>('/portal/notifications/max');
  const vapid = useApi<{ publicKey: string }>('/portal/notifications/push/vapid-public-key');

  const [tab, setTab] = useState<'notifications' | 'settings'>('notifications');
  const [draft, setDraft] = useState<PreferenceDraft>(DEFAULT_PREFERENCES);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [bindCode, setBindCode] = useState('');
  const [maxBusy, setMaxBusy] = useState(false);
  const [maxError, setMaxError] = useState<string | null>(null);
  const [demoMaxBound, setDemoMaxBound] = useState(readDemoMaxBound);
  const maxBound = DEMO_CHANNELS ? demoMaxBound : Boolean(maxStatus.data?.isBound);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);

  useEffect(() => {
    if (!preferences.data) return;
    const next = { ...DEFAULT_PREFERENCES };
    for (const flag of PREFERENCE_FLAGS) next[flag.key] = preferences.data[flag.key];
    setDraft(next);
  }, [preferences.data]);

  useEffect(() => {
    if (DEMO_CHANNELS || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
    navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => setPushEnabled(Boolean(subscription)))
      .catch(() => setPushEnabled(false));
  }, []);

  const markRead = async (id: string) => {
    await api(`/portal/notifications/${id}/read`, { method: 'PATCH' });
    notifications.reload();
    readChanged();
  };

  const readAll = async () => {
    await api('/portal/notifications/read-all', { method: 'POST' });
    notifications.reload();
    readChanged();
  };

  const simulate = async () => {
    // Статическое демо создаёт уведомление локально, full-demo — через API в БД и SSE.
    const path = DEMO_FULL_MODE
      ? '/demo/notifications/emulate'
      : '/portal/notifications/simulate';
    await api(path, {
      method: 'POST',
      ...(DEMO_FULL_MODE ? { body: { type: 'METER_REMINDER' } } : {}),
    });
    notifications.reload();
  };

  const savePreferences = async () => {
    setSaveState('saving');
    setSaveError(null);
    try {
      await api('/portal/notifications/preferences', { method: 'PATCH', body: draft });
      preferences.reload();
      window.dispatchEvent(new Event(PREFERENCES_SAVED_EVENT));
      setSaveState('saved');
    } catch (error) {
      setSaveState('error');
      setSaveError(errorMessage(error));
    }
  };

  const bindMax = async () => {
    if (!bindCode.trim()) {
      setMaxError('Введите код из чата с ботом.');
      return;
    }
    setMaxBusy(true);
    setMaxError(null);
    try {
      if (DEMO_CHANNELS) {
        setDemoMaxBound(true);
        localStorage.setItem(DEMO_MAX_KEY, 'true');
        return;
      }
      await api('/portal/notifications/max/bind', { method: 'POST', body: { code: bindCode.trim() } });
      maxStatus.reload();
      setBindCode('');
    } catch (error) {
      setMaxError(errorMessage(error));
    } finally {
      setMaxBusy(false);
    }
  };

  const unbindMax = async () => {
    setMaxBusy(true);
    setMaxError(null);
    try {
      if (DEMO_CHANNELS) {
        setDemoMaxBound(false);
        localStorage.removeItem(DEMO_MAX_KEY);
        return;
      }
      await api('/portal/notifications/max', { method: 'DELETE' });
      maxStatus.reload();
    } catch (error) {
      setMaxError(errorMessage(error));
    } finally {
      setMaxBusy(false);
    }
  };

  const enablePush = async () => {
    setPushBusy(true);
    setPushError(null);
    try {
      if (DEMO_CHANNELS) {
        // В демо браузерный push не нужен: подписка сохраняется локально/в демо-БД.
        await api('/portal/notifications/push/subscribe', {
          method: 'POST',
          body: {
            endpoint: `demo://push/${Date.now()}`,
            keys: { p256dh: 'demo', auth: 'demo' },
          },
        });
        setPushEnabled(true);
        return;
      }
      if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('Браузер не поддерживает Web Push.');
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        throw new Error('Разрешение на уведомления не получено.');
      }
      if (!vapid.data?.publicKey) throw new Error('Публичный VAPID-ключ ещё не загрузился.');
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.data.publicKey),
      });
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('Подписка Web Push не содержит ключей.');
      }
      await api('/portal/notifications/push/subscribe', {
        method: 'POST',
        body: { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } },
      });
      setPushEnabled(true);
    } catch (error) {
      setPushError(errorMessage(error));
    } finally {
      setPushBusy(false);
    }
  };

  const disablePush = async () => {
    setPushBusy(true);
    setPushError(null);
    try {
      if (DEMO_CHANNELS) {
        await api('/portal/notifications/push/unsubscribe', {
          method: 'DELETE',
          body: { endpoint: 'demo://push' },
        });
        setPushEnabled(false);
        return;
      }
      if ('serviceWorker' in navigator && 'PushManager' in window) {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          await api('/portal/notifications/push/unsubscribe', {
            method: 'DELETE',
            body: { endpoint: subscription.endpoint },
          });
          await subscription.unsubscribe();
        }
      }
      setPushEnabled(false);
    } catch (error) {
      setPushError(errorMessage(error));
    } finally {
      setPushBusy(false);
    }
  };

  const renderToggle = (flag: (typeof PREFERENCE_FLAGS)[number]) => (
    <label key={flag.key} className="flex items-start gap-3 rounded-xl border border-slate-100 px-3 py-2.5">
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 accent-brand-600"
        checked={draft[flag.key]}
        onChange={(event) => setDraft((current) => ({ ...current, [flag.key]: event.target.checked }))}
      />
      <span className="text-sm text-slate-700">{flag.label}</span>
    </label>
  );

  return (
    <div>
      <PageHeader title="Профиль и уведомления" subtitle="Личные данные, сообщения и каналы связи" />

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

      <div className="mt-6 flex gap-2 border-b border-slate-200" role="tablist" aria-label="Разделы профиля">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'notifications'}
          onClick={() => setTab('notifications')}
          className={`border-b-2 px-3 py-2 text-sm font-semibold ${
            tab === 'notifications'
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Уведомления
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'settings'}
          onClick={() => setTab('settings')}
          className={`border-b-2 px-3 py-2 text-sm font-semibold ${
            tab === 'settings'
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          Настройки
        </button>
      </div>

      {tab === 'notifications' ? (
        <section className="mt-5" role="tabpanel">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Уведомления</h2>
            <div className="flex gap-2">
              {DEMO_CHANNELS && (
                <button
                  type="button"
                  className="btn-secondary !px-3 !py-1.5 text-xs"
                  onClick={() => void simulate()}
                >
                  Показать в чате MAX (демо)
                </button>
              )}
              <button
                type="button"
                className="btn-secondary !px-3 !py-1.5 text-xs"
                onClick={() => void readAll()}
              >
                Прочитать все
              </button>
            </div>
          </div>
          {notifications.loading && <Loading />}
          {notifications.error && <ErrorBox message={notifications.error} onRetry={notifications.reload} />}
          {notifications.data?.length === 0 && <p className="card text-sm text-slate-500">Уведомлений нет.</p>}
          <div className="space-y-2">
            {notifications.data?.map((item) => (
              <div
                key={item.id}
                className={`card flex items-start justify-between gap-3 ${
                  item.isRead ? 'opacity-70' : 'border-brand-200'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{item.title}</p>
                  <p className="mt-1 text-sm text-slate-600">{item.body}</p>
                  <p className="mt-2 text-xs text-slate-400">{formatDate(item.createdAt)}</p>
                  {item.link && (
                    <Link
                      to={item.link}
                      className="mt-2 inline-block text-xs font-semibold text-brand-700 underline"
                    >
                      Открыть раздел
                    </Link>
                  )}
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
          <p className="mt-4 text-xs text-slate-500">
            Счётчик «колокольчика» обновляется автоматически. Если канал «Личный кабинет» выключен,
            уведомления приходят только в выбранные каналы.
          </p>
        </section>
      ) : (
        <section className="mt-5 space-y-4" role="tabpanel">
          {saveState === 'saved' && <SuccessNote>Настройки сохранены.</SuccessNote>}
          {saveState === 'error' && <ErrorBox message={saveError ?? 'Не удалось сохранить настройки.'} />}

          <div className="card">
            <h2 className="text-lg font-bold">Типы событий</h2>
            <p className="mt-1 text-xs text-slate-500">
              Отключённое событие не попадает ни в один канал.
            </p>
            {preferences.loading && <Loading />}
            {preferences.error && <ErrorBox message={preferences.error} onRetry={preferences.reload} />}
            {!preferences.loading && !preferences.error && (
              <div className="mt-3 grid gap-2">
                {PREFERENCE_FLAGS.filter((flag) => flag.group === 'events').map(renderToggle)}
              </div>
            )}
          </div>

          <div className="card">
            <h2 className="text-lg font-bold">Каналы доставки</h2>
            <p className="mt-1 text-xs text-slate-500">
              Каналы необязательны: приложение работает и без MAX, и без Web Push.
              {DEMO_CHANNELS && ' В демо эти два канала эмулируются: настоящие сообщения и push не отправляются.'}
            </p>
            <div className="mt-3 grid gap-2">
              {PREFERENCE_FLAGS.filter((flag) => flag.group === 'channels').map(renderToggle)}
            </div>
            <button
              type="button"
              className="btn mt-4"
              disabled={saveState === 'saving' || preferences.loading}
              onClick={() => void savePreferences()}
            >
              {saveState === 'saving' ? 'Сохраняем…' : 'Сохранить настройки'}
            </button>
          </div>

          <div className="card">
            <h2 className="text-lg font-bold">Чат-бот MAX</h2>
            <p className="mt-1 text-sm text-slate-600">
              Статус: <strong>{maxBound ? 'привязан' : 'не привязан'}</strong>
              {DEMO_CHANNELS && ' (демо)'}
            </p>
            {maxStatus.error && !DEMO_CHANNELS && (
              <ErrorBox message={maxStatus.error} onRetry={maxStatus.reload} />
            )}
            {DEMO_CHANNELS ? (
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-secondary !py-2 text-xs"
                  disabled={maxBusy}
                  onClick={() => void bindMax()}
                >
                  {maxBound ? 'Привязано (демо)' : 'Привязать (демо)'}
                </button>
                {maxBound && (
                  <button
                    type="button"
                    className="btn-secondary !py-2 text-xs"
                    disabled={maxBusy}
                    onClick={() => void unbindMax()}
                  >
                    Отвязать
                  </button>
                )}
              </div>
            ) : (
              <>
                {MAX_BOT_USERNAME ? (
                  <a
                    href={`https://max.ru/${MAX_BOT_USERNAME}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block text-sm font-semibold text-brand-700 underline"
                  >
                    Открыть бота {APP_NAME}
                  </a>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">
                    Ссылка на бота появится после регистрации ГСК в MAX. Отправьте боту команду{' '}
                    <code>/start &lt;код&gt;</code>, затем введите код ниже.
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    value={bindCode}
                    onChange={(event) => setBindCode(event.target.value)}
                    placeholder="Код из чата с ботом"
                    aria-label="Код привязки MAX"
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    className="btn-secondary !py-2 text-xs"
                    disabled={maxBusy}
                    onClick={() => void bindMax()}
                  >
                    Привязать MAX
                  </button>
                  {maxStatus.data?.isBound && (
                    <button
                      type="button"
                      className="btn-secondary !py-2 text-xs"
                      disabled={maxBusy}
                      onClick={() => void unbindMax()}
                    >
                      Отвязать
                    </button>
                  )}
                </div>
              </>
            )}
            {maxError && <ErrorBox message={maxError} />}
            <p className="mt-3 text-xs text-slate-500">
              В демо привязка имитируется локально: реальный бот, токен и webhook не используются,
              сообщение показывается HTML/CSS-моком чата.
            </p>
          </div>

          <div className="card">
            <h2 className="text-lg font-bold">Web Push</h2>
            <p className="mt-1 text-sm text-slate-600">
              Статус: <strong>{pushEnabled ? 'подписка активна' : 'подписки нет'}</strong>
            </p>
            {vapid.error && !DEMO_CHANNELS && (
              <ErrorBox message={vapid.error} onRetry={vapid.reload} />
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {!pushEnabled ? (
                <button
                  type="button"
                  className="btn-secondary !py-2 text-xs"
                  disabled={pushBusy || (!DEMO_CHANNELS && vapid.loading)}
                  onClick={() => void enablePush()}
                >
                  {pushBusy ? 'Подключаем…' : 'Разрешить уведомления'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-secondary !py-2 text-xs"
                  disabled={pushBusy}
                  onClick={() => void disablePush()}
                >
                  Отключить уведомления
                </button>
              )}
            </div>
            {pushError && <ErrorBox message={pushError} />}
            <p className="mt-3 text-xs text-slate-500">
              В демо реальные браузерные уведомления не отправляются: подписка сохраняется только
              локально, а текст приходит в моке чата. Приватный VAPID-ключ хранится только на бэкенде.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
