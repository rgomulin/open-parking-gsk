import { useEffect, useState } from 'react';
import { APP_NAME } from '../api/demo/flag';

/** Спринт 9.5: предложение установить PWA через нативное событие браузера. */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'gsk-pwa-install-dismissed';

function isDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function rememberDismissal(): void {
  try {
    localStorage.setItem(DISMISS_KEY, '1');
  } catch {
    // Приватный режим: просто больше не показываем баннер в этой сессии.
  }
}

export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (isDismissed()) return;
    const onPrompt = (event: Event) => {
      // Не даём браузеру показать собственный мини-баннер — показываем свой.
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setDeferred(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!deferred) return null;

  const install = async () => {
    await deferred.prompt();
    const choice = await deferred.userChoice;
    if (choice.outcome === 'dismissed') rememberDismissal();
    setDeferred(null);
  };

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-36 z-30 rounded-2xl border border-brand-200 bg-white p-3 shadow-xl md:bottom-20 md:left-auto md:right-4 md:w-80"
    >
      <p className="text-sm font-bold text-slate-900">Установить {APP_NAME}?</p>
      <p className="mt-1 text-xs text-slate-600">
        Приложение будет доступно с домашнего экрана и работает офлайн.
      </p>
      <div className="mt-2 flex gap-2">
        <button type="button" className="btn flex-1 !py-2 text-xs" onClick={() => void install()}>
          Установить
        </button>
        <button
          type="button"
          className="btn-secondary !py-2 text-xs"
          onClick={() => {
            rememberDismissal();
            setDeferred(null);
          }}
        >
          Не сейчас
        </button>
      </div>
    </div>
  );
}
