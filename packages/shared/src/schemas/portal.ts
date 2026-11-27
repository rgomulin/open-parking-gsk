import { z } from 'zod';
import { phoneSchema } from './auth';

export const TICKET_CATEGORIES = [
  'GATES',
  'ELECTRICITY',
  'LEAK',
  'CLEANING',
  'PASS',
  'OTHER',
  // Спринт 7: заявки, созданные автоматически при обходе охраны.
  'MAINTENANCE',
] as const;
export const TICKET_STATUSES = ['NEW', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'] as const;
/** Охрана обрабатывает только заявки по въезду, воротам и пропускам. */
export const SECURITY_TICKET_CATEGORIES = ['GATES', 'PASS'] as const;
export const AD_CATEGORIES = ['RENT_OUT', 'RENT_WANTED', 'SELL', 'BUY', 'LOST_FOUND'] as const;
export const VEHICLE_BLOCK_REASONS = [
  'BLOCK_EXIT',
  'ALARM',
  'WINDOW_LIGHTS',
  'FREE_TEXT',
] as const;
/** Предел для свободного текста обращения. */
export const VEHICLE_MESSAGE_MAX_LENGTH = 500;

export const ticketStatusSchema = z.enum(TICKET_STATUSES);
export const ticketCategorySchema = z.enum(TICKET_CATEGORIES);

export const createTicketSchema = z.object({
  category: ticketCategorySchema,
  description: z.string().trim().min(5, 'Опишите проблему подробнее'),
  spotId: z.string().uuid().nullable().optional(),
  /** Ключи фото в локальном MinIO, загруженные отдельным multipart-запросом. */
  photoKeys: z.array(z.string().min(1)).max(3, 'Можно приложить не более 3 фотографий').optional(),
});

export const updateTicketSchema = z.object({
  status: ticketStatusSchema,
  adminComment: z.string().trim().max(1000).nullable().optional(),
});

export const ticketQuerySchema = z.object({
  status: ticketStatusSchema.optional(),
  category: ticketCategorySchema.optional(),
});

export const createAdSchema = z.object({
  category: z.enum(AD_CATEGORIES),
  title: z.string().trim().min(3, 'Заголовок слишком короткий'),
  description: z.string().trim().min(5, 'Добавьте описание'),
  priceText: z.string().trim().nullable().optional(),
  contactInfo: z.string().trim().min(2, 'Укажите способ связи'),
});

export const adQuerySchema = z.object({
  category: z.enum(AD_CATEGORIES).optional(),
});

export const setAdActiveSchema = z.object({
  isActive: z.boolean(),
});

export const createVehicleSchema = z.object({
  // Нормализация (кириллица, верхний регистр) выполняется и на клиенте, и на сервере.
  plateNumber: z.string().trim().min(4, 'Укажите госномер').max(24),
  model: z.string().trim().max(120).nullable().optional(),
});

export const notifyBlockSchema = z
  .object({
    plateNumber: z.string().trim().min(4, 'Укажите госномер').max(24),
    reason: z.enum(VEHICLE_BLOCK_REASONS),
    /** Свободный текст обязателен для FREE_TEXT и необязателен для предустановленных причин. */
    message: z
      .string()
      .trim()
      .max(VEHICLE_MESSAGE_MAX_LENGTH, `Не более ${VEHICLE_MESSAGE_MAX_LENGTH} знаков`)
      .optional(),
    /** Отправитель сам решает, оставить ли имя и телефон для обратной связи. */
    replyRequested: z.boolean().optional().default(false),
    senderName: z.string().trim().min(2).max(120).optional().nullable(),
    senderPhone: phoneSchema.optional().nullable(),
  })
  .superRefine((value, ctx) => {
    if (value.reason === 'FREE_TEXT' && !value.message) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['message'],
        message: 'Напишите, в чём проблема',
      });
    }
    if (value.replyRequested && (!value.senderName || !value.senderPhone)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['senderPhone'],
        message: 'Для обратной связи укажите имя и телефон',
      });
    }
  });

export const vehicleAlertQuerySchema = z.object({
  reason: z.enum(VEHICLE_BLOCK_REASONS).optional(),
});

export type CreateTicketDto = z.infer<typeof createTicketSchema>;
export type UpdateTicketDto = z.infer<typeof updateTicketSchema>;
export type TicketQueryDto = z.infer<typeof ticketQuerySchema>;
export type CreateAdDto = z.infer<typeof createAdSchema>;
export type AdQueryDto = z.infer<typeof adQuerySchema>;
export type SetAdActiveDto = z.infer<typeof setAdActiveSchema>;
export type CreateVehicleDto = z.infer<typeof createVehicleSchema>;
export type NotifyBlockDto = z.infer<typeof notifyBlockSchema>;
export type VehicleAlertQueryDto = z.infer<typeof vehicleAlertQuerySchema>;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type AdCategory = (typeof AD_CATEGORIES)[number];
export type VehicleBlockReason = (typeof VEHICLE_BLOCK_REASONS)[number];
