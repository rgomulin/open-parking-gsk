import { z } from 'zod';

const isoDate = z
  .string()
  .datetime({ offset: true, message: 'Укажите дату и время в формате ISO' });

export const createBoardMeetingSchema = z.object({
  title: z.string().trim().min(3, 'Укажите тему заседания'),
  agenda: z.string().trim().min(5, 'Опишите повестку'),
  proposedAt: isoDate.nullable().optional(),
});

export const boardMeetingResponseSchema = z
  .object({
    type: z.enum(['CONFIRM', 'PROPOSE_DATE']),
    agreedToAt: isoDate.nullable().optional(),
    proposedAt: isoDate.nullable().optional(),
    comment: z.string().trim().nullable().optional(),
  })
  .refine((data) => data.type !== 'PROPOSE_DATE' || Boolean(data.proposedAt), {
    message: 'При предложении другой даты укажите proposedAt',
    path: ['proposedAt'],
  });

export const scheduleBoardMeetingSchema = z.object({
  scheduledAt: isoDate,
  place: z.string().trim().min(2, 'Укажите место проведения'),
});

export const appointSecretarySchema = z.object({
  userId: z.string().uuid('Некорректный идентификатор секретаря'),
});

export const uploadMeetingDocumentSchema = z.object({
  title: z.string().trim().min(2, 'Укажите название документа'),
  fileUrl: z.string().trim().min(3, 'Укажите ссылку на файл'),
});

export type AppointSecretaryDto = z.infer<typeof appointSecretarySchema>;
export type UploadMeetingDocumentDto = z.infer<typeof uploadMeetingDocumentSchema>;
export type CreateBoardMeetingDto = z.infer<typeof createBoardMeetingSchema>;
export type BoardMeetingResponseDto = z.infer<typeof boardMeetingResponseSchema>;
export type ScheduleBoardMeetingDto = z.infer<typeof scheduleBoardMeetingSchema>;
