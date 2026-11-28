import { z } from 'zod';
import { UserRole } from '../roles';
import { phoneSchema } from './auth';

/**
 * Спринт 9.4: импорт реестра пайщиков и машино-мест.
 * Строки приходят уже нормализованными (телефон, роль, флаги, площадь), но сервер
 * обязательно проверяет их заново — клиент не является источником истины.
 */
export const registryImportRowSchema = z
  .object({
    fullName: z.string().trim().min(1, 'Укажите ФИО').max(200),
    phone: phoneSchema.nullable().optional(),
    email: z.string().trim().toLowerCase().email('Некорректный email').nullable().optional(),
    role: z.nativeEnum(UserRole),
    isMember: z.boolean(),
    isOwnerNonMember: z.boolean(),
    isStaff: z.boolean(),
    egrnDetails: z.string().trim().max(500).nullable().optional(),
    spotNumber: z.string().trim().max(50).nullable().optional(),
    level: z.string().trim().max(50).nullable().optional(),
    areaSqm: z
      .string()
      .regex(/^\d{1,7}(?:[.,]\d{1,2})?$/, 'Площадь — число с двумя знаками после запятой')
      .nullable()
      .optional(),
  })
  .superRefine((row, ctx) => {
    if (row.isMember && row.isOwnerNonMember) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Нельзя одновременно быть членом ГСК и собственником без членства',
        path: ['isOwnerNonMember'],
      });
    }
    if (!row.phone && !row.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Укажите телефон или email для входа',
        path: ['phone'],
      });
    }
    if (row.role === UserRole.BOARD_MEMBER && !row.isMember) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Членом правления можно назначить только члена ГСК',
        path: ['role'],
      });
    }
  });

export const registryImportSchema = z.object({
  rows: z.array(registryImportRowSchema).min(1, 'В файле нет строк для импорта').max(1000),
});

export type RegistryImportRowDto = z.infer<typeof registryImportRowSchema>;
export type RegistryImportDto = z.infer<typeof registryImportSchema>;

/** Строка предпросмотра: валидные поля плюс ошибки, из-за которых строка не будет импортирована. */
export interface RegistryPreviewRow extends RegistryImportRowDto {
  rowNumber: number;
  errors: string[];
}

export interface RegistryPreview {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  /** Показываем первые 100 строк, чтобы экран не раздувался. */
  rows: RegistryPreviewRow[];
}

export interface RegistryImportResult {
  createdUsers: number;
  updatedUsers: number;
  createdSpots: number;
  updatedSpots: number;
  skippedRows: number;
  /** Временные пароли новых учёток: показываются один раз и нигде не хранятся в открытом виде. */
  temporaryPasswords: Array<{ login: string; password: string }>;
}
