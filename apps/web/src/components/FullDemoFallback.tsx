import { useEffect, useState, type ReactNode } from 'react';
import { api } from '../api/client';
import { DEMO_FULL_MODE, LIGHT_DEMO_URL } from '../api/demo/flag';

/** Страница ошибки полного демо с запасной ссылкой на лёгкое демо. */
export function FullDemoError({
  message,
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  if (!DEMO_FULL_MODE) return null;
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">
          Полное демо недоступно
        </p>
        <h1 className="mt-2 text-lg font-bold text-slate-900">Не удалось загрузить демо с бэкендом</h1>
        <p className="mt-2 text-sm text-slate-600">
          Похоже, сервер демо сейчас недоступен. Вы можете открыть лёгкое демо — оно работает
          прямо в браузере и не требует бэкенда.
        </p>
        {message && (
          <p className="mt-3 rounded-xl bg-slate-100 p-3 text-xs text-slate-500" role="status">
            {message}
          </p>
        )}
        <a
          href={LIGHT_DEMO_URL}
          className="mt-5 block rounded-xl bg-brand-600 px-4 py-3 text-center text-sm font-semibold text-white hover:bg-brand-700"
        >
          Открыть лёгкое демо →
        </a>
        <button
          type="button"
          onClick={onRetry ?? (() => window.location.reload())}
          className="mt-2 block w-full rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Повторить попытку
        </button>
      </div>
    </div>
  );
}

/**
 * В full-демо проверяем доступность API до рендера кабинета: иначе пользователь
 * видит пустые экраны и «не нажимающиеся» кнопки вместо внятной ошибки.
 */
export function FullDemoHealthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'checking' | 'ok' | 'error'>(
    DEMO_FULL_MODE ? 'checking' : 'ok',
  );
  const [detail, setDetail] = useState('');

  useEffect(() => {
    if (!DEMO_FULL_MODE) return;
    let cancelled = false;
    const check = async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await api('/health');
          if (!cancelled) setState('ok');
          return;
        } catch (error) {
          setDetail(error instanceof Error ? error.message : String(error));
          if (attempt < 2) {
            await new Promise((resolve) => window.setTimeout(resolve, 800));
          }
        }
      }
      if (!cancelled) setState('error');
    };
    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Проверяем демо-бэкенд…
      </div>
    );
  }
  if (state === 'error') return <FullDemoError message={detail} />;
  return <>{children}</>;
}
