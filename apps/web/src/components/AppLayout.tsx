import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ADMIN_PANEL_ROLES, BOARD_MEETING_ROLES, UserRole, type UserRole as Role } from '@gsk/shared';
import { APP_NAME, DEMO_FULL_MODE, DEMO_MODE } from '../api/demo/flag';
import { useAuth } from '../auth/AuthContext';
import { ConsentModal } from './ConsentModal';
import { Icon } from './Icon';
import { LegalLinks } from './LegalLinks';
import { MaxChatMock } from './MaxChatMock';
import { RolePill } from './ui';
import { useApi } from '../hooks/useApi';
import { useNotificationStream } from '../hooks/useNotificationStream';
import type { NotificationPreferenceView, Spot } from '../types';
import {
  maxChatTextFor,
  NOTIFICATIONS_READ_EVENT,
  PREFERENCES_SAVED_EVENT,
} from '../utils/notificationEvents';

interface Tab {
  to: string;
  label: string;
  icon: string;
  end: boolean;
  badge?: number;
}

const tabs: Tab[] = [
  { to: '/', label: 'Главная', icon: 'home', end: true },
  { to: '/meters', label: 'Счётчики', icon: 'meter', end: false },
  { to: '/invoices', label: 'Квитанции', icon: 'invoice', end: false },
  { to: '/funds', label: 'Целевые сборы', icon: 'target', end: false },
  { to: '/polls', label: 'Голосования', icon: 'poll', end: false },
  { to: '/documents', label: 'Документы', icon: 'file', end: false },
  { to: '/proxies', label: 'Доверенности', icon: 'proxy', end: false },
  { to: '/tickets', label: 'Заявки', icon: 'ticket', end: false },
  { to: '/violations', label: 'Нарушения', icon: 'violation', end: false },
  { to: '/ads', label: 'Объявления', icon: 'board', end: false },
  { to: '/security', label: 'Охрана', icon: 'shield', end: false },
  { to: '/vehicles', label: 'Авто', icon: 'car', end: false },
  { to: '/profile', label: 'Профиль', icon: 'profile', end: false },
];

