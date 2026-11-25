import { z } from 'zod';
import { UserRole, canAssignRole } from '../roles';
import { phoneSchema } from './auth';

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
    isMember: z.boolean(),
    egrnDetails: z.string().trim().nullable().optional(),
  })
  .refine((data) => canAssignRole(data.role, data.isMember), {
    message: 'Членом правления можно назначить только члена ГСК (isMember = true)',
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
 * Назначение роли. 338-ФЗ: BOARD_MEMBER доступен только пользователям с isMember = true.
 * Проверка дублируется на бэкенде в UsersService.updateRole.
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
    isMember: z.boolean(),
  })
  .refine((data) => canAssignRole(data.role, data.isMember), {
    message: 'Членом правления можно назначить только члена ГСК (isMember = true)',
    path: ['role'],
  });

export type CreateUserDto = z.infer<typeof createUserSchema>;
export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;
export type UpdateRoleDto = z.infer<typeof updateRoleSchema>;
