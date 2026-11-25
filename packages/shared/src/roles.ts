/**
 * Роли пользователей. Значения должны совпадать с enum UserRole в Prisma-схеме.
 * USER — пайщик/собственник, BOARD_MEMBER — член правления,
 * ADMIN — председатель/бухгалтер, SECURITY — охрана/диспетчер.
 */
export const UserRole = {
  USER: 'USER',
  BOARD_MEMBER: 'BOARD_MEMBER',
  CHAIRMAN: 'CHAIRMAN',
  ADMIN: 'ADMIN',
  SECURITY: 'SECURITY',
} as const;

export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const USER_ROLES = Object.values(UserRole);

/** Роли, которым доступна панель управления (в разных объёмах). */
export const ADMIN_PANEL_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
];

/** Роли, которые могут назначать роли другим пользователям. Только ADMIN — полный доступ. */
export const ROLE_MANAGER_ROLES: UserRole[] = [UserRole.ADMIN];

/** Роли, работающие с заявками (просмотр и обработка). */
export const TICKET_MODERATOR_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
  UserRole.SECURITY,
];

/** Роли, имеющие доступ к заседаниям правления. */
export const BOARD_MEETING_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
];

/** Роли, которые могут созывать заседание правления. */
export const BOARD_MEETING_CONVENER_ROLES: UserRole[] = [
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
];

/** Просмотр ведомости показаний счётчиков: правление, председатель и администратор. */
export const METER_REPORT_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
];

/** Ручной ввод и корректировка чужих показаний — только председатель и администратор. */
export const METER_EDITOR_ROLES: UserRole[] = [UserRole.ADMIN, UserRole.CHAIRMAN];

/** Роли, которые могут готовить пакеты документов для выбранного пайщика. */
export const EVIDENCE_ISSUER_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
];

export const FeeCalcMode = {
  FIXED_PER_SPOT: 'FIXED_PER_SPOT',
  PER_SQM: 'PER_SQM',
  HYBRID: 'HYBRID',
} as const;
export type FeeCalcMode = (typeof FeeCalcMode)[keyof typeof FeeCalcMode];

export const VoteWeightMode = {
  BY_AREA: 'BY_AREA',
  BY_SPOT: 'BY_SPOT',
} as const;
export type VoteWeightMode = (typeof VoteWeightMode)[keyof typeof VoteWeightMode];

export const VoterScope = {
  ALL_OWNERS: 'ALL_OWNERS',
  MEMBERS_ONLY: 'MEMBERS_ONLY',
} as const;
export type VoterScope = (typeof VoterScope)[keyof typeof VoterScope];

/** 338-ФЗ: члена правления можно назначить только члену ГСК. */
export function canAssignRole(role: UserRole, isMember: boolean): boolean {
  // Только BOARD_MEMBER ограничен 338-ФЗ. Председатель может быть сторонним
  // (по трудовому договору), но при этом ведёт собрание правления.
  return !(role === UserRole.BOARD_MEMBER && !isMember);
}
