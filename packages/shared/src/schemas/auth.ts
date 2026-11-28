import { z } from 'zod';

/** Российский номер телефона: 7XXXXXXXXXX, 8XXXXXXXXXX или +7XXXXXXXXXX. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s()-]/g, ''))
  .refine((v) => /^(?:\+7|7|8)\d{10}$/.test(v), {
    message: 'Некорректный номер телефона',
  })
  .transform((v) => (v.startsWith('8') ? `+7${v.slice(1)}` : v.startsWith('7') ? `+${v}` : v));

export const loginByPhoneSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(6, 'Пароль не короче 6 символов'),
});

export const loginByEmailSchema = z.object({
  email: z.string().trim().toLowerCase().email('Некорректный email'),
  password: z.string().min(6, 'Пароль не короче 6 символов'),
});

export const flashCallRequestSchema = z.object({
  phone: phoneSchema,
});

export const flashCallVerifySchema = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^\d{4}$/, 'Код состоит из 4 цифр'),
  /** Связывает подтверждение с конкретным запросом (эмуляция или будущий шлюз). */
  requestId: z.string().optional(),
});

/** Явное согласие на обработку ПДн (152-ФЗ): чекбокс без предзаполнения. */
export const pdnConsentSchema = z.object({
  consent: z.literal(true, {
    errorMap: () => ({ message: 'Необходимо согласие на обработку персональных данных' }),
  }),
});

export type LoginByPhoneDto = z.infer<typeof loginByPhoneSchema>;
export type LoginByEmailDto = z.infer<typeof loginByEmailSchema>;
export type FlashCallRequestDto = z.infer<typeof flashCallRequestSchema>;
export type FlashCallVerifyDto = z.infer<typeof flashCallVerifySchema>;
export type PdnConsentDto = z.infer<typeof pdnConsentSchema>;
