import { z } from 'zod';
import { FeeCalcMode, VoteWeightMode } from '../roles';

/** Все суммы — только целые копейки (Int в Prisma), никаких Float. */
export const updateSettingsSchema = z.object({
  gskName: z.string().trim().min(2).optional(),
  inn: z.string().trim().regex(/^\d{10}(\d{2})?$/, 'ИНН: 10 или 12 цифр').optional(),
  kpp: z.string().trim().regex(/^\d{9}$/, 'КПП: 9 цифр').nullable().optional(),
  bankAccount: z
    .string()
    .trim()
    .regex(/^\d{20}$/, 'Расчётный счёт: 20 цифр')
    .optional(),
  bankName: z.string().trim().min(2, 'Укажите название банка').optional(),
  bik: z.string().trim().regex(/^\d{9}$/, 'БИК: 9 цифр').optional(),
  corrAccount: z
    .string()
    .trim()
    .regex(/^\d{20}$/, 'Корреспондентский счёт: 20 цифр')
    .optional(),
  feeCalcMode: z
    .enum([FeeCalcMode.FIXED_PER_SPOT, FeeCalcMode.PER_SQM, FeeCalcMode.HYBRID])
    .optional(),
  voteWeightMode: z.enum([VoteWeightMode.BY_AREA, VoteWeightMode.BY_SPOT]).optional(),
  baseTariffKopecks: z.number().int().nonnegative().optional(),
  fixedPartKopecks: z.number().int().nonnegative().optional(),
  electricityT1Kopecks: z.number().int().nonnegative().optional(),
  electricityT2Kopecks: z.number().int().nonnegative().optional(),
  requireMeterPhoto: z.boolean().optional(),
  meterSubmissionDeadlineDay: z
    .number()
    .int()
    .min(1, 'Укажите день от 1 до 31')
    .max(31, 'Укажите день от 1 до 31')
    .optional(),
  invoiceDueDay: z
    .number()
    .int()
    .min(1, 'Укажите день от 1 до 31')
    .max(31, 'Укажите день от 1 до 31')
    .optional(),
});

export type UpdateSettingsDto = z.infer<typeof updateSettingsSchema>;
