import { z } from 'zod';
import { meterPeriodSchema } from './meters';

/** Формирование начислений за месяц: период строго «YYYY-MM». */
export const generateInvoicesSchema = z.object({
  period: meterPeriodSchema,
});
export type GenerateInvoicesDto = z.infer<typeof generateInvoicesSchema>;

/** Ручная сверка: PAID, снятие с проверки (VERIFYING → UNPAID) и возврат в UNPAID. */
export const invoiceStatusSchema = z.object({
  status: z.enum(['UNPAID', 'VERIFYING', 'PAID']),
});
export type InvoiceStatusDto = z.infer<typeof invoiceStatusSchema>;

/** Предпросмотр выписки 1С Клиент-Банк (текст уже в UTF-8). */
export const bankStatementSchema = z.object({
  text: z.string().trim().min(1, 'Загрузите выписку 1c_to_kl.txt'),
});
export type BankStatementDto = z.infer<typeof bankStatementSchema>;

/** Проведённые бухгалтером совпадения платежей и квитанций. */
export const applyStatementSchema = z.object({
  matches: z
    .array(
      z.object({
        payment: z.object({
          externalId: z.string().trim().min(1),
          date: z.string(),
          documentNumber: z.string(),
          amountKopecks: z.number().int().nonnegative(),
          payerName: z.string(),
          recipientName: z.string(),
          purpose: z.string(),
        }),
        invoiceId: z.string().trim().min(1),
      }),
    )
    .min(1, 'Выберите хотя бы один платёж'),
});
export type ApplyStatementDto = z.infer<typeof applyStatementSchema>;

/** Целевой сбор: сумма в копейках (поле формы — в рублях). */
export const createTargetFundSchema = z.object({
  title: z.string().trim().min(2, 'Укажите название сбора'),
  description: z.string().trim().max(1000).nullable().optional(),
  goalKopecks: z.number().int().positive('Целевая сумма должна быть больше нуля'),
});
export type CreateTargetFundDto = z.infer<typeof createTargetFundSchema>;

export const updateTargetFundSchema = z.object({
  title: z.string().trim().min(2).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  goalKopecks: z.number().int().positive().optional(),
  raisedKopecks: z.number().int().nonnegative().optional(),
  isActive: z.boolean().optional(),
});
export type UpdateTargetFundDto = z.infer<typeof updateTargetFundSchema>;
