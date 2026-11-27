import { handleDemoRequest } from './handler';

export { DEMO_MODE, DEMO_BASE_PATH, DEMO_PASSWORD, DEMO_QUICK_LOGIN, resetDemoState } from './flag';

export interface DemoRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  token?: string | null;
}

/** Возвращает такой же Response, как настоящий fetch, чтобы не менять обработку ошибок. */
export async function demoFetch(path: string, options: DemoRequestOptions): Promise<Response> {
  const result = await handleDemoRequest(path, options);
  if (result.blob) {
    return new Response(result.blob, {
      status: result.status,
      headers: { 'Content-Type': result.blob.type || 'application/octet-stream' },
    });
  }
  if (result.body === undefined) return new Response(null, { status: result.status });
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
