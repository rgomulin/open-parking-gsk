import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { NavLink } from 'react-router-dom';
import { currentMeterPeriod, formatMeterValue, validateMeterValues } from '@gsk/shared';
import type {
  MeterEditability,
  MeterReport,
  MeterReportRow,
  MeterReportStatus,
} from '@gsk/shared';
import { api, apiBlob, errorMessage } from '../api/client';
import { AdminBackButton } from '../components/AdminBackButton';
import { PhotoModal } from '../components/PhotoModal';
import type { PhotoPreview } from '../components/PhotoModal';
import { ErrorBox, formatDate, formatNumber, Loading, PageHeader } from '../components/ui';
import { useApi } from '../hooks/useApi';

const STATUS_TABS: Array<{ value: MeterReportStatus; label: string }> = [
  { value: 'ALL', label: 'Все' },
  { value: 'SUBMITTED', label: 'Сдали' },
  { value: 'MISSING', label: 'Не сдали' },
];

export function MeterReportsPage() {
  const [period, setPeriod] = useState(currentMeterPeriod());
  const [status, setStatus] = useState<MeterReportStatus>('ALL');
  const [photoPreview, setPhotoPreview] = useState<PhotoPreview | null>(null);
  const [editing, setEditing] = useState<MeterReportRow | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const report = useApi<MeterReport>(
    `/admin/meters/report?period=${period}&status=${status}`,
  );

  const download = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const blob = await apiBlob(`/admin/meters/export?period=${period}`);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Ведомость_счётчиков_${period}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(errorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Показания счётчиков"
        subtitle="Сводка по машино-местам за выбранный месяц"
        action={<AdminBackButton />}
      />

      <nav className="no-scrollbar mb-4 flex gap-2 overflow-x-auto">
        <NavLink
          to="/admin"
          className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600"
        >
          Обзор панели
        </NavLink>
        <NavLink
          to="/admin/meters"
          className="shrink-0 rounded-xl bg-brand-600 px-3 py-2 text-sm font-semibold text-white"
        >
          Показания счётчиков
        </NavLink>
      </nav>

      <button
        type="button"
        disabled={exporting}
        onClick={() => void download()}
        className="btn-secondary mb-4 w-full sm:w-auto"
      >
        {exporting ? 'Готовим файл…' : 'Выгрузить ведомость в Excel (.xlsx)'}
      </button>
      {exportError && <div className="mb-4"><ErrorBox message={exportError} /></div>}

      <section className="card mb-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="report-period">Период</label>
            <input
              id="report-period"
              type="month"
              className="input text-base"
              max={currentMeterPeriod()}
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
            />
          </div>
          <div>
            <p className="label">Статус</p>
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
              {STATUS_TABS.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setStatus(tab.value)}
                  className={`flex-1 rounded-lg px-2 py-2 text-sm font-medium ${
                    status === tab.value
                      ? 'bg-white text-brand-700 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>
        {report.data && (
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="badge bg-slate-100 text-slate-700">
              Всего: {report.data.summary.total}
            </span>
            <span className="badge bg-emerald-100 text-emerald-800">
              Сдали: {report.data.summary.submitted}
            </span>
            <span className="badge bg-amber-100 text-amber-800">
              Не сдали: {report.data.summary.missing}
            </span>
          </div>
        )}
      </section>

      {report.error && <ErrorBox message={report.error} onRetry={report.reload} />}
      {report.loading && <Loading />}
      {report.data?.rows.length === 0 && (
        <p className="card text-sm text-slate-500">За этот период записей нет.</p>
      )}

      <div className="space-y-3">
        {report.data?.rows.map((row) => (
          <section key={row.meterId} className="card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-slate-900">Место № {row.spotNumber}</p>
                <p className="truncate text-xs text-slate-500">{row.ownerName}</p>
                <p className="text-xs text-slate-400">№ {row.serialNumber}</p>
              </div>
              <span
                className={`badge ${
                  row.status === 'SUBMITTED'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {row.status === 'SUBMITTED' ? 'Сдал' : 'Не сдал'}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-500">Предыдущие, кВт·ч</p>
                <p className="font-semibold">
                  {row.previous.valueT1 === null ? '—' : formatNumber(row.previous.valueT1)}
                  {row.isTwoTariff && row.previous.valueT2 !== null &&
                    ` / ${formatNumber(row.previous.valueT2)}`}
                </p>
                <p className="text-xs text-slate-400">{row.previous.period ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Текущие, кВт·ч</p>
                <p className="font-semibold">
                  {row.current.valueT1 === null ? '—' : formatNumber(row.current.valueT1)}
                  {row.isTwoTariff && row.current.valueT2 !== null &&
                    ` / ${formatNumber(row.current.valueT2)}`}
                </p>
                <p className="text-xs text-slate-400">{formatDate(row.current.submittedAt)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Расход за месяц</p>
                <p className="font-semibold text-brand-700">
                  {row.consumptionT1 === null ? '—' : formatNumber(row.consumptionT1)}
                  {row.isTwoTariff && row.consumptionT2 !== null &&
                    ` / ${formatNumber(row.consumptionT2)}`}
                </p>
                <p className="text-xs text-slate-400">Т1 {row.isTwoTariff ? '/ Т2' : ''}</p>
              </div>
            </div>

            {row.current.isManual && (
              <p className="mt-2 text-xs text-amber-700">
                Внесено вручную. {row.current.note}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {row.current.photoUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setPhotoPreview({
                      url: row.current.photoUrl as string,
                      caption: `${row.spotNumber} · ${row.serialNumber} · ${period}`,
                    })
                  }
                  className="flex items-center gap-2 rounded-xl border border-slate-200 p-1 pr-3 text-xs font-semibold text-slate-700"
                >
                  <img
                    src={row.current.photoUrl}
                    alt="Фото счётчика"
                    className="h-10 w-10 rounded-lg object-cover"
                  />
                  Фото
                </button>
              )}
              {report.data?.canEdit && (
                <button
                  type="button"
                  className="btn-secondary !px-3 !py-2 text-xs"
                  onClick={() => setEditing(row)}
                >
                  Внести / скорректировать
                </button>
              )}
            </div>
          </section>
        ))}
      </div>

      {editing && (
        <ManualReadingModal
          row={editing}
          period={period}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            report.reload();
          }}
        />
      )}
      <PhotoModal preview={photoPreview} onClose={() => setPhotoPreview(null)} />
    </div>
  );
}

