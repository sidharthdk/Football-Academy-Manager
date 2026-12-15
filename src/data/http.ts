export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type TokenGetter = () => Promise<string | null>;

let accessTokenGetter: TokenGetter | null = null;

/** Registers the active auth token provider (Clerk `getToken` or dev-local token). */
export function setAccessTokenGetter(getter: TokenGetter | null): void {
  accessTokenGetter = getter;
}

function resolveBaseUrl(): string {
  const raw = import.meta.env.VITE_API_BASE_URL?.trim() ?? '';
  return raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    fields?: Record<string, string>;
    requestId?: string;
  };
}

/**
 * Typed fetch wrapper against the Football Academy Manager `/api/v1/*` backend.
 * Attaches the active Bearer token and parses structured `{ error }` payloads.
 */
export async function apiFetch<T>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const { json, headers: initHeaders, ...rest } = init;
  const headers = new Headers(initHeaders);
  headers.set('Accept', 'application/json');

  if (json !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  if (accessTokenGetter) {
    const token = await accessTokenGetter();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const url = `${resolveBaseUrl()}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      headers,
      body: json !== undefined ? JSON.stringify(json) : rest.body,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Could not reach the academy server. Check your connection and try again.',
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? ((await response.json()) as ApiErrorPayload & T) : null;

  if (!response.ok) {
    const errObj = payload?.error;
    throw new ApiError(
      response.status,
      errObj?.code ?? `HTTP_${response.status}`,
      errObj?.message ?? `Request failed (${response.status}). Please try again.`,
      errObj?.fields,
      errObj?.requestId,
    );
  }

  return (payload ?? undefined) as T;
}
