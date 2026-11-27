import { createInitialState, DEMO_STATE_VERSION } from './data';
import { DEMO_STORAGE_KEY } from './flag';
import type { DemoState } from './types';

let cache: DemoState | null = null;

/** Состояние демо живёт только в браузере: бэкенд, PostgreSQL и MinIO не нужны. */
export function getDemoState(): DemoState {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed.version === DEMO_STATE_VERSION) {
        cache = parsed;
        return cache;
      }
    }
  } catch {
    // Повреждённые данные или приватный режим — начинаем с чистого демо-набора.
  }
  cache = createInitialState();
  saveDemoState(cache);
  return cache;
}

export function saveDemoState(state: DemoState): void {
  cache = state;
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Переполнение localStorage не должно ломать демонстрацию: состояние остаётся в памяти.
  }
}

export function demoId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Простой детерминированный хэш для мок-подписи бюллетеня (не криптография). */
export function demoHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `demo-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}
