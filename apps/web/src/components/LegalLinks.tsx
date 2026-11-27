import { Link } from 'react-router-dom';
import { DEMO_MODE } from '../api/demo/flag';

const linkClass = 'underline decoration-slate-300 underline-offset-2 hover:text-brand-700 hover:decoration-brand-600';

/**
 * Сквозные ссылки на публичные документы по 152-ФЗ: политику и отдельное согласие.
 * Открываются в новой вкладке, чтобы не терять заполненную форму или сессию.
 */
export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <div className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-slate-500 ${className}`}>
      <Link to="/privacy" target="_blank" rel="noopener noreferrer" className={linkClass}>
        Политика обработки персональных данных
      </Link>
      <Link to="/consent" target="_blank" rel="noopener noreferrer" className={linkClass}>
        Согласие на обработку персональных данных
      </Link>
      {DEMO_MODE && (
        <a
          href="https://github.com/rgomulin/open-parking-gsk"
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          GitHub проекта
        </a>
      )}
    </div>
  );
}
