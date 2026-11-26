import { z } from 'zod';

export const ballotQuerySchema = z.object({
  spotId: z.string().uuid('Укажите машино-место'),
  questionId: z.string().uuid(),
  optionId: z.string().uuid(),
  /** Идентификатор подтверждённой входящей доверенности, если голосуют за другое место. */
  proxyId: z.string().uuid().nullable().optional(),
});

/** Пакет для другого пайщика: запрашивается правлением/администратором. */
export const memberEvidenceQuerySchema = z.object({
  userId: z.string().uuid('Некорректный идентификатор пайщика'),
});

export const castVoteSchema = z.object({
  spotId: z.string().uuid(),
  questionId: z.string().uuid(),
  optionId: z.string().uuid(),
  /** SHA-256 канонического бюллетеня, полученного от сервера. */
  ballotHash: z.string().regex(/^[a-f0-9]{64}$/, 'Некорректный хеш бюллетеня'),
  /** Base64 подписи (в демо — mock-CMS). */
  signature: z.string().min(1, 'Отсутствует подпись'),
  /** Base64 сертификата или его отпечаток. */
  certificate: z.string().min(1, 'Отсутствует сертификат'),
  timestampToken: z.string().nullable().optional(),
  signerSnils: z.string().nullable().optional(),
  signerName: z.string().nullable().optional(),
  /** Голос по доверенности: ownerId берётся из доверенности, voterId — текущий пользователь. */
  proxyId: z.string().uuid().nullable().optional(),
});

/** Голосование сразу по нескольким местам (своим и по доверенности). */
export const batchVoteSchema = z.object({
  votes: z.array(castVoteSchema).min(1, 'Выберите хотя бы одно место').max(20),
});
export type BatchVoteDto = z.infer<typeof batchVoteSchema>;

export type MemberEvidenceQueryDto = z.infer<typeof memberEvidenceQuerySchema>;
export type BallotQueryDto = z.infer<typeof ballotQuerySchema>;
export type CastVoteDto = z.infer<typeof castVoteSchema>;
