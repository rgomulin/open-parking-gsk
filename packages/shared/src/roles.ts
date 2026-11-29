/**
 * Роли пользователей. Значения должны совпадать с enum UserRole в Prisma-схеме.
 * USER — пайщик/собственник, BOARD_MEMBER — член правления,
 * CHAIRMAN — председатель, ACCOUNTANT — бухгалтер,
 * ADMIN — администратор, SECURITY — охрана/диспетчер.
 */
export const UserRole = {
  USER: 'USER',
  BOARD_MEMBER: 'BOARD_MEMBER',
  CHAIRMAN: 'CHAIRMAN',
  ACCOUNTANT: 'ACCOUNTANT',
  ADMIN: 'ADMIN',
  SECURITY: 'SECURITY',
} as const;

export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const USER_ROLES = Object.values(UserRole);

/**
 * Признаки лица хранятся независимо: сотрудник может быть членом ГСК или собственником.
 * MEMBER — член ГСК, OWNER_NON_MEMBER — собственник без членства, STAFF — работа в ГСК.
 * Несовместимы только MEMBER и OWNER_NON_MEMBER (проверяется и в БД).
 */
export const PersonFlag = {
  MEMBER: 'MEMBER',
  OWNER_NON_MEMBER: 'OWNER_NON_MEMBER',
  STAFF: 'STAFF',
} as const;
export type PersonFlag = (typeof PersonFlag)[keyof typeof PersonFlag];
export const PERSON_FLAGS = Object.values(PersonFlag);

export interface PersonFlags {
  isMember: boolean;
  isOwnerNonMember: boolean;
  isStaff: boolean;
}

/** Член ГСК: голосует в MEMBERS_ONLY, платит членский взнос. */
export function isGskMember(flags: PersonFlags): boolean {
  return flags.isMember;
}

/** Собственник: член ГСК или владелец места без членства. Голосует в ALL_OWNERS. */
export function isOwner(flags: PersonFlags): boolean {
  return flags.isMember || flags.isOwnerNonMember;
}

/** Роли, которым доступна панель управления (в разных объёмах). */
export const ADMIN_PANEL_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.ACCOUNTANT,
  UserRole.BOARD_MEMBER,
];

/** Роли, которые могут назначать роли другим пользователям. Только ADMIN. */
export const ROLE_MANAGER_ROLES: UserRole[] = [UserRole.ADMIN];

/** Роли, работающие с заявками (просмотр и обработка). Бухгалтер — нет. */
export const TICKET_MODERATOR_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
  UserRole.SECURITY,
];

/** Роли, имеющие доступ к заседаниям правления. Бухгалтер — нет. */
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

/** Просмотр ведомости показаний: правление, председатель, бухгалтер и администратор. */
export const METER_REPORT_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.ACCOUNTANT,
  UserRole.BOARD_MEMBER,
];

/** Корректировка показаний (в том числе после срока сдачи, но до оплаты квитанции). */
export const METER_EDITOR_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.ACCOUNTANT,
];

/**
 * Финансы: платежи, начисления, реквизиты и тарифы (Спринт 3).
 * Председатель добавлен по ТЗ Спринта 3; системные технические настройки
 * остаются только за ADMIN.
 */
export const FINANCE_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.ACCOUNTANT,
];

/** Роли, которые формируют начисления и управляют целевыми фондами. */
export const BILLING_EDITOR_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.ACCOUNTANT,
];

/** Полное редактирование настроек ГСК (включая тарифы и реквизиты). */
export const SETTINGS_EDITOR_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.ACCOUNTANT,
];

/** Срок сдачи показаний могут менять администратор, председатель и бухгалтер. */
export const DEADLINE_EDITOR_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.ACCOUNTANT,
];

/** Модерация доски объявлений: правление, председатель и администратор. */
export const AD_MODERATOR_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
];

/**
 * Обращения «Мешает выехать» доступны руководству паркинга: это не переписка,
 * тайны сообщений нет, правление должно видеть все возникающие проблемы.
 * Охрана отправляет уведомления, но не читает общий журнал обращений.
 */
export const VEHICLE_ALERT_VIEWER_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
];

/** Роли, которые могут готовить пакеты документов для выбранного пайщика. */
export const EVIDENCE_ISSUER_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
];

/**
 * Управление собраниями, доверенностями и документами ГСК (Спринт 4).
 * Бухгалтер и охрана сюда не входят: при наличии своего места бухгалтер
 * участвует в голосовании только через кабинет пайщика (/portal/...).
 */
export const GOVERNANCE_MANAGER_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
];

/** Спринт 7: рабочее место охраны — обходы, нарушения, свои заявки и авто. */
export const SECURITY_ROLES: UserRole[] = [UserRole.SECURITY];

/** Спринт 7: чек-листы обходов создают и меняют администратор и председатель. */
export const MAINTENANCE_EDITOR_ROLES: UserRole[] = [UserRole.ADMIN, UserRole.CHAIRMAN];

/**
 * Обходы ведутся не «для охраны», а для контроля состояния паркинга: журнал обходов,
 * чек-листы и созданные по итогам проверки заявки читает руководство.
 * Редактирование чек-листов остаётся за MAINTENANCE_EDITOR_ROLES.
 */
export const MAINTENANCE_LOG_VIEWER_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
];

/**
 * Спринт 7: предупреждение о блокировке утверждает правление. Охрана только
 * фиксирует нарушение, бухгалтер и рядовой пайщик не участвуют в решении.
 */
export const VIOLATION_APPROVER_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.CHAIRMAN,
  UserRole.BOARD_MEMBER,
];

/** Портал пайщика: все роли, кроме охраны. Бухгалтер-собственник голосует здесь же. */
export const OWNER_PORTAL_ROLES: UserRole[] = USER_ROLES.filter(
  (role) => role !== UserRole.SECURITY,
);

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

/** 338-ФЗ: члена правления можно назначить только члену ГСК (isMember = true). */
export function canAssignRole(role: UserRole, isMember: boolean): boolean {
  // Только BOARD_MEMBER требует членства. Председатель может быть как членом/собственником,
  // так и сторонним сотрудником. STAFF сам по себе прав на голосование не даёт.
  return !(role === UserRole.BOARD_MEMBER && !isMember);
}
