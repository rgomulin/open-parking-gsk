/**
 * Вместо браузерного `window.dispatchEvent` — маленькая шина событий в памяти.
 * Бэкенд остаётся единственным источником истины: при 403 PDN_CONSENT_* кабинет
 * закрывается и показывается модалка согласия без перезапуска приложения.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

export function subscribeConsentRequired(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitConsentRequired(): void {
  listeners.forEach((listener) => listener());
}
