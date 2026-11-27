/**
 * Нормализация госномера по правилам ГСК: кириллица, верхний регистр, без пробелов и дефисов.
 *
 * Российские номера часто вводят латиницей (A123BC777) — такие символы-двойники
 * приводятся к кириллице. Иностранные номера, для которых кириллического двойника
 * нет, сохраняются в верхнем регистре как есть.
 */
const LATIN_TO_CYRILLIC: Record<string, string> = {
  A: 'А',
  B: 'В',
  E: 'Е',
  K: 'К',
  M: 'М',
  H: 'Н',
  O: 'О',
  P: 'Р',
  C: 'С',
  T: 'Т',
  Y: 'У',
  X: 'Х',
};

export function normalizePlateNumber(raw: string): string {
  return raw
    .replace(/[\s\u00a0\-–—]/g, '')
    .toUpperCase()
    .split('')
    .map((char) => LATIN_TO_CYRILLIC[char] ?? char)
    .join('');
}
