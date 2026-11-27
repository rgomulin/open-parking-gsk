import { z } from 'zod';

export const TICKET_CATEGORIES = [
  'GATES',
  'ELECTRICITY',
  'LEAK',
  'CLEANING',
  'PASS',
  'OTHER',
] as const;
export const TICKET_STATUSES = ['NEW', 'IN_PROGRESS', 'RESOLVED', 'REJECTED'] as const;
/** Охрана обрабатывает только заявки по въезду, воротам и пропускам. */
export const SECURITY_TICKET_CATEGORIES = ['GATES', 'PASS'] as const;
export const AD_CATEGORIES = ['RENT_OUT', 'RENT_WANTED', 'SELL', 'BUY', 'LOST_FOUND'] as const;
export const VEHICLE_BLOCK_REASONS = ['BLOCK_EXIT', 'ALARM', 'WINDOW_LIGHTS'] as const;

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

export const notifyBlockSchema = z.object({
  plateNumber: z.string().trim().min(4, 'Укажите госномер').max(24),
  reason: z.enum(VEHICLE_BLOCK_REASONS),
});

export type CreateTicketDto = z.infer<typeof createTicketSchema>;
export type UpdateTicketDto = z.infer<typeof updateTicketSchema>;
export type TicketQueryDto = z.infer<typeof ticketQuerySchema>;
export type CreateAdDto = z.infer<typeof createAdSchema>;
export type AdQueryDto = z.infer<typeof adQuerySchema>;
export type SetAdActiveDto = z.infer<typeof setAdActiveSchema>;
export type CreateVehicleDto = z.infer<typeof createVehicleSchema>;
export type NotifyBlockDto = z.infer<typeof notifyBlockSchema>;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type AdCategory = (typeof AD_CATEGORIES)[number];
export type VehicleBlockReason = (typeof VEHICLE_BLOCK_REASONS)[number];