function ManualReadingModal({
  row,
  period,
  onClose,
  onSaved,
}: {
  row: MeterReportRow;
  period: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [valueT1, setValueT1] = useState(row.current.valueT1 ?? '');
  const [valueT2, setValueT2] = useState(row.current.valueT2 ?? '');
  const [note, setNote] = useState(row.current.note ?? '');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [attachedPhotoKey, setAttachedPhotoKey] = useState<string | null>(
    row.current.photoKey,
  );
  const [busy, setBusy] = useState(false);
  const [deletingPhoto, setDeletingPhoto] = useState(false);
  const [photoDeleted, setPhotoDeleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const access = useApi<MeterEditability>(
    `/admin/meters/${row.meterId}/editability?period=${period}`,
  );
  const editable = access.data?.editable ?? false;

  /** Убрать фото (новое или уже прикреплённое), оставив форму открытой. */
  const clearPhoto = () => {
    setPhotoFile(null);
    setAttachedPhotoKey(null);
    if (photoInputRef.current) photoInputRef.current.value = '';
    setError(null);
  };

  /** После срока сдачи доступно только удаление ошибочно загруженного фото. */
  const deletePhoto = async () => {
    setDeletingPhoto(true);
    setError(null);
    try {
      await api(`/admin/meters/${row.meterId}/readings/${period}/photo`, {
        method: 'DELETE',
      });
      setAttachedPhotoKey(null);
      setPhotoDeleted(true);
      onSaved();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setDeletingPhoto(false);
    }
  };

  const parse = (value: string): number =>
    value.trim() === '' ? Number.NaN : Number(value.trim().replace(',', '.'));

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (access.data && !access.data.editable) {
      setError(access.data.reason ?? 'Изменение показаний за этот период запрещено');
      return;
    }
    const t1 = parse(valueT1);
    const t2 = parse(valueT2);
    if (!Number.isFinite(t1) || t1 < 0) {
      setError('Укажите корректное показание Т1.');
      return;
    }
    if (row.isTwoTariff && (!Number.isFinite(t2) || t2 < 0)) {
      setError('Укажите корректное показание Т2.');
      return;
    }
    const issues = validateMeterValues(
      {
        period,
        valueT1: t1,
        valueT2: row.isTwoTariff ? t2 : null,
        photoKey: photoFile ? 'local-file' : attachedPhotoKey,
      },
      {
        isTwoTariff: row.isTwoTariff,
        previousPeriod: row.previous.period,
        previousT1: row.previous.valueT1 === null ? null : Number(row.previous.valueT1),
        previousT2: row.previous.valueT2 === null ? null : Number(row.previous.valueT2),
      },
    );
    if (issues.length > 0) {
      setError(issues.map((issue) => issue.message).join('; '));
      return;
    }

    setBusy(true);
    try {
      let photoKey = attachedPhotoKey;
      if (photoFile) {
        const form = new FormData();
        form.append('photo', photoFile);
        const uploaded = await api<{ photoKey: string }>(
          `/admin/meters/${row.meterId}/photo`,
          { method: 'POST', body: form },
        );
        photoKey = uploaded.photoKey;
      }
      await api(`/admin/meters/${row.meterId}/readings`, {
        method: 'PUT',
        body: {
          period,
          valueT1: t1,
          valueT2: row.isTwoTariff ? t2 : null,
          photoKey,
          note: note.trim() || null,
        },
      });
      onSaved();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/60 sm:items-center">
      <form
        onSubmit={(event) => void save(event)}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Показания за {period}</h2>
            <p className="text-xs text-slate-500">
              Место № {row.spotNumber} · {row.ownerName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
          >
            ✕
          </button>
        </div>

        {row.previous.valueT1 !== null && (
          <p className="mb-3 rounded-xl bg-slate-50 p-2 text-xs text-slate-600">
            Прошлые показания ({row.previous.period}): Т1{' '}
            {formatMeterValue(Number(row.previous.valueT1))} кВт·ч
            {row.previous.valueT2 !== null &&
              `, Т2 ${formatMeterValue(Number(row.previous.valueT2))} кВт·ч`}
          </p>
        )}

        {editable ? (
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="manual-t1">Т1, кВт·ч</label>
            <input
              id="manual-t1"
              className="input text-base"
              inputMode="decimal"
              value={valueT1}
              onChange={(event) => setValueT1(event.target.value)}
            />
          </div>
          {row.isTwoTariff && (
            <div>
              <label className="label" htmlFor="manual-t2">Т2, кВт·ч</label>
              <input
                id="manual-t2"
                className="input text-base"
                inputMode="decimal"
                value={valueT2}
                onChange={(event) => setValueT2(event.target.value)}
              />
            </div>
          )}
          <div>
            <label className="label" htmlFor="manual-photo">Фото (необязательно)</label>
            <input
              id="manual-photo"
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              className="block w-full text-sm text-slate-600"
              onChange={(event) => setPhotoFile(event.target.files?.[0] ?? null)}
            />
            {attachedPhotoKey && !photoFile && row.current.photoUrl && (
              <img
                src={row.current.photoUrl}
                alt="Прикреплённое фото счётчика"
                className="mt-2 h-24 w-full rounded-xl object-cover"
              />
            )}
            {(photoFile || attachedPhotoKey) && (
              <button
                type="button"
                onClick={clearPhoto}
                className="mt-1 text-xs font-semibold text-rose-600 underline"
              >
                Убрать фото
              </button>
            )}
          </div>
          <div>
            <label className="label" htmlFor="manual-note">Комментарий</label>
            <textarea
              id="manual-note"
              className="input text-base"
              rows={2}
              placeholder="Например: передал по телефону"
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>
        </div>
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <p className="font-semibold">Показания за {period} недоступны для редактирования</p>
            <p className="mt-1 text-xs">
              {access.data?.reason ??
                'Показания прошедших периодов нельзя изменить. Можно только удалить ошибочно загруженное фото — цифры и дата сдачи останутся прежними.'}
            </p>
            <p className="mt-2 font-medium">
              Т1 {row.current.valueT1 ? formatNumber(row.current.valueT1) : '—'} кВт·ч
              {row.isTwoTariff && row.current.valueT2 &&
                ` · Т2 ${formatNumber(row.current.valueT2)} кВт·ч`}
            </p>
            {row.current.photoUrl && (
              <div className="mt-2">
                <img
                  src={row.current.photoUrl}
                  alt="Фото счётчика"
                  className="h-24 w-full rounded-xl object-cover"
                />
                <button
                  type="button"
                  disabled={deletingPhoto}
                  onClick={() => void deletePhoto()}
                  className="mt-2 text-xs font-semibold text-rose-600 underline"
                >
                  {deletingPhoto ? 'Удаляем…' : 'Удалить фото'}
                </button>
              </div>
            )}
            {photoDeleted && (
              <p className="mt-2 text-xs text-emerald-700">Фото удалено из показаний.</p>
            )}
          </div>
        )}

        {error && <div className="mt-3"><ErrorBox message={error} /></div>}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          {editable && (
            <button type="submit" disabled={busy} className="btn w-full sm:w-auto">
              {busy ? 'Сохраняем…' : 'Сохранить'}
            </button>
          )}
          <button type="button" className="btn-secondary w-full sm:w-auto" onClick={onClose}>
            {editable ? 'Отмена' : 'Закрыть'}
          </button>
        </div>
      </form>
    </div>
  );
}
