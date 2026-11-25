import { z } from 'zod';
import { UserRole, canAssignRole } from '../roles';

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
      UserRole.ADMIN,
      UserRole.SECURITY,
    ]),
    isMember: z.boolean(),
  })
  .refine((data) => canAssignRole(data.role, data.isMember), {
    message:
      'Членом правления или председателем можно назначить только члена ГСК (isMember = true)',
    path: ['role'],
  });

export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;
export type UpdateRoleDto = z.infer<typeof updateRoleSchema>;
