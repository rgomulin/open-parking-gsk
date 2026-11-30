import { useEffect } from 'react';
import { APP_NAME, DEMO_FULL_MODE, DEMO_MODE } from '../api/demo/flag';
import { Icon } from './Icon';

const AUTO_HIDE_MS = 8_000;

/**
 * HTML/CSS-мок чата MAX: ни одного сетевого запроса, никакого токена бота.
 * В демо и в обычном режиме показывает только общий смысл события (152-ФЗ).
 * В дереве всегда один экземпляр — сообщения не складываются стопкой.
 */
export function MaxChatMock({
  message,
  onClose,
}: {
  message: string | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(onClose, AUTO_HIDE_MS);
    return () => window.clearTimeout(timer);
  }, [message, onClose]);

  if (!message) return null;

  return (
    <div
      role="dialog"
      aria-label="Демонстрация уведомления в чате MAX"
      className="fixed inset-x-3 bottom-20 z-[60] mx-auto max-w-sm rounded-2xl border border-slate-200 bg-white shadow-2xl md:inset-x-auto md:bottom-6 md:right-6"
    >
      <div className="flex items-center gap-3 rounded-t-2xl bg-gradient-to-r from-[#7b4dff] to-[#2f80ed] px-4 py-3 text-white">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm font-bold">
          {DEMO_MODE || DEMO_FULL_MODE ? 'ДП' : 'ГСК'}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{APP_NAME}</p>
          <p className="text-[11px] text-white/80">чат-бот · демо</p>
        </div>
        <button
          type="button"
          aria-label="Закрыть окно чата"
          onClick={onClose}
          className="rounded-lg p-1.5 text-white/90 hover:bg-white/20"
        >
          <Icon name="close" size={18} />
        </button>
      </div>

      <div className="space-y-3 bg-[#f5f6fa] px-4 py-4">
        <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-white px-3 py-2 text-sm text-slate-700 shadow-sm">
          {message}
        </div>
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-center text-[11px] font-semibold text-amber-800">
          Демо — сообщение не отправлялось
        </p>
      </div>

      <div className="flex items-center justify-between rounded-b-2xl border-t border-slate-100 px-4 py-2">
        <span className="text-[11px] text-slate-400">Эмуляция MAX без реального бота</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
        >
          Закрыть
        </button>
      </div>
    </div>
  );
}
