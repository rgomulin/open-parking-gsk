/**
 * Легкий модуль без тяжёлых зависимостей: импортируется обычной (не демо) сборкой.
 * Всё остальное демо-состояние подгружается динамически только при VITE_DEMO_MODE=true.
 */
export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';
/** Маркер полноценного демо с настоящим бэкендом (VITE_DEMO_BADGE=true). */
export const DEMO_FULL_MODE = import.meta.env.VITE_DEMO_BADGE === 'true';
/** Название в лёгком и полном демо; в кавычках — везде, где показывается пользователю. */
export const DEMO_APP_NAME = '«мой демо-паркинг»';
/** Боевое название сохраняем только вне демо-сборок. */
export const APP_NAME = DEMO_MODE || DEMO_FULL_MODE ? DEMO_APP_NAME : 'ГСК Паркинг';
export const DEMO_BASE_PATH = import.meta.env.BASE_URL || '/';
export const DEMO_STORAGE_KEY = 'gsk_demo_state_v1';
export const DEMO_PASSWORD = 'Demo12345!';
/** Лёгкое демо на GitHub Pages — запасной адрес, если полный стенд недоступен. */
export const LIGHT_DEMO_URL = 'https://rgomulin.github.io/opengsk/';
/** Контакт для заказа персонального сайта ГСК и обратной связи. */
export const CONTACT_EMAIL = 'opengsk@yandex.ru';

/** Вымышленные логины страницы быстрого входа (не содержат реальных ПДн). */
export const DEMO_QUICK_LOGIN = [
  { role: 'Администратор', login: 'admin@demo.invalid', phone: '+70000000001' },
  { role: 'Правление', login: 'board@demo.invalid', phone: '+70000000002' },
  { role: 'Охрана', login: 'security@demo.invalid', phone: '+70000000003' },
  { role: 'Пайщик-член ГСК', login: 'member@demo.invalid', phone: '+70000000004' },
  { role: 'Член без ЕГРН', login: 'member2@demo.invalid', phone: '+70000000005' },
  { role: 'Собственник-нечлен', login: 'owner@demo.invalid', phone: '+70000000006' },
  { role: 'Председатель', login: 'chairman@demo.invalid', phone: '+70000000007' },
  { role: 'Бухгалтер', login: 'accountant@demo.invalid', phone: '+70000000008' },
  { role: 'Сотрудник-собственник', login: 'staff-owner@demo.invalid', phone: '+70000000009' },
  { role: 'Сотрудник-член ГСК', login: 'staff-member@demo.invalid', phone: '+70000000010' },
];

/** Удаление состояния; страница перезагружается и кэш модуля создаётся заново. */
export function resetDemoState(): void {
  try {
    localStorage.removeItem(DEMO_STORAGE_KEY);
  } catch {
    // Приватный режим — ничего делать не нужно.
  }
}
