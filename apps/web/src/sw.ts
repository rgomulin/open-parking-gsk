/// <reference lib="webworker" />

import { createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

const base = import.meta.env.BASE_URL || '/';

// Vite/Workbox заменяет __WB_MANIFEST на список кэшируемых ассетов сборки.
precacheAndRoute(self.__WB_MANIFEST);
// SPA-fallback как в прежнем generateSW: прямой переход на /privacy и т.п.
// Precache-записи относительны каталога service worker, поэтому базу не добавляем.
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));

interface PushPayload {
  title?: string;
  body?: string;
  url?: string;
}

self.addEventListener('push', (event) => {
  let payload: PushPayload = {};
  if (event.data) {
    try {
      payload = event.data.json() as PushPayload;
    } catch {
      // Невалидный payload не должен ломать показ уведомления.
      payload = {};
    }
  }
  const title = payload.title || 'ГСК Паркинг';
  const body = payload.body || 'Новое уведомление ГСК. Подробности в личном кабинете.';
  const url = payload.url || base;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: `${base}icon-192.png`,
      badge: `${base}icon-192.png`,
      tag: 'gsk-notification',
      data: { url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data as { url?: string } | undefined;
  const url = new URL(data?.url || base, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        if ('focus' in client && 'navigate' in client) {
          await client.focus();
          await client.navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
