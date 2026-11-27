import { useState, type FormEvent } from 'react';
import { DOCUMENT_CATEGORIES, type GskDocumentCategory, type GskDocumentView } from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { AdminBackButton } from '../components/AdminBackButton';
import { AdminSectionNav } from '../components/AdminSectionNav';
import { Icon } from '../components/Icon';
import { ErrorBox, formatDate, Loading, PageHeader, SuccessNote } from '../components/ui';
import { useApi } from '../hooks/useApi';

const categoryLabels: Record<GskDocumentCategory, string> = {
  CHARTER: 'Устав',
  BUDGET: 'Сметы и отчёты',
  PROTOCOL: 'Протоколы собраний',
  OTHER: 'Прочее',
};

export function AdminDocumentsPage() {
  const documents = useApi<GskDocumentView[]>('/admin/documents');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<GskDocumentCategory>('CHARTER');
  const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState<GskDocumentView | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || title.trim().length < 2) {
      setError('Укажите название и выберите файл PDF, DOCX, XLSX или изображение');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append('title', title.trim());
      form.append('category', category);
      form.append('file', file);
      await api('/admin/documents', { method: 'POST', body: form });
      setTitle('');
      setFile(null);
      setNotice('Документ опубликован.');
      documents.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/documents/${editing.id}`, {
        method: 'PATCH',
        body: { title: editTitle.trim(), category: editing.category },
      });
      setEditing(null);
      setNotice('Документ обновлён.');
      documents.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (document: GskDocumentView) => {
    if (!window.confirm(`Удалить документ «${document.title}»?`)) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/documents/${document.id}`, { method: 'DELETE' });
      setNotice('Документ удалён.');
      documents.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const download = async (document: GskDocumentView) => {
    try {
      const result = await api<{ url: string | null }>(`/admin/documents/${document.id}/url`);
      if (result.url) window.open(result.url, '_blank', 'noopener');
      else setError('Ссылка на документ недоступна');
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div>
      <AdminSectionNav />
      <PageHeader
        title="Документы ГСК"
        subtitle="Устав, сметы, протоколы и акты ревизионной комиссии"
        action={<AdminBackButton />}
      />
      {notice && <SuccessNote>{notice}</SuccessNote>}
      {error && <ErrorBox message={error} />}

      <form onSubmit={(event) => void create(event)} className="card mb-4">
        <h2 className="text-base font-bold text-slate-900">Загрузить документ</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <input
            className="input text-base"
            placeholder="Название документа"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <select
            className="input text-base"
            value={category}
            onChange={(event) => setCategory(event.target.value as GskDocumentCategory)}
          >
            {DOCUMENT_CATEGORIES.map((item) => (
              <option key={item} value={item}>
                {categoryLabels[item]}
              </option>
            ))}
          </select>
        </div>
        <input
          type="file"
          accept="application/pdf,.docx,.xlsx,image/*"
          className="mt-3 block w-full text-sm text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-700"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <button type="submit" className="btn mt-3 w-full sm:w-auto" disabled={busy}>
          <Icon name="plus" size={16} />
          Опубликовать
        </button>
      </form>

      <section className="card">
        <h2 className="text-base font-bold text-slate-900">Опубликованные документы</h2>
        {documents.loading && <Loading />}
        {documents.error && <ErrorBox message={documents.error} onRetry={documents.reload} />}
        {documents.data?.length === 0 && (
          <p className="mt-2 text-sm text-slate-500">Документов пока нет.</p>
        )}
        <div className="mt-3 space-y-2">
          {documents.data?.map((document) => (
            <div key={document.id} className="rounded-xl border border-slate-100 p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{document.title}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {categoryLabels[document.category]} · {formatDate(document.publishedAt)} ·{' '}
                    {document.fileName}
                  </p>
                </div>
                <span className="badge bg-slate-100 text-slate-600">
                  {categoryLabels[document.category]}
                </span>
              </div>
              {editing?.id === document.id ? (
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    className="input text-base"
                    value={editTitle}
                    onChange={(event) => setEditTitle(event.target.value)}
                  />
                  <select
                    className="input text-base"
                    value={editing.category}
                    onChange={(event) =>
                      setEditing({ ...editing, category: event.target.value as GskDocumentCategory })
                    }
                  >
                    {DOCUMENT_CATEGORIES.map((item) => (
                      <option key={item} value={item}>
                        {categoryLabels[item]}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn !px-3 !py-2 text-xs" disabled={busy} onClick={() => void save()}>
                    Сохранить
                  </button>
                  <button
                    type="button"
                    className="btn-secondary !px-3 !py-2 text-xs"
                    onClick={() => setEditing(null)}
                  >
                    Отмена
                  </button>
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
                    onClick={() => void download(document)}
                  >
                    <Icon name="download" size={14} />
                    Открыть
                  </button>
                  <button
                    type="button"
                    className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
                    onClick={() => {
                      setEditing(document);
                      setEditTitle(document.title);
                    }}
                  >
                    Переименовать
                  </button>
                  <button
                    type="button"
                    className="btn-secondary !px-2.5 !py-1.5 text-[11px]"
                    disabled={busy}
                    onClick={() => void remove(document)}
                  >
                    Удалить
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
