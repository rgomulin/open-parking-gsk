import { z } from 'zod';
import { VoterScope, VoteWeightMode } from '../roles';

/** Категории documents ГСК (совпадают с comment в Prisma-схеме). */
export const DOCUMENT_CATEGORIES = ['CHARTER', 'BUDGET', 'PROTOCOL', 'OTHER'] as const;
export const documentCategorySchema = z.enum(DOCUMENT_CATEGORIES);
export type GskDocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const createDocumentSchema = z.object({
  title: z.string().trim().min(2, 'Слишком короткое название').max(200),
  category: documentCategorySchema,
});
export type CreateDocumentDto = z.infer<typeof createDocumentSchema>;

export const updateDocumentSchema = z.object({
  title: z.string().trim().min(2).max(200).optional(),
  category: documentCategorySchema.optional(),
});
export type UpdateDocumentDto = z.infer<typeof updateDocumentSchema>;

/** Внешний представитель не обязан иметь аккаунт — достаточно ФИО и скана. */
export const createProxySchema = z.object({
  agentFullName: z.string().trim().min(3, 'Укажите ФИО представителя').max(200),
  validUntil: z.coerce.date({ invalid_type_error: 'Укажите срок действия доверенности' }),
});
export type CreateProxyDto = z.infer<typeof createProxySchema>;

/** Ответы представителя по гостевой ссылке (без подписи и аккаунта). */
export const guestVoteSchema = z.object({
  answers: z
    .array(
      z.object({
        spotId: z.string().uuid(),
        questionId: z.string().uuid(),
        optionId: z.string().uuid(),
      }),
    )
    .min(1, 'Выберите хотя бы один вариант ответа')
    .max(20),
});
export type GuestVoteDto = z.infer<typeof guestVoteSchema>;

export const proxyRejectSchema = z.object({
  reason: z.string().trim().min(3, 'Укажите причину отклонения').max(500),
});
export type ProxyRejectDto = z.infer<typeof proxyRejectSchema>;

export const createPollSchema = z.object({
  title: z.string().trim().min(3, 'Укажите заголовок собрания').max(200),
  description: z.string().trim().max(2000).nullable().optional(),
  voterScope: z.enum([VoterScope.ALL_OWNERS, VoterScope.MEMBERS_ONLY]),
  quorumPercent: z.number().min(0.01).max(100).default(50.01),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  questions: z
    .array(
      z.object({
        text: z.string().trim().min(3, 'Сформулируйте вопрос'),
        options: z.array(z.string().trim().min(1)).min(2, 'Нужно минимум два варианта ответа'),
      }),
    )
    .min(1, 'Добавьте хотя бы один вопрос повестки'),
}).refine((value) => value.endsAt > value.startsAt, {
  message: 'Дата окончания должна быть позже даты начала',
  path: ['endsAt'],
});
export type CreatePollDto = z.infer<typeof createPollSchema>;

export const updatePollSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  voterScope: z.enum([VoterScope.ALL_OWNERS, VoterScope.MEMBERS_ONLY]).optional(),
  quorumPercent: z.number().min(0.01).max(100).optional(),
  startsAt: z.coerce.date().optional(),
  endsAt: z.coerce.date().optional(),
});
export type UpdatePollDto = z.infer<typeof updatePollSchema>;

export const pollStatusSchema = z.object({
  status: z.enum(['DRAFT', 'ACTIVE', 'CLOSED']),
});
export type PollStatusDto = z.infer<typeof pollStatusSchema>;

export const addPollQuestionSchema = z.object({
  text: z.string().trim().min(3),
  options: z.array(z.string().trim().min(1)).min(2),
});
export type AddPollQuestionDto = z.infer<typeof addPollQuestionSchema>;

export const addPollOptionSchema = z.object({
  text: z.string().trim().min(1),
});
export type AddPollOptionDto = z.infer<typeof addPollOptionSchema>;

export const QUICK_OPTIONS = ['За', 'Против', 'Воздержался'] as const;
export const DEFAULT_QUORUM_PERCENT = 50.01;

/** Режим взвешивания голосов, используемый в собрании (из SystemSettings). */
export const voteWeightModeSchema = z.enum([VoteWeightMode.BY_AREA, VoteWeightMode.BY_SPOT]);
