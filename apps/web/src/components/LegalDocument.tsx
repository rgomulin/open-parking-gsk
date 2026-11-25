import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { legalOperator, operatorNeedsSetup } from '../legal/operator';
import { LegalLinks } from './LegalLinks';

/** Общий каркас для публичных юридических документов (доступен без авторизации). */
export function LegalDocument({
  title,
  kind,
  revisionDate,
  children,
}: {
  title: string;
  kind: string;
  revisionDate: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-50 py-8">
      <div className="mx-auto max-w-3xl px-4">
        <Link to="/" className="text-xs font-semibold text-brand-700 hover:underline">
          ← В личный кабинет
        </Link>

        <article className="card mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">{kind}</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{title}</h1>
          <p className="mt-2 text-sm text-slate-500">
            {legalOperator.shortName} · редакция от {revisionDate}
          </p>

          {operatorNeedsSetup && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <strong>Демонстрационная редакция.</strong> Перед публикацией заполните реквизиты
              оператора и контактные данные в <code>apps/web/src/legal/operator.ts</code>. Это
              предупреждение исчезнет автоматически.
            </div>
          )}

          <div className="mt-6 space-y-6 text-sm leading-relaxed text-slate-700">{children}</div>

          <div className="mt-8 border-t border-slate-200 pt-5">
            <LegalLinks />
          </div>
        </article>
      </div>
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-base font-bold text-slate-900">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}
