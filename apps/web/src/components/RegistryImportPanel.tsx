import { useState } from 'react';
import type { ChangeEvent } from 'react';
import type { RegistryImportResult, RegistryPreview } from '@gsk/shared';
import { api, errorMessage } from '../api/client';

/** Спринт 9.4: загрузка реестра .xlsx с предпросмотром и применением (только ADMIN). */
export function RegistryImportPanel() {
  const [preview, setPreview] = useState<RegistryPreview | null>(null);
  const [result, setResult] = useState<RegistryImportResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    setPreview(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const data = await api<RegistryPreview>('/admin/registry/preview', {
        method: 'POST',
        body: form,
      });
      setPreview(data);
      setFileName(file.name);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      event.target.value = '';
    }
  };

  const importRows = async () => {
    if (!preview) return;
    const rows = preview.rows.filter((row) => row.errors.length === 0).map((row) => ({
      fullName: row.fullName,
      phone: row.phone,
      email: row.email,
      role: row.role,
      isMember: row.isMember,
      isOwnerNonMember: row.isOwnerNonMember,
      isStaff: row.isStaff,
      egrnDetails: row.egrnDetails,
      spotNumber: row.spotNumber,
      level: row.level,
      areaSqm: row.areaSqm,
    }));
    if (!rows.length) {
      setError('В файле нет валидных строк для импорта.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setResult(
        await api<RegistryImportResult>('/admin/registry/import', {
          method: 'POST',
          body: { rows },
        }),
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card mt-5">
      <h2 className="text-lg font-bold">Импорт реестра из Excel</h2>
      <p className="mt-1 text-sm text-slate-500">
        Файл .xlsx с колонками «ФИО», «Телефон», «Email», «Роль», флагами членства и «Номер места».
        Сначала проверьте предпросмотр, затем примените импорт.
      </p>

      <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-100">
        {busy ? 'Проверяем файл…' : 'Выбрать файл .xlsx'}
        <input
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          disabled={busy}
          onChange={(event) => void upload(event)}
        />
      </label>

      {error && <p className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

      {preview && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="font-semibold text-slate-900">{fileName}</span>
            <span>Строк: {preview.totalRows}</span>
            <span className="text-emerald-700">К импорту: {preview.validRows}</span>
            <span className="text-rose-700">С ошибками: {preview.invalidRows}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1">№</th>
                  <th>ФИО</th>
                  <th>Телефон / email</th>
                  <th>Место</th>
                  <th>Статус</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.rowNumber} className="border-t border-slate-100 align-top">
                    <td className="py-1">{row.rowNumber}</td>
                    <td>{row.fullName}</td>
                    <td>{row.phone ?? row.email ?? '—'}</td>
                    <td>{row.spotNumber ?? '—'}</td>
                    <td className={row.errors.length ? 'text-rose-700' : 'text-emerald-700'}>
                      {row.errors.length ? row.errors.join('; ') : 'OK'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn" disabled={busy || preview.validRows === 0} onClick={() => void importRows()}>
            {busy ? 'Импортируем…' : 'Импортировать'}
          </button>
        </div>
      )}

      {result && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <p className="font-semibold">Импорт завершён</p>
          <p className="mt-1 text-xs">
            Пользователи: создано {result.createdUsers}, обновлено {result.updatedUsers}; места:
            создано {result.createdSpots}, обновлено {result.updatedSpots}; пропущено строк{' '}
            {result.skippedRows}.
          </p>
          {result.temporaryPasswords.length > 0 && (
            <div className="mt-2 text-xs">
              <p className="font-semibold">Временные пароли (показываются один раз):</p>
              <ul className="mt-1 space-y-0.5 font-mono">
                {result.temporaryPasswords.map((item) => (
                  <li key={item.login}>
                    {item.login} — {item.password}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
