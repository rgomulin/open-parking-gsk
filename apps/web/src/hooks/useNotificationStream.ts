import { useEffect, useRef } from 'react';
import { api, BASE_URL, getToken } from '../api/client';
import { DEMO_MODE } from '../api/demo/flag';
import {
  NOTIFICATION_EVENT,
  type NotificationSignal,
} from '../utils/notificationEvents';

interface NotificationStreamOptions {
  /** Поток открываем только после входа и подтверждения согласия 152-ФЗ. */
  enabled?: boolean;
  onUnread?: (count: number) => void;
  onNotification?: (signal: NotificationSignal) => void;
}

const POLL_INTERVAL_MS = 30_000;
const MAX_FAILURES_BEFORE_POLLING = 3;

/**
 * Живой счётчик непрочитанных: SSE `/portal/notifications/stream` с откатом на
 * опрос `/portal/summary` раз в 30 с. В демо SSE не нужен — события приходят
 * из локального мок-слоя через window-событие.
 */
export function useNotificationStream({
  enabled = true,
  onUnread,
  onNotification,
}: NotificationStreamOptions): void {
  const callbacks = useRef({ onUnread, onNotification });
  callbacks.current = { onUnread, onNotification };

  useEffect(() => {
    if (!enabled) return;

    let disposed = false;
    let source: EventSource | null = null;
    let reconnectTimer: number | undefined;
    let pollTimer: number | undefined;
    let failures = 0;

    const poll = async () => {
      try {
        const summary = await api<{ unreadNotifications: number }>('/portal/summary');
        if (!disposed) callbacks.current.onUnread?.(summary.unreadNotifications ?? 0);
      } catch {
        // Временная недоступность API не должна ломать UI: следующая попытка через 30 с.
      }
    };

    const startPolling = () => {
      if (pollTimer !== undefined || disposed) return;
      void poll();
      pollTimer = window.setInterval(() => void poll(), POLL_INTERVAL_MS);
    };

    const handleData = (raw: unknown) => {
      if (typeof raw !== 'string' || !raw.trim() || raw === 'ping' || raw.startsWith('_')) return;
      failures = 0;
      let parsed: unknown = raw;
      try {
        parsed = JSON.parse(raw) as unknown;
      } catch {
        // Keep-alive может прийти обычным текстом или числом.
      }
      if (typeof parsed === 'number' && Number.isFinite(parsed)) {
        callbacks.current.onUnread?.(parsed);
        return;
      }
      if (typeof parsed === 'string') {
        if (/^\d+$/.test(parsed)) callbacks.current.onUnread?.(Number(parsed));
        return;
      }
      if (parsed && typeof parsed === 'object') {
        const wrapper = parsed as NotificationSignal & { notification?: NotificationSignal };
        const payload = wrapper.notification ?? wrapper;
        const count = wrapper.unreadNotifications ?? wrapper.unread ?? wrapper.count;
        if (typeof count === 'number') callbacks.current.onUnread?.(count);
        if (
          typeof payload.id === 'string' ||
          typeof payload.type === 'string' ||
          typeof payload.title === 'string'
        ) {
          callbacks.current.onNotification?.(payload);
        }
      }
    };

    const cleanup = () => {
      disposed = true;
      source?.close();
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      if (pollTimer !== undefined) window.clearInterval(pollTimer);
    };

    if (DEMO_MODE) {
      // В статической деме нет сервера: мок-слой сам рассылает локальные события.
      const onLocal = (event: Event) => {
        const detail = (event as CustomEvent<NotificationSignal>).detail;
        if (detail) callbacks.current.onNotification?.(detail);
        void poll();
      };
      window.addEventListener(NOTIFICATION_EVENT, onLocal);
      startPolling();
      return () => {
        window.removeEventListener(NOTIFICATION_EVENT, onLocal);
        cleanup();
      };
    }

    if (typeof EventSource === 'undefined') {
      startPolling();
      return cleanup;
    }

    // EventSource не умеет выставлять Authorization, поэтому токен боковым каналом.
    // Если бэкенд его не примет, повторные ошибки переведут нас на опрос.
    const token = getToken();
    const url = `${BASE_URL}/portal/notifications/stream${token ? `?token=${encodeURIComponent(token)}` : ''}`;

    const connect = () => {
      if (disposed) return;
      const es = new EventSource(url);
      source = es;
      const listener = (event: Event) => handleData((event as MessageEvent<string>).data);
      // Надёжно даже если сервер шлёт events без имени (onmessage) или с именами.
      es.addEventListener('notification', listener);
      es.addEventListener('unread', listener);
      es.onmessage = listener;
      es.onerror = () => {
        failures += 1;
        es.close();
        if (source === es) source = null;
        if (failures >= MAX_FAILURES_BEFORE_POLLING) {
          startPolling();
          return;
        }
        reconnectTimer = window.setTimeout(connect, Math.min(15_000, 1_000 * 2 ** failures));
      };
    };

    connect();
    return cleanup;
  }, [enabled]);
}
