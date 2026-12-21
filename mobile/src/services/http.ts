import { API_URL } from '@/config/env';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type QueryValue = string | number | boolean | null | undefined;

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, QueryValue>;
  auth?: boolean;
  signal?: AbortSignal;
};

type AuthHandlers = {
  getAccessToken: () => string | null;
  onUnauthorized: (error: ApiError) => Promise<string | null> | string | null;
};

let authHandlers: AuthHandlers = {
  getAccessToken: () => null,
  onUnauthorized: () => null,
};

export function setAuthHandlers(handlers: AuthHandlers) {
  authHandlers = handlers;
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = `${API_URL}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const parts: string[] = [];
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.length > 0 ? `${url}?${parts.join('&')}` : url;
}

async function parseError(res: Response): Promise<ApiError> {
  let code = 'NETWORK_ERROR';
  let message = 'Une erreur est survenue. Réessaie plus tard.';
  let details: unknown;
  try {
    const data = await res.json();
    if (data?.error) {
      code = data.error.code ?? code;
      message = data.error.message ?? message;
      details = data.error.details;
    }
  } catch {
    // ignore non-JSON error bodies
  }
  return new ApiError(res.status, code, message, details);
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, auth = true, signal } = options;
  const doFetch = async (token: string | null) => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && token) headers.Authorization = `Bearer ${token}`;
    return fetch(buildUrl(path, query), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  };

  let token = auth ? authHandlers.getAccessToken() : null;
  let res: Response;
  try {
    res = await doFetch(token);
    if (res.status === 401 && auth) {
      const newToken = await authHandlers.onUnauthorized(await parseError(res));
      if (newToken) {
        token = newToken;
        res = await doFetch(token);
      }
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if ((error as { name?: string })?.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Connexion impossible. Vérifie ta connexion internet puis réessaie.');
  }

  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(res.status, 'INVALID_RESPONSE', 'Réponse du serveur illisible.');
  }
}

/** Normalize any error into a user-readable French message. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Une erreur est survenue. Réessaie plus tard.';
}

export function errorCode(error: unknown): string | null {
  return error instanceof ApiError ? error.code : null;
}
