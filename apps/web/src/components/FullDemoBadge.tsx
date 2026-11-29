import { useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../api/client';
import { DEMO_FULL_MODE } from '../api/demo/flag';

interface DemoStatus {
  demoMode: boolean;
  dataVersion: string;
  maxEmulation: boolean;
  nextResetAt: string | null;
  resetIntervalMinutes: number;
  serverNow: string;
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/**
 * Маркер полноценного демо с настоящим бэкендом: данные идут через REST,
 * мок-слой apps/web/src/api/demo в этой сборке не используется.
 */
export function FullDemoBadge() {
  const [status, setStatus] = useState('');
  const [resetting, setResetting] = useState(false);
  const [nextResetAt, setNextResetAt] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const reloaded = useRef(false);

  useEffect(() => {
    if (!DEMO_FULL_MODE) return;
    let cancelled = false;
    const load = async () => {
      try {
        const data = await api<DemoStatus>('/demo/status');
        if (cancelled) return;
        const serverNow = Date.parse(data.serverNow);
        setClockOffsetMs(Number.isFinite(serverNow) ? serverNow - Date.now() : 0);
        setNextResetAt(data.nextResetAt);
      } catch {
        // Статус необязателен: демо продолжает работать и без таймера.
      }
    };
    void load();
    const interval = window.setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!nextResetAt) {
      setRemainingMs(null);
      return;
    }
    const target = Date.parse(nextResetAt);
    if (!Number.isFinite(target)) {
      setRemainingMs(null);
      return;
    }
    const tick = () => {
      const left = target - (Date.now() + clockOffsetMs);
      setRemainingMs(Math.max(0, left));
      if (left <= 0 && !reloaded.current) {
        reloaded.current = true;
        window.setTimeout(() => window.location.reload(), 1500);
      }
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [nextResetAt, clockOffsetMs]);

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
          {remainingMs !== null && (
            <span
              title="Все изменения демо-данных сбрасываются автоматически, поэтому не храните здесь важные данные"
              className="rounded-full border border-amber-400 bg-white/80 px-2 py-0.5 tabular-nums"
            >
              {remainingMs > 0 ? `Сброс базы через ${formatCountdown(remainingMs)}` : 'Сброс базы…'}
            </span>
          )}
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
