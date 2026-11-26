import { z } from 'zod';
import { canAssignRole, PersonType, UserRole } from '../roles';
import { phoneSchema } from './auth';

const personTypeSchema = z.enum([PersonType.MEMBER, PersonType.OWNER, PersonType.STAFF]);

/** Создание пользователя администратором. Председатель может быть сторонним. */
export const createUserSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Укажите ФИО'),
    phone: phoneSchema.optional(),
    email: z.string().trim().toLowerCase().email('Некорректный email').optional(),
    password: z.string().min(6, 'Пароль не короче 6 символов'),
    role: z.enum([
      UserRole.USER,
      UserRole.BOARD_MEMBER,
      UserRole.CHAIRMAN,
      UserRole.ACCOUNTANT,
      UserRole.ADMIN,
      UserRole.SECURITY,
    ]),
    personType: personTypeSchema,
    egrnDetails: z.string().trim().nullable().optional(),
  })
  .refine((data) => canAssignRole(data.role, data.personType), {
    message: 'Членом правления можно назначить только члена ГСК (personType = MEMBER)',
    path: ['role'],
  })
  .refine((data) => data.phone || data.email, {
    message: 'Укажите телефон или email для входа',
    path: ['phone'],
  });

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Укажите ФИО').optional(),
  email: z.string().trim().toLowerCase().email('Некорректный email').nullable().optional(),
});

/**
 * Назначение роли. 338-ФЗ: BOARD_MEMBER доступен только пользователям с
 * personType = MEMBER. Проверка дублируется на бэкенде в UsersService.updateRole
 * и на уровне БД (CHECK + триггеры).
 */
export const updateRoleSchema = z
  .object({
    role: z.enum([
      UserRole.USER,
      UserRole.BOARD_MEMBER,
      UserRole.CHAIRMAN,
      UserRole.ACCOUNTANT,
      UserRole.ADMIN,
      UserRole.SECURITY,
    ]),
    personType: personTypeSchema,
  })
  .refine((data) => canAssignRole(data.role, data.personType), {
    message: 'Членом правления можно назначить только члена ГСК (personType = MEMBER)',
    path: ['role'],
  });

export type CreateUserDto = z.infer<typeof createUserSchema>;
export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;
export type UpdateRoleDto = z.infer<typeof updateRoleSchema>;