export function AppLayout() {
  const { user, ready, logout } = useAuth();
  const location = useLocation();
  const meetingsAvailable = Boolean(
    user?.pdnConsentAt && BOARD_MEETING_ROLES.includes(user.role as Role),
  );
  const pending = useApi<{ count: number }>(
    meetingsAvailable ? '/board-meetings/pending-count' : null,
  );
  // Бухгалтер видит вкладки пайщика только при наличии своего машино-места.
  const accountantSpots = useApi<Spot[]>(
    user?.role === UserRole.ACCOUNTANT ? '/portal/spots' : null,
  );
  const consentReady = Boolean(user?.pdnConsentAt);
  const summary = useApi<{ unreadNotifications: number }>(
    consentReady ? '/portal/summary' : null,
  );
  const preferences = useApi<NotificationPreferenceView>(
    consentReady ? '/portal/notifications/preferences' : null,
  );
  // Горизонтальное меню на десктопе: вкладок больше, чем ширина экрана (особенно у ADMIN).
  const desktopNavRef = useRef<HTMLDivElement>(null);
  const [navEdges, setNavEdges] = useState({ left: false, right: false });
  const syncNavEdges = useCallback(() => {
    const el = desktopNavRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const next = { left: el.scrollLeft > 2, right: el.scrollLeft < maxScroll - 2 };
    setNavEdges((prev) =>
      prev.left === next.left && prev.right === next.right ? prev : next,
    );
  }, []);
  useEffect(() => {
    syncNavEdges();
    const el = desktopNavRef.current;
    if (!el) return;
    el.addEventListener('scroll', syncNavEdges, { passive: true });
    window.addEventListener('resize', syncNavEdges);
    return () => {
      el.removeEventListener('scroll', syncNavEdges);
      window.removeEventListener('resize', syncNavEdges);
    };
  }, [syncNavEdges]);
  // Состав вкладок зависит от роли и асинхронных данных (например, мест бухгалтера).
  useEffect(() => {
    syncNavEdges();
  });
  const scrollNav = (direction: -1 | 1) => {
    desktopNavRef.current?.scrollBy({ left: direction * 240, behavior: 'smooth' });
  };
  const [liveUnread, setLiveUnread] = useState<number | null>(null);
  const [maxMessage, setMaxMessage] = useState<string | null>(null);
  const closeMaxChat = useCallback(() => setMaxMessage(null), []);
  const unreadNotifications = liveUnread ?? summary.data?.unreadNotifications ?? 0;

  useNotificationStream({
    enabled: consentReady,
    onUnread: (count) => setLiveUnread(count),
    onNotification: (signal) => {
      // Оптимистично +1, точное число придёт событием unread/опросом/REST.
      setLiveUnread((current) => (current ?? summary.data?.unreadNotifications ?? 0) + 1);
      summary.reload();
      // MAX — необязательный канал; при выключенном канале мок не показываем.
      if (preferences.data?.channelMax !== false) {
        setMaxMessage(maxChatTextFor(signal));
      }
    },
  });

  useEffect(() => {
    const refreshAfterRead = () => {
      setLiveUnread(0);
      summary.reload();
    };
    const refreshPreferences = () => preferences.reload();
    window.addEventListener(NOTIFICATIONS_READ_EVENT, refreshAfterRead);
    window.addEventListener(PREFERENCES_SAVED_EVENT, refreshPreferences);
    return () => {
      window.removeEventListener(NOTIFICATIONS_READ_EVENT, refreshAfterRead);
      window.removeEventListener(PREFERENCES_SAVED_EVENT, refreshPreferences);
    };
  }, [summary.reload, preferences.reload]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Загрузка…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!user.pdnConsentAt) return <ConsentModal />;

  const inAdmin = location.pathname.startsWith('/admin');
  const canAdmin = ADMIN_PANEL_ROLES.includes(user.role as Role);
  const canMeetings = meetingsAvailable;
  const isAccountant = user.role === UserRole.ACCOUNTANT;
  const isSecurity = user.role === UserRole.SECURITY;
  // Бухгалтер не управляет собраниями, но если у него есть место, он голосует
  // и пользуется кабинетом пайщика (заявки, объявления, авто). Охране доступны
  // только заявки по въезду и экстренная связь по госномеру.
  const accountantTabs = [
    '/', '/meters', '/invoices', '/funds', '/polls', '/documents', '/proxies', '/profile',
    ...((accountantSpots.data?.length ?? 0) > 0 ? ['/tickets', '/violations', '/ads', '/vehicles'] : []),
  ];
  let baseTabs: Tab[] = tabs.filter((tab) => tab.to !== '/security');
  if (isAccountant) baseTabs = baseTabs.filter((tab) => accountantTabs.includes(tab.to));
  if (isSecurity) {
    // Рабочее место охраны: заявки по въезду, обходы, нарушения, авто и экстренная связь.
    baseTabs = tabs.filter((tab) => ['/', '/security', '/vehicles', '/profile'].includes(tab.to));
    if (!baseTabs.some((tab) => tab.to === '/security')) {
      baseTabs.push({ to: '/security', label: 'Охрана', icon: 'shield', end: false });
    }
  }
  const visibleTabs: Tab[] = canMeetings
    ? [
        ...baseTabs.slice(0, 5),
        {
          to: '/meetings',
          label: 'Заседания',
          icon: 'shield',
          end: false,
          badge: pending.data?.count ?? 0,
        },
        ...baseTabs.slice(5),
      ]
    : baseTabs;

  return (
    <div className="min-h-screen bg-slate-50 pb-nav md:pb-8">
      <header className={`sticky z-30 border-b border-slate-200 bg-white/95 backdrop-blur ${DEMO_MODE || DEMO_FULL_MODE ? 'top-[34px]' : 'top-0'}`}>
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 font-bold text-white">
            P
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-slate-900">{APP_NAME}</p>
            <p className="truncate text-xs text-slate-500">{user.fullName}</p>
          </div>
          <RolePill role={user.role} />
          {canAdmin && (
            <NavLink
              to={inAdmin ? '/' : '/admin'}
              className={`hidden items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold sm:inline-flex ${
                inAdmin ? 'bg-slate-900 text-white' : 'bg-brand-50 text-brand-700'
              }`}
            >
              <Icon name="shield" size={16} />
              <span>{inAdmin ? 'В кабинет' : 'Панель управления'}</span>
            </NavLink>
          )}
          <NavLink
            to="/profile"
            title="Уведомления"
            aria-label={`Уведомления${unreadNotifications > 0 ? `, непрочитанных: ${unreadNotifications}` : ''}`}
            className="relative rounded-xl p-2 text-slate-500 hover:bg-slate-100"
          >
            <Icon name="bell" size={20} />
            {unreadNotifications > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                {unreadNotifications > 99 ? '99+' : unreadNotifications}
              </span>
            )}
          </NavLink>
          <button
            type="button"
            title="Выйти"
            aria-label="Выйти"
            onClick={logout}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
          >
            <Icon name="logout" size={20} />
          </button>
        </div>

        <nav className="hidden border-t border-slate-100 md:block">
          <div className="relative mx-auto max-w-5xl px-4">
            <div
              ref={desktopNavRef}
              onScroll={syncNavEdges}
              className="no-scrollbar flex gap-1 overflow-x-auto scroll-smooth whitespace-nowrap pr-8"
            >
              {visibleTabs.map((tab) => (
                <TabLink key={tab.to} {...tab} />
              ))}
              {canAdmin && <TabLink to="/admin" label="Управление" icon="shield" end={false} />}
            </div>
            {navEdges.left && (
              <button
                type="button"
                aria-label="Прокрутить меню влево"
                title="Прокрутить меню влево"
                onClick={() => scrollNav(-1)}
                className="absolute inset-y-0 left-0 flex items-center bg-gradient-to-r from-white via-white to-transparent pl-4 pr-6 text-slate-600 hover:text-brand-700"
              >
                <Icon name="chevronLeft" size={16} />
              </button>
            )}
            {navEdges.right && (
              <button
                type="button"
                aria-label="Прокрутить меню вправо"
                title="Прокрутить меню вправо"
                onClick={() => scrollNav(1)}
                className="absolute inset-y-0 right-0 flex items-center bg-gradient-to-l from-white via-white to-transparent pr-4 pl-6 text-slate-600 hover:text-brand-700"
              >
                <Icon name="chevronRight" size={16} />
              </button>
            )}
          </div>
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-5">
        <Outlet />
      </main>

      <footer className="mx-auto max-w-5xl px-4 pb-6 pt-8">
        <LegalLinks />
      </footer>

      <nav className="no-scrollbar fixed inset-x-0 bottom-0 z-30 flex overflow-x-auto border-t border-slate-200 bg-white px-2 pt-1 md:hidden">
        {visibleTabs.map((tab) => (
          <TabLink key={tab.to} {...tab} mobile />
        ))}
        {canAdmin && <TabLink to="/admin" label="Управление" icon="shield" end={false} mobile />}
      </nav>

      <MaxChatMock message={maxMessage} onClose={closeMaxChat} />
    </div>
  );
}

function TabLink({
  to,
  label,
  icon,
  end,
  mobile = false,
  badge = 0,
}: {
  to: string;
  label: string;
  icon: string;
  end: boolean;
  mobile?: boolean;
  badge?: number;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        mobile
          ? `flex min-w-[68px] flex-1 flex-col items-center gap-0.5 rounded-lg px-1 py-2 text-[10px] font-medium ${
              isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-500'
            }`
          : `shrink-0 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium ${
              isActive
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`
      }
    >
      <span className="relative">
        <Icon name={icon} size={mobile ? 20 : 16} />
        {badge > 0 && (
          <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
            {badge}
          </span>
        )}
      </span>
      <span>{label}</span>
    </NavLink>
  );
}
