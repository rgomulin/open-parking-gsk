import { z } from 'zod';
import { canAssignRole, UserRole } from '../roles';
import { phoneSchema } from './auth';

/** Признаки лица: STAFF не исключает членство и владение, а MEMBER и OWNER_NON_MEMBER несовместимы. */
const flags = {
  isMember: z.boolean(),
  isOwnerNonMember: z.boolean(),
  isStaff: z.boolean(),
};

const exclusive = (data: {
  isMember: boolean;
  isOwnerNonMember: boolean;
}): boolean => !(data.isMember && data.isOwnerNonMember);

const exclusiveMessage = 'Нельзя быть одновременно членом ГСК и собственником без членства';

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
    ...flags,
    egrnDetails: z.string().trim().nullable().optional(),
  })
  .refine(exclusive, { message: exclusiveMessage, path: ['isOwnerNonMember'] })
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
 * Изменение роли и признаков лица. 338-ФЗ: BOARD_MEMBER только для isMember = true.
 * Проверки дублируются в UsersService и в CHECK-ограничениях БД.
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
    ...flags,
  })
  .refine(exclusive, { message: exclusiveMessage, path: ['isOwnerNonMember'] })
  .refine((data) => canAssignRole(data.role, data.isMember), {
    message: 'Членом правления можно назначить только члена ГСК (isMember = true)',
    path: ['role'],
  });

export type CreateUserDto = z.infer<typeof createUserSchema>;
export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;
export type UpdateRoleDto = z.infer<typeof updateRoleSchema>;
