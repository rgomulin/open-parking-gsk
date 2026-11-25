import { z } from 'zod';

export const TICKET_CATEGORIES = ['GATES', 'ELECTRICITY', 'LEAK', 'CLEANING', 'OTHER'] as const;
export const AD_CATEGORIES = ['RENT_OUT', 'RENT_WANTED', 'SELL', 'BUY', 'LOST_FOUND'] as const;

export const createTicketSchema = z.object({
  category: z.enum(TICKET_CATEGORIES),
  description: z.string().trim().min(5, 'Опишите проблему подробнее'),
  spotId: z.string().uuid().nullable().optional(),
});

export const createAdSchema = z.object({
  category: z.enum(AD_CATEGORIES),
  title: z.string().trim().min(3, 'Заголовок слишком короткий'),
  description: z.string().trim().min(5, 'Добавьте описание'),
  priceText: z.string().trim().nullable().optional(),
  contactInfo: z.string().trim().min(2, 'Укажите способ связи'),
});

export type CreateTicketDto = z.infer<typeof createTicketSchema>;
export type CreateAdDto = z.infer<typeof createAdSchema>;
