import { useState } from 'react';
import { api, errorMessage } from '../api/client';
import { DEMO_FULL_MODE } from '../api/demo/flag';

/**
 * Маркер полноценного демо с настоящим бэкендом: данные идут через REST,
 * мок-слой apps/web/src/api/demo в этой сборке не используется.
 */
export function FullDemoBadge() {
  const [status, setStatus] = useState('');
  const [resetting, setResetting] = useState(false);

  if (!DEMO_FULL_MODE) return null;

  const reset = async () => {
    if (!window.confirm('Сбросить демо-данные и вернуться к исходному состоянию?')) return;
    setResetting(true);
    setStatus('');
    try {
      await api('/demo/reset', { method: 'POST' });
      setStatus('Демо-данные сброшены, перезагружаем страницу…');
    } catch (error) {
      setStatus(`Не удалось сбросить демо-данные: ${errorMessage(error)}`);
    }
    setResetting(false);
    // Небольшая задержка нужна, чтобы пользователь успел прочитать статус.
    window.setTimeout(() => window.location.reload(), 700);
  };

  return (
    <div className="sticky top-0 z-50 border-b border-amber-200 bg-amber-100 shadow-sm">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-amber-300/70 px-2 py-0.5">
            Демо с бэкендом (тестовые данные)
          </span>
          <span
            title="Настоящий звонок не совершается, договор с оператором связи владелец системы заключает самостоятельно"
            className="rounded-full border border-amber-400 bg-white/80 px-2 py-0.5"
          >
            Звонок-сброс: эмуляция
          </span>
          <button
            type="button"
            onClick={() => void reset()}
            disabled={resetting}
            className="rounded-lg border border-amber-400 bg-white/80 px-2 py-0.5 font-semibold hover:bg-white disabled:opacity-60"
          >
            {resetting ? 'Сброс…' : 'Сбросить демо-данные'}
          </button>
          <span role="status" aria-live="polite" className="font-normal">
            {status}
          </span>
        </div>
        {/* Индикатор в правом верхнем углу: данные живут в БД и отдаются API. */}
        <span className="ml-auto rounded-full border border-amber-400 bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
          Полное демо · PostgreSQL + API
        </span>
      </div>
    </div>
  );
}
