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
 * Тип лица (338-ФЗ). Это не.role и не «флаг собственника»:
 * MEMBER — член ГСК и владелец машино-места,
 * OWNER — собственник машино-места без членства в ГСК,
 * STAFF — сотрудник ГСК (охрана, бухгалтер, сторонний председатель), не собственник.
 */
export const PersonType = {
  MEMBER: 'MEMBER',
  OWNER: 'OWNER',
  STAFF: 'STAFF',
} as const;
export type PersonType = (typeof PersonType)[keyof typeof PersonType];
export const PERSON_TYPES = Object.values(PersonType);

/** Член ГСК (имеет право голоса в MEMBERS_ONLY и платит членский взнос). */
export function isGskMember(personType: PersonType): boolean {
  return personType === PersonType.MEMBER;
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

/** 338-ФЗ: члена правления можно назначить только члену ГСК (PersonType.MEMBER). */
export function canAssignRole(role: UserRole, personType: PersonType): boolean {
  // Только BOARD_MEMBER ограничен 338-ФЗ. Председатель и бухгалтер могут быть
  // сторонними сотрудниками (по трудовому договору), но не голосуют в MEMBERS_ONLY.
  return !(role === UserRole.BOARD_MEMBER && personType !== PersonType.MEMBER);
}
