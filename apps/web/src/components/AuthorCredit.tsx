/**
 * Атрибуция автора проекта: обязательная ссылка на GitHub автора.
 * Показывается на каждой странице сайта (глобальный footer в App.tsx)
 * и дублируется в LegalLinks.
 */
export function AuthorCredit({ className = '' }: { className?: string }) {
  return (
    <div className={`text-center text-xs text-slate-500 ${className}`}>
      Автор проекта:{' '}
      <a
        href="https://github.com/rgomulin/opengsk"
        target="_blank"
        rel="noopener noreferrer"
        className="underline decoration-slate-300 underline-offset-2 hover:text-brand-700 hover:decoration-brand-600"
      >
        rgomulin · GitHub
      </a>
    </div>
  );
}
