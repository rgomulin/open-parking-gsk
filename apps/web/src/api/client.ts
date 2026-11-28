import type { ApiError } from '@gsk/shared';
import { DEMO_MODE } from './demo/flag';

export const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001/api';
const TOKEN_KEY = 'gsk_token';

/** Событие: сервер сообщил, что согласие 152-ФЗ отсутствует или отозвано. */
export const PDN_CONSENT_REQUIRED_EVENT = 'gsk:pdn-consent-required';

export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY);

export const setToken = (token: string | null): void => {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
};

export class ApiException extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiException';
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string | null;
}

const isFormData = (body: unknown): body is FormData =>
  typeof FormData !== 'undefined' && body instanceof FormData;

async function request(path: string, options: RequestOptions): Promise<Response> {
  const token = options.token === undefined ? getToken() : options.token;
  const body = options.body;
  // В демо-сборке все запросы обслуживает локальный мок-слой: сервер не нужен.
  // Динамический импорт не тащит мок-данные в обычную production-сборку.
  if (DEMO_MODE) {
    const { demoFetch } = await import('./demo');
    return demoFetch(path, { method: options.method, body, token });
  }
  try {
    return await fetch(`${BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        // FormData сам выставляет boundary — переопределять Content-Type нельзя.
        ...(body !== undefined && !isFormData(body) ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : isFormData(body) ? body : JSON.stringify(body),
    });
  } catch (error) {
    // Типичная причина "Failed to fetch" в браузере — не запущенный API или неверный VITE_API_URL.
    throw new ApiException(
      `Не удалось связаться с API (${BASE_URL}). Проверьте, что бэкенд запущен и VITE_API_URL указан верно.`,
      0,
    );
  }
}

async function assertOk(response: Response): Promise<void> {
  if (response.ok) return;
  const payload: unknown = await response.json().catch(() => null);
  const error = payload as Partial<ApiError> & { code?: string } | null;
  const message = Array.isArray(error?.message)
    ? error.message.join('; ')
    : (error?.message ?? 'Ошибка запроса');
  if (error?.code === 'PDN_CONSENT_REQUIRED' || error?.code === 'PDN_CONSENT_REVOKED') {
    // Бэкенд — единственный источник истины: закрываем кабинет без ожидания F5.
    window.dispatchEvent(new CustomEvent(PDN_CONSENT_REQUIRED_EVENT));
  }
  throw new ApiException(message, response.status, error?.code);
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await request(path, options);
  await assertOk(response);
  return (await response.json().catch(() => null)) as T;
}

/** Бинарный ответ (например, .xlsx-ведомость) с той же авторизацией и обработкой ошибок. */
export async function apiBlob(path: string, options: RequestOptions = {}): Promise<Blob> {
  const response = await request(path, options);
  await assertOk(response);
  return response.blob();
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiException) return error.message;
  if (error instanceof Error) return error.message;
  return 'Неизвестная ошибка';
}
