import { useState } from 'react';
import { DOCUMENT_CATEGORIES, type GskDocumentCategory, type GskDocumentView } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { Icon } from '../components/Icon';
import { ErrorBox, formatDate, Loading, PageHeader } from '../components/ui';
import { useApi } from '../hooks/useApi';

const categoryLabels: Record<GskDocumentCategory, string> = {
  CHARTER: 'Устав',
  BUDGET: 'Сметы и отчёты',
  PROTOCOL: 'Протоколы собраний',
  OTHER: 'Прочее',
};

export function GskDocumentsPage() {
  const documents = useApi<GskDocumentView[]>('/portal/documents');
  const [category, setCategory] = useState<GskDocumentCategory | 'ALL'>('ALL');
  const [error, setError] = useState<string | null>(null);

  const visible = documents.data?.filter(
    (document) => category === 'ALL' || document.category === category,
  );

  const open = async (document: GskDocumentView) => {
    try {
      const result = await api<{ url: string | null }>(`/portal/documents/${document.id}/url`);
      if (result.url) window.open(result.url, '_blank', 'noopener');
      else setError('Подписанная ссылка недоступна');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader title="Документы ГСК" subtitle="Устав, сметы, протоколы собраний и акты — скачивание по защищённым ссылкам" />
      {error && <ErrorBox message={error} />}
      {documents.loading && <Loading />}
      {documents.error && <ErrorBox message={documents.error} onRetry={documents.reload} />}

      <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4">
        <button
          type="button"
          className={`badge shrink-0 ${category === 'ALL' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}
          onClick={() => setCategory('ALL')}
        >
          Все
        </button>
        {DOCUMENT_CATEGORIES.map((item) => (
          <button
            key={item}
            type="button"
            className={`badge shrink-0 ${category === item ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}
            onClick={() => setCategory(item)}
          >
            {categoryLabels[item]}
          </button>
        ))}
      </div>

      {visible?.length === 0 && <p className="card text-sm text-slate-500">В этой категории документов пока нет.</p>}
      <div className="space-y-2">
        {visible?.map((document) => (
          <div key={document.id} className="card flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
              <Icon name="file" size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-800">{document.title}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {categoryLabels[document.category]} · {formatDate(document.publishedAt)} ·{' '}
                {document.fileName}
              </p>
            </div>
            <button
              type="button"
              className="btn-secondary shrink-0 !px-2.5 !py-1.5 text-[11px]"
              onClick={() => void open(document)}
            >
              <Icon name="download" size={14} />
              Скачать
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
