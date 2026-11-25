import type { ApiError } from '@gsk/shared';

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001/api';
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
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  token?: string | null;
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = options.token === undefined ? getToken() : options.token;
  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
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
  return payload as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiException) return error.message;
  if (error instanceof Error) return error.message;
  return 'Неизвестная ошибка';
}
