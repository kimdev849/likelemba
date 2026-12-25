import { useSyncExternalStore } from 'react';

export type AdminUser = {
  id: string;
  phone: string;
  email: string | null;
  firstName: string | null;
  lastName: string | null;
  role: 'MEMBER' | 'ADMIN';
  status: string;
  createdAt: string;
};

export type Session = {
  accessToken: string;
  refreshToken: string;
  user: AdminUser;
};

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api/v1';
const STORAGE_KEY = 'likelemba_admin_session';

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function readStored(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed?.accessToken || !parsed?.refreshToken || !parsed?.user) return null;
    return parsed;
  } catch {
    return null;
  }
}

let current: Session | null = readStored();
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function getSession(): Session | null {
  return current;
}

export function setSession(session: Session | null) {
  current = session;
  if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  else localStorage.removeItem(STORAGE_KEY);
  emit();
}

export function useSession(): Session | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

async function parseError(res: Response): Promise<ApiError> {
  let code = `HTTP_${res.status}`;
  let message = `Erreur ${res.status}`;
  let details: unknown;
  try {
    const body = await res.json();
    if (body?.error) {
      code = body.error.code ?? code;
      message = body.error.message ?? message;
      details = body.error.details;
    }
  } catch {
    // non-JSON response
  }
  return new ApiError(res.status, code, message, details);
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
};

async function rawFetch(path: string, options: RequestOptions, token?: string | null) {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${API_BASE}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });
}

let refreshInFlight: Promise<boolean> | null = null;

async function tryRefresh(): Promise<boolean> {
  const session = getSession();
  if (!session?.refreshToken) return false;
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const res = await rawFetch('/auth/refresh', {
          method: 'POST',
          body: { refreshToken: session.refreshToken },
        });
        if (!res.ok) return false;
        const json = await res.json();
        const data = json.data;
        const latest = getSession();
        if (!latest || !data?.accessToken || !data?.refreshToken) return false;
        setSession({ ...latest, accessToken: data.accessToken, refreshToken: data.refreshToken });
        return true;
      } catch {
        return false;
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

export async function api<T = any>(path: string, options: RequestOptions = {}): Promise<T> {
  const auth = options.auth !== false;
  const session = getSession();
  let res = await rawFetch(path, options, auth ? session?.accessToken : null);
  if (res.status === 401 && auth && session?.refreshToken) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      res = await rawFetch(path, options, getSession()?.accessToken ?? null);
    } else {
      setSession(null);
    }
  }
  if (!res.ok) throw await parseError(res);
  const json = await res.json();
  return json as T;
}

/** Update the signed-in admin's own email and/or password. */
export async function updateMe(input: {
  currentPassword: string;
  email?: string | null;
  newPassword?: string;
}): Promise<AdminUser> {
  const res = await api<{ data: { user: AdminUser } }>('/auth/me', {
    method: 'PATCH',
    body: input,
  });
  const user = res.data.user;
  const session = getSession();
  if (session) setSession({ ...session, user });
  return user;
}

/** Verify the stored session against the API (role + account status). */
export async function verifySession(): Promise<AdminUser | null> {
  const session = getSession();
  if (!session) return null;
  try {
    const res = await api<{ data: { user: AdminUser } }>('/auth/me');
    if (res.data.user.role !== 'ADMIN' || res.data.user.status !== 'ACTIVE') {
      setSession(null);
      return null;
    }
    setSession({ ...session, user: res.data.user });
    return res.data.user;
  } catch {
    return null;
  }
}

export async function logout() {
  const session = getSession();
  try {
    if (session?.refreshToken) {
      await rawFetch('/auth/logout', { method: 'POST', body: { refreshToken: session.refreshToken } }, session.accessToken);
    }
  } catch {
    // ignore network error on logout
  }
  setSession(null);
}
