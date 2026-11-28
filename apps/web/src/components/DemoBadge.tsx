import { Link } from 'react-router-dom';
import { DEMO_MODE, DEMO_PASSWORD, resetDemoState } from '../api/demo/flag';
import { setToken } from '../api/client';

/** Видимый во всех экранах маркер демо-сборки и кнопка возврата к исходным данным. */
export function DemoBadge() {
  if (!DEMO_MODE) return null;

  const reset = () => {
    if (!window.confirm('Сбросить демо-данные и вернуться к исходному состоянию?')) return;
    resetDemoState();
    setToken(null);
    window.location.reload();
  };

  return (
    <div className="sticky top-0 z-50 border-b border-amber-200 bg-amber-100 shadow-sm">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-1.5 text-[11px] font-semibold text-amber-900">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-amber-300/70 px-2 py-0.5">Демо-режим (тестовые данные)</span>
          <span
            title="Настоящий звонок не совершается, договор с оператором связи владелец системы заключает самостоятельно"
            className="rounded-full border border-amber-400 bg-white/80 px-2 py-0.5"
          >
            Звонок-сброс: эмуляция
          </span>
          <span className="hidden font-normal sm:inline">Пароль: {DEMO_PASSWORD}</span>
          <Link
            to="/proxy-vote/demo-proxy-token-2026"
            className="underline decoration-amber-400 underline-offset-2 hover:text-amber-700"
          >
            Ссылка-доверенность
          </Link>
          <button
            type="button"
            onClick={reset}
            className="rounded-lg border border-amber-400 bg-white/80 px-2 py-0.5 font-semibold hover:bg-white"
          >
            Сбросить демо-данные
          </button>
        </div>
        {/* Индикатор в правом верхнем углу: демо работает без бэкенда и БД. */}
        <span className="ml-auto rounded-full border border-amber-400 bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
          Лёгкий демо-интерфейс · без бэкенда
        </span>
      </div>
    </div>
  );
}
