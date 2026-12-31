import { ApiError, type ApiErrorKind } from '@/lib/api/errors';

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  signal?: AbortSignal;
  skipAuthRefresh?: boolean;
}

function kindOf(status: number, code?: string): ApiErrorKind {
  if (code === 'VALIDATION_ERROR') return 'validation';
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 429) return 'rate_limit';
  if (status >= 500) return 'server';
  return 'http';
}

async function toApiError(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => null)) as {
    error?: {
      code?: string;
      message?: string;
      details?: unknown;
      requestId?: string;
    };
  } | null;
  const err = body?.error;

  return new ApiError({
    kind: kindOf(response.status, err?.code),
    status: response.status,
    message: err?.message ?? 'Request gagal',
    code: err?.code,
    details: err?.details,
    requestId: err?.requestId,
  });
}

// Single-flight refresh lock ala BizzLab CRM agar request paralel tidak saling menabrak rotasi refresh token.
let refreshPromise: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'X-CSRF-Protection': '1',
        },
        credentials: 'same-origin',
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function rawSend(path: string, options: RequestOptions): Promise<Response> {
  const { method = 'GET', body, headers: extraHeaders, idempotencyKey, signal } =
    options;
  const headers = new Headers({ Accept: 'application/json' });

  if (method !== 'GET') headers.set('X-CSRF-Protection', '1');
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey);
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headers.set(k, v);
    }
  }

  try {
    return await fetch(`/api/v1${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError({
      kind: 'network',
      message: 'Tidak dapat terhubung ke server',
    });
  }
}

export async function apiRequest<T = void>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  let response = await rawSend(path, options);

  if (!response.ok) {
    let error = await toApiError(response);
    const canRefresh =
      error.status === 401 &&
      error.code === 'UNAUTHENTICATED' &&
      !options.skipAuthRefresh;

    if (!canRefresh || !(await refreshSession())) {
      throw error;
    }

    response = await rawSend(path, options);
    if (!response.ok) {
      error = await toApiError(response);
      throw error;
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function apiDownloadBlob(path: string): Promise<{
  blob: Blob;
  filename: string;
}> {
  let response = await rawSend(path, { method: 'GET' });
  if (response.status === 401 && (await refreshSession())) {
    response = await rawSend(path, { method: 'GET' });
  }
  if (!response.ok) {
    throw await toApiError(response);
  }
  const cd = response.headers.get('content-disposition') ?? '';
  const match = cd.match(/filename="([^"]+)"/);
  const filename = match?.[1] ?? 'document';
  const blob = await response.blob();
  return { blob, filename };
}
