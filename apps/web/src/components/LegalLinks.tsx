import { Link } from 'react-router-dom';
import { CONTACT_EMAIL } from '../api/demo/flag';

const linkClass = 'underline decoration-slate-300 underline-offset-2 hover:text-brand-700 hover:decoration-brand-600';

/**
 * Сквозные ссылки на публичные документы по 152-ФЗ, контакт для заказа сайта
 * и репозиторий. Открываются в новой вкладке, чтобы не терять форму или сессию.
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
      <a href={`mailto:${CONTACT_EMAIL}`} className={linkClass}>
        Свой сайт для ГСК: {CONTACT_EMAIL}
      </a>
      <span>Автор проекта: rgomulin ·</span>
      <a
        href="https://github.com/rgomulin/opengsk"
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        GitHub
      </a>
    </div>
  );
}
