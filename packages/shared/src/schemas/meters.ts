import { z } from 'zod';

/** Период показаний: только YYYY-MM. */
export const METER_PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;
export const meterPeriodSchema = z
  .string()
  .regex(METER_PERIOD_REGEX, 'Период должен быть в формате ГГГГ-ММ');

/** Значения счётчика хранятся в БД как Decimal(10, 2) — не более двух знаков. */
const readingValueSchema = z
  .number({ invalid_type_error: 'Укажите числовое значение' })
  .finite('Некорректное числовое значение')
  .nonnegative('Показание не может быть отрицательным')
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6,
    'Не более двух знаков после запятой',
  );

/** Общая форма передачи/корректировки показаний (счётчик задаётся в URL). */
export const submitMeterReadingSchema = z.object({
  period: meterPeriodSchema,
  valueT1: readingValueSchema,
  valueT2: readingValueSchema.nullable().optional(),
  /** Ключ объекта в локальном MinIO, полученный ответом на загрузку фото. */
  photoKey: z.string().trim().max(512).nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});
export type SubmitMeterReadingDto = z.infer<typeof submitMeterReadingSchema>;

/** Ручной ввод использует ту же форму; счётчик и так задан в URL. */
export const manualMeterReadingSchema = submitMeterReadingSchema;
export type ManualMeterReadingDto = SubmitMeterReadingDto;

export const meterReportQuerySchema = z.object({
  period: meterPeriodSchema,
  status: z.enum(['ALL', 'SUBMITTED', 'MISSING']).default('ALL'),
});
export type MeterReportQueryDto = z.infer<typeof meterReportQuerySchema>;

export const meterPhotoUploadResponseSchema = z.object({
  photoKey: z.string(),
  photoUrl: z.string().nullable(),
});
export type MeterPhotoUploadResponse = z.infer<typeof meterPhotoUploadResponseSchema>;

export type MeterValidationField = 'period' | 'valueT1' | 'valueT2' | 'photoKey';

export interface MeterValidationIssue {
  field: MeterValidationField;
  message: string;
}

export interface MeterValidationContext {
  isTwoTariff: boolean;
  previousPeriod: string | null;
  previousT1: number | null;
  previousT2: number | null;
  /** Следующее по времени показание (для ручной корректировки старых периодов). */
  nextPeriod?: string | null;
  nextT1?: number | null;
  nextT2?: number | null;
  requirePhoto?: boolean;
}

export interface MeterReadingValues {
  period?: string;
  valueT1: number;
  valueT2?: number | null;
  photoKey?: string | null;
}

export function currentMeterPeriod(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** Срок сдачи — `deadlineDay` числа месяца, следующего за отчётным периодом. */
export function meterSubmissionDeadline(period: string, deadlineDay: number): Date {
  const [year, month] = period.split('-').map(Number);
  // Месяц в Date нумеруется с нуля, поэтому `month` — уже следующий месяц.
  return new Date(year, month, deadlineDay, 23, 59, 59, 999);
}

/**
 * Редактирование показаний доступно до истечения срока сдачи. После срока
 * данные меняют только ADMIN/CHAIRMAN/ACCOUNTANT — и только до оплаты квитанции.
 */
export function isMeterPeriodEditable(
  period: string,
  deadlineDay = 10,
  now = new Date(),
): boolean {
  return now.getTime() <= meterSubmissionDeadline(period, deadlineDay).getTime();
}

/** Изменение срока сдачи: только администратор, председатель и бухгалтер. */
export const meterDeadlineSchema = z.object({
  meterSubmissionDeadlineDay: z
    .number()
    .int()
    .min(1, 'Укажите день от 1 до 31')
    .max(31, 'Укажите день от 1 до 31'),
});
export type MeterDeadlineDto = z.infer<typeof meterDeadlineSchema>;

export function formatMeterValue(value: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(value);
}

/**
 * Единая бизнес-валидация показаний: вызывается и на клиенте (подсказки в форме),
 * и на сервере (до записи в БД). Сообщения содержат прошлые цифры и период.
 */
export function validateMeterValues(
  input: MeterReadingValues,
  context: MeterValidationContext,
): MeterValidationIssue[] {
  const issues: MeterValidationIssue[] = [];

  if (input.period && input.period > currentMeterPeriod()) {
    issues.push({
      field: 'period',
      message: `Нельзя сдать показания за будущий период ${input.period}. Выберите месяц не позже ${currentMeterPeriod()}.`,
    });
  }

  const previousLabel = context.previousPeriod ? ` за ${context.previousPeriod}` : '';
  if (context.previousT1 !== null && input.valueT1 < context.previousT1) {
    issues.push({
      field: 'valueT1',
      message: `Т1 не может быть меньше предыдущего показания ${formatMeterValue(context.previousT1)} кВт·ч${previousLabel}. Укажите значение не меньше ${formatMeterValue(context.previousT1)}.`,
    });
  }
  if (
    context.isTwoTariff &&
    (input.valueT2 === undefined || input.valueT2 === null)
  ) {
    issues.push({
      field: 'valueT2',
      message: 'Для двухтарифного счётчика укажите показание Т2.',
    });
  } else if (
    context.isTwoTariff &&
    input.valueT2 != null &&
    context.previousT2 !== null &&
    input.valueT2 < context.previousT2
  ) {
    issues.push({
      field: 'valueT2',
      message: `Т2 не может быть меньше предыдущего показания ${formatMeterValue(context.previousT2)} кВт·ч${previousLabel}. Укажите значение не меньше ${formatMeterValue(context.previousT2)}.`,
    });
  }

  if (context.nextT1 != null && input.valueT1 > context.nextT1) {
    issues.push({
      field: 'valueT1',
      message: `Т1 не может превышать уже сданное показание ${formatMeterValue(context.nextT1)} кВт·ч за ${context.nextPeriod ?? 'следующий период'}.`,
    });
  }
  if (
    context.isTwoTariff &&
    input.valueT2 != null &&
    context.nextT2 != null &&
    input.valueT2 > context.nextT2
  ) {
    issues.push({
      field: 'valueT2',
      message: `Т2 не может превышать уже сданное показание ${formatMeterValue(context.nextT2)} кВт·ч за ${context.nextPeriod ?? 'следующий период'}.`,
    });
  }

  if (context.requirePhoto && !input.photoKey) {
    issues.push({
      field: 'photoKey',
      message: 'Загрузка фото счётчика обязательна по настройкам ГСК.',
    });
  }

  return issues;
}
