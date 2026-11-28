import { UserRole } from './roles';
import { phoneSchema } from './schemas/auth';
import { registryImportRowSchema } from './schemas/registry';
import type { RegistryImportRowDto, RegistryPreview, RegistryPreviewRow } from './schemas/registry';

/**
 * Спринт 9.4: разбор строк XLSX в нормализованные записи реестра.
 * Функция чистая и переиспользуется и API, и лёгким демо — правила импорта одинаковы.
 */

type RawRow = Record<string, unknown>;

const HEADERS: Record<keyof Omit<RegistryImportRowDto, never>, string[]> = {
  fullName: ['фио', 'фамилияимяотчество', 'fio', 'fullname'],
  phone: ['телефон', 'тел', 'mobile', 'phone'],
  email: ['email', 'почта', 'электроннаяпочта', 'mail'],
  role: ['роль', 'role', 'должность'],
  isMember: ['членгск', 'членскооператива', 'ismember'],
  isOwnerNonMember: ['собственникбезчленства', 'собственникнечлен', 'isownernonmember'],
  isStaff: ['сотрудник', 'isstaff', 'штат'],
  egrnDetails: ['егрн', 'реквизитыегрн', 'egrn'],
  spotNumber: ['номерместа', 'место', 'машинноместо', 'spotnumber'],
  level: ['уровень', 'этаж', 'level'],
  areaSqm: ['площадьм', 'площадь', 'area'],
};

const ROLE_ALIASES: Record<string, UserRole> = {
  пайщик: UserRole.USER,
  собственник: UserRole.USER,
  user: UserRole.USER,
  правление: UserRole.BOARD_MEMBER,
  'членправления': UserRole.BOARD_MEMBER,
  boardmember: UserRole.BOARD_MEMBER,
  председатель: UserRole.CHAIRMAN,
  chairman: UserRole.CHAIRMAN,
  бухгалтер: UserRole.ACCOUNTANT,
  accountant: UserRole.ACCOUNTANT,
  администратор: UserRole.ADMIN,
  admin: UserRole.ADMIN,
  охрана: UserRole.SECURITY,
  security: UserRole.SECURITY,
};

const TRUE_VALUES = ['1', 'да', 'yes', 'true', '✓', 'x', '+', 'v'];
const FALSE_VALUES = ['', '0', 'нет', 'no', 'false', '-'];

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function fieldValue(raw: RawRow, field: keyof RegistryImportRowDto): string {
  const aliases = HEADERS[field] ?? [];
  for (const [header, value] of Object.entries(raw)) {
    const key = normalizeHeader(header);
    if (aliases.some((alias) => alias === key || key.includes(alias))) {
      return value === null || value === undefined ? '' : String(value).trim();
    }
  }
  return '';
}

function parseFlag(raw: RawRow, field: 'isMember' | 'isOwnerNonMember' | 'isStaff'): boolean | null {
  const value = fieldValue(raw, field).toLowerCase();
  if (TRUE_VALUES.includes(value)) return true;
  if (FALSE_VALUES.includes(value)) return false;
  return null;
}

function parseRole(value: string): UserRole | null {
  const normalized = normalizeHeader(value);
  if ((Object.values(UserRole) as string[]).includes(value.toUpperCase())) {
    return value.toUpperCase() as UserRole;
  }
  return ROLE_ALIASES[normalized] ?? null;
}

/** Разбирает массив объектов «шапка → значение», полученных из первого листа XLSX. */
export function parseRegistryRows(rawRows: RawRow[]): RegistryPreview {
  const rows: RegistryPreviewRow[] = [];
  let invalidRows = 0;

  rawRows.forEach((raw, index) => {
    if (Object.values(raw).every((value) => value === '' || value === null || value === undefined)) {
      return;
    }
    const errors: string[] = [];
    const rawPhone = fieldValue(raw, 'phone');
    let phone: string | null = null;
    if (rawPhone) {
      const parsedPhone = phoneSchema.safeParse(rawPhone);
      if (parsedPhone.success) phone = parsedPhone.data;
      else errors.push(`Телефон: ${parsedPhone.error.issues[0]?.message ?? 'некорректный номер'}`);
    }

    const flagMember = parseFlag(raw, 'isMember');
    const flagOwner = parseFlag(raw, 'isOwnerNonMember');
    const flagStaff = parseFlag(raw, 'isStaff');
    if (flagMember === null) errors.push('«Член ГСК»: ожидается да/нет');
    if (flagOwner === null) errors.push('«Собственник-нечлен»: ожидается да/нет');
    if (flagStaff === null) errors.push('«Сотрудник»: ожидается да/нет');

    const rawRole = fieldValue(raw, 'role');
    const role = parseRole(rawRole) ?? UserRole.USER;
    if (rawRole && !parseRole(rawRole)) errors.push('Роль: неизвестное значение');

    const rawArea = fieldValue(raw, 'areaSqm').replace(',', '.');
    const areaSqm = rawArea || null;

    const candidate = {
      fullName: fieldValue(raw, 'fullName'),
      phone,
      email: fieldValue(raw, 'email').toLowerCase() || null,
      role,
      isMember: flagMember ?? true,
      isOwnerNonMember: flagOwner ?? false,
      isStaff: flagStaff ?? false,
      egrnDetails: fieldValue(raw, 'egrnDetails') || null,
      spotNumber: fieldValue(raw, 'spotNumber') || null,
      level: fieldValue(raw, 'level') || null,
      areaSqm,
    };
    const validated = registryImportRowSchema.safeParse(candidate);
    if (!validated.success) {
      for (const issue of validated.error.issues) {
        errors.push(`${issue.path.join('.') || 'строка'}: ${issue.message}`);
      }
    }
    if (errors.length) invalidRows += 1;
    rows.push({
      ...(validated.success ? validated.data : candidate),
      rowNumber: index + 2, // первая строка — шапка
      errors,
    });
  });

  return {
    totalRows: rows.length,
    validRows: rows.length - invalidRows,
    invalidRows,
    rows: rows.slice(0, 100),
  };
}
