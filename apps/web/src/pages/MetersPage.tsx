import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  currentMeterPeriod,
  formatMeterValue,
  isMeterPeriodEditable,
  validateMeterValues,
} from '@gsk/shared';
import type {
  MeterEditability,
  MeterValidationField,
  MyMeter,
  PublicMeterSettings,
} from '@gsk/shared';
import { api, errorMessage } from '../api/client';
import { PhotoModal } from '../components/PhotoModal';
import type { PhotoPreview } from '../components/PhotoModal';
import {
  ErrorBox,
  formatDate,
  formatNumber,
  Loading,
  PageHeader,
  SuccessNote,
} from '../components/ui';
import { useApi } from '../hooks/useApi';

const parseValue = (value: string): number =>
  value.trim() === '' ? Number.NaN : Number(value.trim().replace(',', '.'));

function fieldFromMessage(message: string): MeterValidationField {
  if (message.includes('Т2')) return 'valueT2';
  if (message.includes('Т1')) return 'valueT1';
  if (/фото/i.test(message)) return 'photoKey';
  return 'period';
}

export function MetersPage() {
  const meters = useApi<MyMeter[]>('/portal/meters');
  const settings = useApi<PublicMeterSettings>('/portal/meters/settings');
  const [activeMeterId, setActiveMeterId] = useState<string | null>(null);
  const [historyMeterId, setHistoryMeterId] = useState<string | null>(null);
  const [savedFor, setSavedFor] = useState<string | null>(null);
  const [photoPreview, setPhotoPreview] = useState<PhotoPreview | null>(null);

  const finish = (meterId: string) => {
    setActiveMeterId(null);
    setSavedFor(meterId);
    meters.reload();
  };

  return (
    <div>
      <PageHeader
        title="Счётчики"
        subtitle={`Передача показаний за ${currentMeterPeriod()}`}
      />

      {settings.data?.requireMeterPhoto && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          По настройкам ГСК при передаче показаний нужно приложить фото счётчика.
        </div>
      )}
      {settings.data && (
        <p className="mb-4 text-xs text-slate-500">
          Срок сдачи — до {settings.data.meterSubmissionDeadlineDay} числа месяца, следующего
          за отчётным. После срока данные меняют только администратор, председатель и бухгалтер
          (до оплаты квитанции); удалить ошибочное фото можно всегда.
        </p>
      )}
      {meters.error && <ErrorBox message={meters.error} onRetry={meters.reload} />}
      {meters.loading && <Loading />}
      {meters.data?.length === 0 && (
        <p className="card text-sm text-slate-500">Счётчики не найдены.</p>
      )}

      <div className="space-y-4">
        {meters.data?.map((meter) => {
          const last = meter.lastReading;
          // Для подсказки берём последнее показание до текущего месяца,
          // а не уже сданное за текущий (иначе «предыдущие» == «текущие»).
          const previous = meter.previousReading ?? last;
          const submitted = Boolean(meter.currentReading);
          return (
            <section key={meter.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900">Место № {meter.spot.number}</p>
                  <p className="truncate text-xs text-slate-500">
                    Заводской номер: {meter.serialNumber}
                  </p>
                </div>
                <span className="badge bg-slate-100 text-slate-600">
                  {meter.isTwoTariff ? 'Двухтарифный' : 'Однотарифный'}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                <div>
                  <p className="text-xs text-slate-500">Предыдущие показания</p>
                  <p className="font-semibold">
                    {previous ? (
                      <>
                        {formatNumber(previous.valueT1)}
                        {previous.valueT2 !== null && ` / ${formatNumber(previous.valueT2)}`} кВт·ч
                      </>
                    ) : (
                      '—'
                    )}
                  </p>
                  <p className="text-xs text-slate-400">{previous?.period ?? 'нет данных'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Дата сдачи</p>
                  <p className="font-semibold">{formatDate(last?.submittedAt)}</p>
                  <span
                    className={`badge mt-1 ${
                      submitted ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {submitted ? `Сдано за ${currentMeterPeriod()}` : 'Не сдано в этом месяце'}
                  </span>
                </div>
              </div>

              {savedFor === meter.id && (
                <div className="mt-3">
                  <SuccessNote>Показания сохранены</SuccessNote>
                </div>
              )}

              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  className="btn w-full sm:w-auto"
                  onClick={() => {
                    setSavedFor(null);
                    setActiveMeterId(activeMeterId === meter.id ? null : meter.id);
                  }}
                >
                  {submitted ? 'Скорректировать показания' : 'Передать показания'}
                </button>
                <button
                  type="button"
                  className="btn-secondary w-full sm:w-auto"
                  onClick={() => setHistoryMeterId(historyMeterId === meter.id ? null : meter.id)}
                >
                  История ({meter.readings.length})
                </button>
              </div>

              {activeMeterId === meter.id && (
                <ReadingForm
                  meter={meter}
                  deadlineDay={settings.data?.meterSubmissionDeadlineDay ?? 10}
                  requirePhoto={settings.data?.requireMeterPhoto ?? false}
                  onDone={() => finish(meter.id)}
                  onReload={meters.reload}
                  onCancel={() => setActiveMeterId(null)}
                />
              )}

              {historyMeterId === meter.id && (
                <MeterHistory
                  meter={meter}
                  onPhoto={setPhotoPreview}
                />
              )}
            </section>
          );
        })}
      </div>

      <PhotoModal preview={photoPreview} onClose={() => setPhotoPreview(null)} />
    </div>
  );
}

function ReadingForm({
  meter,
  deadlineDay,
  requirePhoto,
  onDone,
  onReload,
  onCancel,
}: {
  meter: MyMeter;
  deadlineDay: number;
  requirePhoto: boolean;
  onDone: () => void;
  onReload: () => void;
  onCancel: () => void;
}) {
  const [period, setPeriod] = useState(currentMeterPeriod());
  const [valueT1, setValueT1] = useState(meter.currentReading?.valueT1 ?? '');
  const [valueT2, setValueT2] = useState(meter.currentReading?.valueT2 ?? '');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  // При корректировке уже сданного показания сохраняем прикреплённое фото,
  // пока пользователь явно не нажмёт «Убрать фото».
  const [photoKey, setPhotoKey] = useState<string | null>(
    meter.currentReading?.photoKey ?? null,
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<MeterValidationField, string>>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deletingPhoto, setDeletingPhoto] = useState(false);
  const [photoDeleted, setPhotoDeleted] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  /** Сервер решает, можно ли менять данные: срок сдачи + статус оплаты квитанции. */
  const access = useApi<MeterEditability>(
    `/portal/meters/${meter.id}/editability?period=${period}`,
  );
  const selectedReading = meter.readings.find((reading) => reading.period === period) ?? null;
  const editable = access.data?.editable ?? isMeterPeriodEditable(period, deadlineDay);

  // При смене периода подставляем показания именно этого месяца.
  useEffect(() => {
    const selected = meter.readings.find((reading) => reading.period === period) ?? null;
    setValueT1(selected?.valueT1 ?? '');
    setValueT2(selected?.valueT2 ?? '');
    setPhotoKey(selected?.photoKey ?? null);
    setPhotoFile(null);
    setErrors({});
    setServerError(null);
  }, [period, meter.readings]);

  useEffect(() => {
    setPhotoDeleted(false);
  }, [period]);

  /** Открепить фото, не закрывая форму передачи показаний. */
  const clearPhoto = () => {
    setPhotoFile(null);
    setPhotoKey(null);
    if (photoInputRef.current) photoInputRef.current.value = '';
    setErrors((current) => {
      const next = { ...current };
      delete next.photoKey;
      return next;
    });
    setServerError(null);
  };

  /** Удаление фото из уже сданных показаний — единственная операция после срока сдачи. */
  const deletePhoto = async () => {
    setDeletingPhoto(true);
    setServerError(null);
    try {
      await api(`/portal/meters/${meter.id}/readings/${period}/photo`, {
        method: 'DELETE',
      });
      setPhotoKey(null);
      setPhotoFile(null);
      setPhotoDeleted(true);
      onReload();
    } catch (error) {
      setServerError(errorMessage(error));
    } finally {
      setDeletingPhoto(false);
    }
  };

  useEffect(() => {
    if (!photoFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photoFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  const previous = useMemo(
    () => meter.readings.find((reading) => reading.period < period) ?? null,
    [meter.readings, period],
  );
  const previousT1 = previous ? Number(previous.valueT1) : null;
  const previousT2 = previous?.valueT2 !== null && previous?.valueT2 !== undefined
    ? Number(previous.valueT2)
    : null;
  /** Ближайшее показание после выбранного периода (для корректировки старых месяцев). */
  const next = useMemo(
    () => [...meter.readings].reverse().find((reading) => reading.period > period) ?? null,
    [meter.readings, period],
  );
  const nextT1 = next ? Number(next.valueT1) : null;
  const nextT2 = next?.valueT2 !== null && next?.valueT2 !== undefined
    ? Number(next.valueT2)
    : null;

  const t1 = parseValue(valueT1);
  const t2 = parseValue(valueT2);
  const consumptionT1 = previousT1 !== null && Number.isFinite(t1) ? t1 - previousT1 : null;
  const consumptionT2 =
    meter.isTwoTariff && previousT2 !== null && Number.isFinite(t2) ? t2 - previousT2 : null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors({});
    setServerError(null);
    if (access.data && !access.data.editable) {
      setServerError(access.data.reason ?? 'Изменение показаний за этот период запрещено');
      return;
    }

    if (!Number.isFinite(t1) || t1 < 0) {
      setErrors({ valueT1: 'Введите показание Т1 числом (можно с запятой).' });
      return;
    }
    if (meter.isTwoTariff && (!Number.isFinite(t2) || t2 < 0)) {
      setErrors({ valueT2: 'Введите показание Т2 числом (можно с запятой).' });
      return;
    }

    const issues = validateMeterValues(
      {
        period,
        valueT1: t1,
        valueT2: meter.isTwoTariff ? t2 : null,
        photoKey: photoFile ? 'local-file' : photoKey,
      },
      {
        isTwoTariff: meter.isTwoTariff,
        previousPeriod: previous?.period ?? null,
        previousT1,
        previousT2,
        nextPeriod: next?.period ?? null,
        nextT1,
        nextT2,
        requirePhoto,
      },
    );
    if (issues.length > 0) {
      setErrors(
        Object.fromEntries(issues.map((issue) => [issue.field, issue.message])) as Partial<
          Record<MeterValidationField, string>
        >,
      );
      return;
    }

    setBusy(true);
    try {
      let key = photoKey;
      if (photoFile) {
        const form = new FormData();
        form.append('photo', photoFile);
        const uploaded = await api<{ photoKey: string }>(`/portal/meters/${meter.id}/photo`, {
          method: 'POST',
          body: form,
        });
        key = uploaded.photoKey;
        setPhotoKey(key);
      }
      await api(`/portal/meters/${meter.id}/readings`, {
        method: 'POST',
        body: {
          period,
          valueT1: t1,
          valueT2: meter.isTwoTariff ? t2 : null,
          photoKey: key,
        },
      });
      onDone();
    } catch (error) {
      const message = errorMessage(error);
      setServerError(message);
      const nextErrors: Partial<Record<MeterValidationField, string>> = {};
      for (const part of message.split('; ')) {
        nextErrors[fieldFromMessage(part)] = part;
      }
      setErrors(nextErrors);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
      <p className="text-sm font-semibold">Передача показаний</p>
      <div>
        <label className="label" htmlFor={`period-${meter.id}`}>
          Период
        </label>
        <input
          id={`period-${meter.id}`}
          className="input text-base"
          type="month"
          max={currentMeterPeriod()}
          value={period}
          onChange={(event) => {
            setPeriod(event.target.value);
            setErrors({});
          }}
        />
        {errors.period && <p className="mt-1 text-xs text-rose-600">{errors.period}</p>}
      </div>

      {editable ? (
        <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`t1-${meter.id}`}>
            Показание Т1 {previousT1 !== null && `(${formatMeterValue(previousT1)} было)`}
          </label>
          <input
            id={`t1-${meter.id}`}
            className="input text-base"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            value={valueT1}
            onChange={(event) => setValueT1(event.target.value)}
          />
          {errors.valueT1 && <p className="mt-1 text-xs text-rose-600">{errors.valueT1}</p>}
        </div>
        {meter.isTwoTariff && (
          <div>
            <label className="label" htmlFor={`t2-${meter.id}`}>
              Показание Т2 {previousT2 !== null && `(${formatMeterValue(previousT2)} было)`}
            </label>
            <input
              id={`t2-${meter.id}`}
              className="input text-base"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={valueT2}
              onChange={(event) => setValueT2(event.target.value)}
            />
            {errors.valueT2 && <p className="mt-1 text-xs text-rose-600">{errors.valueT2}</p>}
          </div>
        )}
      </div>

      {previous && (
        <p className="text-xs text-slate-500">
          Прошлые цифры за {previous.period}: Т1 {formatMeterValue(previousT1 ?? 0)} кВт·ч
          {previousT2 !== null && `, Т2 ${formatMeterValue(previousT2)} кВт·ч`}
        </p>
      )}

      <div className="rounded-xl bg-brand-50 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
          Расход за месяц
        </p>
        <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          <span className={consumptionT1 !== null && consumptionT1 < 0 ? 'text-rose-600' : ''}>
            Т1: <strong>{consumptionT1 === null ? '—' : formatMeterValue(consumptionT1)}</strong> кВт·ч
          </span>
          {meter.isTwoTariff && (
            <span className={consumptionT2 !== null && consumptionT2 < 0 ? 'text-rose-600' : ''}>
              Т2: <strong>{consumptionT2 === null ? '—' : formatMeterValue(consumptionT2)}</strong> кВт·ч
            </span>
          )}
        </div>
      </div>

      <div>
        <label className="label" htmlFor={`photo-${meter.id}`}>
          Фото счётчика {requirePhoto ? '(обязательно)' : '(необязательно)'}
        </label>
        <input
          id={`photo-${meter.id}`}
          ref={photoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-700"
          onChange={(event) => {
            setPhotoFile(event.target.files?.[0] ?? null);
            setErrors({});
          }}
        />
        {previewUrl && (
          <img src={previewUrl} alt="Фото счётчика" className="mt-2 h-32 w-full rounded-xl object-cover" />
        )}
        {photoKey && !photoFile && selectedReading?.photoUrl && (
          <img
            src={selectedReading.photoUrl}
            alt="Прикреплённое фото счётчика"
            className="mt-2 h-32 w-full rounded-xl object-cover"
          />
        )}
        {photoKey && !photoFile && (
          <p className="mt-1 text-xs text-emerald-700">Фото прикреплено</p>
        )}
        {(photoFile || photoKey) && (
          <button
            type="button"
            onClick={clearPhoto}
            className="mt-1 text-xs font-semibold text-rose-600 underline"
          >
            Убрать фото
          </button>
        )}
        {errors.photoKey && <p className="mt-1 text-xs text-rose-600">{errors.photoKey}</p>}
      </div>
        </>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">Показания за {period} недоступны для редактирования</p>
          <p className="mt-1 text-xs">
            {access.data?.reason ??
              `Срок сдачи истёк (до ${deadlineDay} числа следующего месяца). Если фото загружено ошибочно, удалите его — цифры и дата сдачи останутся прежними.`}
          </p>
          {selectedReading ? (
            <p className="mt-2 font-medium">
              Т1 {formatNumber(selectedReading.valueT1)} кВт·ч
              {selectedReading.valueT2 !== null &&
                ` · Т2 ${formatNumber(selectedReading.valueT2)} кВт·ч`}
            </p>
          ) : (
            <p className="mt-2">Показаний за этот период нет.</p>
          )}
          {selectedReading?.photoUrl && (
            <div className="mt-2">
              <img
                src={selectedReading.photoUrl}
                alt="Фото счётчика"
                className="h-32 w-full rounded-xl object-cover"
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

      {serverError && <ErrorBox message={serverError} />}

      <div className="flex flex-col gap-2 sm:flex-row">
        {editable && (
          <button type="submit" disabled={busy} className="btn w-full sm:w-auto">
            {busy ? 'Сохраняем…' : 'Сохранить показания'}
          </button>
        )}
        <button type="button" className="btn-secondary w-full sm:w-auto" onClick={onCancel}>
          {editable ? 'Отмена' : 'Закрыть'}
        </button>
      </div>
    </form>
  );
}

function MeterHistory({
  meter,
  onPhoto,
}: {
  meter: MyMeter;
  onPhoto: (preview: PhotoPreview) => void;
}) {
  return (
    <div className="mt-4 border-t border-slate-100 pt-3">
      <p className="mb-2 text-sm font-semibold">История показаний</p>
      {meter.readings.length === 0 && <p className="text-sm text-slate-500">Показаний пока нет.</p>}
      <div className="space-y-2">
        {meter.readings.map((reading) => (
          <div key={reading.id} className="rounded-xl bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{reading.period}</p>
                <p className="text-xs text-slate-500">
                  Т1 {formatNumber(reading.valueT1)}
                  {reading.valueT2 !== null && ` · Т2 ${formatNumber(reading.valueT2)}`} кВт·ч
                </p>
                <p className="text-xs text-slate-400">
                 {SavedByLabel(reading)} · {formatDate(reading.submittedAt)}
                </p>
                {reading.note && <p className="mt-1 text-xs text-slate-500">{reading.note}</p>}
              </div>
              {reading.photoUrl && (
                <button
                  type="button"
                  className="shrink-0 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-brand-700 shadow-sm"
                  onClick={() =>
                    onPhoto({
                      url: reading.photoUrl as string,
                      caption: `${meter.serialNumber} · ${reading.period}`,
                    })
                  }
                >
                  Фото
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SavedByLabel(reading: { isManual: boolean; submittedBy: string | null }): string {
  return reading.isManual
    ? `внесено: ${reading.submittedBy ?? 'правление'}`
    : 'передано пайщиком';
}
