/**
 * Ограничения демо-стенда: защита от случайного раздувания реестра и хранилища.
 * Значения можно переопределить в .env на VPS.
 */

function positiveInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

/** Сколько пользователей максимум (в демо использовалось ~10). */
export const DEMO_MAX_USERS = positiveInt('DEMO_MAX_USERS', 40);

/** Сколько байт максимум во всех файлах MinIO (включая фото и сканы). */
export const DEMO_MAX_STORAGE_BYTES = positiveInt('DEMO_MAX_STORAGE_BYTES', 1024 * 1024 * 1024);
