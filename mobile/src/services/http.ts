import { API_URL } from '@/config/env';
import { useNetwork } from '@/store/network';
import { errorText, localeTag, t, useI18n } from '@/i18n';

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
  let code = 'UNKNOWN_ERROR';
  let message = '';
  let details: unknown;
  let parsed = false;
  try {
    const data = await res.json();
    if (data?.error) {
      parsed = true;
      code = data.error.code ?? code;
      message = data.error.message ?? message;
      details = data.error.details;
    }
  } catch {
    // ignore non-JSON error bodies (proxy pages, HTML 502/503...)
  }
  if (!parsed) {
    // The backend did not send its JSON error: pick a code from the HTTP status.
    if (res.status >= 500) code = 'SERVER_ERROR';
    else if (res.status === 401) code = 'UNAUTHORIZED';
    else if (res.status === 403) code = 'FORBIDDEN';
    else if (res.status === 404) code = 'NOT_FOUND';
    else if (res.status === 429) code = 'RATE_LIMITED';
    else if (res.status === 400) code = 'BAD_REQUEST';
  }
  return new ApiError(res.status, code, message, details);
}

// Render can take several seconds to wake up a sleeping instance.
const REQUEST_TIMEOUT_MS = 30_000;

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, query, auth = true, signal } = options;
  const url = buildUrl(path, query);
  const doFetch = async (token: string | null) => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Language': localeTag(useI18n.getState().language),
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth && token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      useNetwork.getState().setOnline();
      return response;
    } catch (err) {
      if (timedOut) {
        useNetwork.getState().setOffline(true, 'server_unreachable');
        throw new ApiError(0, 'TIMEOUT', errorText('TIMEOUT') ?? t('errTimeout'));
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
    }
  };

  let token = auth ? authHandlers.getAccessToken() : null;
  let res: Response;
  try {
    res = await doFetch(token);
    // On 401, refresh the session once (single-flight) and retry the request.
    if (res.status === 401 && auth) {
      const error = await parseError(res);
      const newToken = await authHandlers.onUnauthorized(error);
      if (newToken) {
        token = newToken;
        res = await doFetch(token);
      }
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if ((error as { name?: string })?.name === 'AbortError') throw error;
    const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    useNetwork.getState().setOffline(true, browserOffline ? 'offline' : 'server_unreachable');
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      // eslint-disable-next-line no-console
      console.warn(`[API] Requête impossible vers ${url}`, error);
    }
    const networkCode = browserOffline ? 'OFFLINE' : 'NETWORK_ERROR';
    throw new ApiError(0, networkCode, errorText(networkCode) ?? t('errNetwork'));
  }

  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError(res.status, 'INVALID_RESPONSE', errorText('INVALID_RESPONSE') ?? t('errInvalidResponse'));
  }
}

/** Normalize any error into a user-readable message in the active language. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // Use the localised message for the error code; never fall back to a raw
    // server message that may be in the other language.
    return errorText(error.code) ?? t('errGeneric');
  }
  // Never surface a raw (possibly other-language) JavaScript error message.
  return t('errGeneric');
}

export function errorCode(error: unknown): string | null {
  return error instanceof ApiError ? error.code : null;
}
