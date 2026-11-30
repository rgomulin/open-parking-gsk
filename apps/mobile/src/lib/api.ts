import * as SecureStore from 'expo-secure-store';
import type { ApiError } from '@gsk/shared';
import { emitConsentRequired } from './consent';

const TOKEN_KEY = 'gsk_token';

/** Адрес бэкенда. На симуляторе и устройстве — полный URL, включая /api. */
export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3001/api'
).replace(/\/$/, '');

export async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string | null): Promise<void> {
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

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
  /** null — явно без токена (вход); undefined — взять сохранённый токен. */
  token?: string | null;
}

function isFormData(body: unknown): body is FormData {
  return typeof FormData !== 'undefined' && body instanceof FormData;
}

async function request(path: string, options: RequestOptions): Promise<Response> {
  const token = options.token === undefined ? await getToken() : options.token;
  const body = options.body;
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(body !== undefined && !isFormData(body) ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : isFormData(body) ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiException(`Не удалось связаться с API (${API_URL}). Проверьте адрес и сеть.`, 0);
  }
  await assertOk(response);
  return response;
}

async function assertOk(response: Response): Promise<void> {
  if (response.ok) return;
  const payload = (await response.json().catch(() => null)) as
    | (Partial<ApiError> & { code?: string })
    | null;
  const message = Array.isArray(payload?.message)
    ? payload.message.join('; ')
    : (payload?.message ?? 'Ошибка запроса');
  if (payload?.code === 'PDN_CONSENT_REQUIRED' || payload?.code === 'PDN_CONSENT_REVOKED') {
    emitConsentRequired();
  }
  throw new ApiException(message, response.status, payload?.code);
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await request(path, options);
  return (await response.json().catch(() => null)) as T;
}

/** Загрузка фото/скана: multipart с uri, name и type — как в браузерном FormData. */
export async function uploadFile<T>(path: string, uri: string, fileName: string, mimeType: string, field = 'photo'): Promise<T> {
  const form = new FormData();
  form.append(field, { uri, name: fileName, type: mimeType } as unknown as Blob);
  return api<T>(path, { method: 'POST', body: form });
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return 'Неизвестная ошибка';
}
