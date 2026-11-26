/**
 * Короткое обращение к пользователю для приветствия в личном кабинете.
 * Порядок: Имя+Отчество → полное имя → сокращённое имя с фамилией → фамилия.
 * Ролевые пояснения в скобках («(администратор)») в расчёт не берутся.
 */
export function greetingName(fullName: string | null | undefined): string {
  const cleaned = (fullName ?? '')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  const [surname = '', name, patronymic] = cleaned.split(' ');

  if (name && patronymic && isFullName(name) && isFullName(patronymic)) {
    return `${name} ${patronymic}`;
  }
  if (name && isFullName(name)) return name;
  if (name && surname) return `${initial(name)} ${surname}`.trim();
  return surname || cleaned;
}

function isFullName(value: string): boolean {
  return value.replace(/\./g, '').trim().length > 1;
}

function initial(value: string): string {
  const letters = value.replace(/\./g, '').trim();
  return letters ? `${letters[0]}.` : '';
}
