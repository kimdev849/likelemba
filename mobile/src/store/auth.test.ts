import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const secureStore = new Map<string, string>();

vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(async (key: string) => secureStore.get(key) ?? null),
  setItemAsync: vi.fn(async (key: string, value: string) => {
    secureStore.set(key, value);
  }),
  deleteItemAsync: vi.fn(async (key: string) => {
    secureStore.delete(key);
  }),
}));

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));

vi.mock('@/store/network', () => ({
  useNetwork: {
    getState: () => ({
      setOnline: () => undefined,
      setOffline: () => undefined,
    }),
  },
}));

import { authApi } from '@/services/api';
import { apiRequest } from '@/services/http';
import { initAuthBridge, useAuth } from '@/store/auth';
import type { User } from '@/types/api';

const USER: User = {
  id: 'user-1',
  phone: '+242061234567',
  firstName: 'Alice',
  lastName: 'Mbo',
  phoneVerified: true,
  avatarUrl: null,
  role: 'MEMBER',
  status: 'ACTIVE',
  countryCode: 'CG',
  createdAt: '2026-01-01T00:00:00.000Z',
  needsProfile: false,
};

type SeenRequest = { path: string; method: string; authorization: string | null; body: any };
let seen: SeenRequest[] = [];
let validAccess = new Set<string>();
let validRefresh = new Set<string>();
let networkDown = false;
let tokenCounter = 0;

/** Minimal Response-compatible object for the HTTP layer. */
function json(status: number, payload: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  } as unknown as Response;
}
const ok = (data: unknown) => json(200, { data });
const fail = (status: number, code: string, message: string) => json(status, { error: { code, message } });

function installFetch() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown, init: any = {}) => {
      const path = new URL(String(input)).pathname.replace(/^\/api\/v1/, '');
      const method = String(init.method ?? 'GET').toUpperCase();
      const headers = (init.headers ?? {}) as Record<string, string>;
      const authorization = headers.Authorization ?? headers.authorization ?? null;
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      seen.push({ path, method, authorization, body });
      if (networkDown) throw new TypeError('Network request failed');

      const bearer = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;
      const authed = () => Boolean(bearer && validAccess.has(bearer));
      const requireToken = () => {
        if (!authorization?.startsWith('Bearer ')) return fail(401, 'UNAUTHORIZED', 'Authentification requise.');
        if (!authed()) return fail(401, 'INVALID_TOKEN', 'Session expirée ou invalide.');
        return null;
      };

      if (method === 'POST' && path === '/auth/login') {
        if (body?.password !== 'BonMotDePasse1') {
          return fail(401, 'INVALID_CREDENTIALS', 'Numéro de téléphone ou mot de passe incorrect.');
        }
        tokenCounter += 1;
        const accessToken = `access-${tokenCounter}`;
        const refreshToken = `refresh-${tokenCounter}`;
        validAccess.add(accessToken);
        validRefresh.add(refreshToken);
        return ok({
          accessToken,
          refreshToken,
          accessTokenExpiresIn: 900,
          refreshTokenExpiresIn: 2592000,
          user: USER,
          isNewUser: false,
          needsProfile: false,
        });
      }
      if (method === 'POST' && path === '/auth/refresh') {
        if (!validRefresh.has(body?.refreshToken)) {
          return fail(401, 'SESSION_REVOKED', 'Session expirée. Reconnecte-toi.');
        }
        validRefresh.delete(body.refreshToken);
        tokenCounter += 1;
        const accessToken = `access-${tokenCounter}`;
        const refreshToken = `refresh-${tokenCounter}`;
        validAccess.add(accessToken);
        validRefresh.add(refreshToken);
        return ok({ accessToken, refreshToken, accessTokenExpiresIn: 900, refreshTokenExpiresIn: 2592000 });
      }
      if (method === 'POST' && path === '/auth/logout') {
        if (body?.refreshToken) validRefresh.delete(body.refreshToken);
        return ok({ ok: true });
      }
      if (method === 'GET' && path === '/users/me') {
        const denied = requireToken();
        if (denied) return denied;
        return ok({ user: USER });
      }
      if (method === 'GET' && (path === '/me/home' || path === '/groups')) {
        const denied = requireToken();
        if (denied) return denied;
        return ok(path === '/me/home' ? { summary: {} } : { groups: [] });
      }
      return fail(404, 'ROUTE_NOT_FOUND', 'Route introuvable.');
    }),
  );
}

function seedSession(accessToken: string, refreshToken: string) {
  secureStore.set('likelemba_access_token', accessToken);
  secureStore.set('likelemba_refresh_token', refreshToken);
  validAccess.add(accessToken);
  validRefresh.add(refreshToken);
}

beforeEach(() => {
  secureStore.clear();
  seen = [];
  validAccess = new Set();
  validRefresh = new Set();
  networkDown = false;
  tokenCounter = 0;
  useAuth.setState({ status: 'loading', user: null, accessToken: null, refreshToken: null, pendingSignup: null });
  installFetch();
  initAuthBridge();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Session mobile', () => {
  it('connecte avec téléphone + mot de passe et envoie le Bearer aux appels suivants', async () => {
    const login = await authApi.login('+242061234567', 'BonMotDePasse1');
    await useAuth.getState().applySession({
      user: login.user,
      accessToken: login.accessToken,
      refreshToken: login.refreshToken,
    });

    expect(useAuth.getState().status).toBe('authenticated');
    expect(useAuth.getState().accessToken).toBe(login.accessToken);
    expect(secureStore.get('likelemba_access_token')).toBe(login.accessToken);
    expect(secureStore.get('likelemba_refresh_token')).toBe(login.refreshToken);

    const meCall = seen.find((r) => r.path === '/users/me');
    expect(meCall?.authorization).toBe(`Bearer ${login.accessToken}`);

    await apiRequest('/me/home');
    const homeCall = seen.filter((r) => r.path === '/me/home').at(-1);
    expect(homeCall?.authorization).toBe(`Bearer ${login.accessToken}`);
    expect(seen.some((r) => r.path === '/auth/refresh')).toBe(false);
  });

  it('restaure la session au démarrage et envoie le jeton stocké dès la première requête', async () => {
    seedSession('access-seed', 'refresh-seed');

    await useAuth.getState().hydrate();

    expect(useAuth.getState().status).toBe('authenticated');
    expect(useAuth.getState().user?.firstName).toBe('Alice');
    expect(seen).toHaveLength(1);
    expect(seen[0].path).toBe('/users/me');
    expect(seen[0].authorization).toBe('Bearer access-seed');
    expect(seen.some((r) => r.path === '/auth/refresh')).toBe(false);
    expect(secureStore.get('likelemba_access_token')).toBe('access-seed');
    expect(secureStore.get('likelemba_refresh_token')).toBe('refresh-seed');
  });

  it('renouvelle automatiquement une session expirée (401 puis refresh puis nouvel essai)', async () => {
    seedSession('access-expired', 'refresh-seed');
    validAccess.delete('access-expired');

    await useAuth.getState().hydrate();

    expect(useAuth.getState().status).toBe('authenticated');
    expect(seen.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /users/me',
      'POST /auth/refresh',
      'GET /users/me',
    ]);
    expect(seen[0].authorization).toBe('Bearer access-expired');
    const newAccess = useAuth.getState().accessToken;
    expect(newAccess).not.toBe('access-expired');
    expect(seen[2].authorization).toBe(`Bearer ${newAccess}`);
    expect(secureStore.get('likelemba_access_token')).toBe(newAccess);
    expect(secureStore.get('likelemba_refresh_token')).toBe(useAuth.getState().refreshToken);
  });

  it('garde la session si le serveur est injoignable au démarrage', async () => {
    seedSession('access-seed', 'refresh-seed');
    networkDown = true;

    await useAuth.getState().hydrate();

    expect(useAuth.getState().status).toBe('authenticated');
    expect(useAuth.getState().accessToken).toBe('access-seed');
    expect(useAuth.getState().refreshToken).toBe('refresh-seed');
    expect(secureStore.get('likelemba_access_token')).toBe('access-seed');
    expect(secureStore.get('likelemba_refresh_token')).toBe('refresh-seed');
  });

  it('déconnecte et efface SecureStore quand le refresh est refusé', async () => {
    seedSession('access-expired', 'refresh-revoked');
    validAccess.delete('access-expired');
    validRefresh.delete('refresh-revoked');

    await useAuth.getState().hydrate();

    expect(useAuth.getState().status).toBe('anonymous');
    expect(useAuth.getState().accessToken).toBeNull();
    expect(secureStore.get('likelemba_access_token')).toBeUndefined();
    expect(secureStore.get('likelemba_refresh_token')).toBeUndefined();
    expect(seen.map((r) => `${r.method} ${r.path}`)).toEqual([
      'GET /users/me',
      'POST /auth/refresh',
      'POST /auth/logout',
    ]);
  });

  it('ne lance qu’un seul refresh pour des 401 simultanés', async () => {
    seedSession('access-expired', 'refresh-seed');
    validAccess.delete('access-expired');
    useAuth.setState({
      status: 'authenticated',
      user: USER,
      accessToken: 'access-expired',
      refreshToken: 'refresh-seed',
    });

    const [home, groups] = await Promise.all([apiRequest('/me/home'), apiRequest('/groups')]);

    expect(home).toEqual({ data: { summary: {} } });
    expect(groups).toEqual({ data: { groups: [] } });
    expect(seen.filter((r) => r.path === '/auth/refresh')).toHaveLength(1);
    const newAccess = useAuth.getState().accessToken;
    const homeCalls = seen.filter((r) => r.path === '/me/home');
    expect(homeCalls.map((r) => r.authorization)).toEqual(['Bearer access-expired', `Bearer ${newAccess}`]);
  });

  it('une vérification réseau en échec ne fait pas échouer la connexion', async () => {
    const login = await authApi.login('+242061234567', 'BonMotDePasse1');
    const baseFetch = globalThis.fetch as (input: unknown, init?: unknown) => Promise<Response>;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown, init: unknown) => {
        if (new URL(String(input)).pathname.endsWith('/users/me')) {
          throw new TypeError('Network request failed');
        }
        return baseFetch(input, init);
      }),
    );

    await expect(
      useAuth.getState().applySession({
        user: login.user,
        accessToken: login.accessToken,
        refreshToken: login.refreshToken,
      }),
    ).resolves.toBeUndefined();
    expect(useAuth.getState().status).toBe('authenticated');
    expect(useAuth.getState().accessToken).toBe(login.accessToken);
    expect(secureStore.get('likelemba_refresh_token')).toBe(login.refreshToken);
  });

  it('se déconnecte, révoque le refresh token et efface le stockage', async () => {
    seedSession('access-seed', 'refresh-seed');
    useAuth.setState({ status: 'authenticated', user: USER, accessToken: 'access-seed', refreshToken: 'refresh-seed' });

    await useAuth.getState().signOut();

    expect(
      seen.some(
        (r) => r.method === 'POST' && r.path === '/auth/logout' && r.body?.refreshToken === 'refresh-seed',
      ),
    ).toBe(true);
    expect(useAuth.getState().status).toBe('anonymous');
    expect(useAuth.getState().accessToken).toBeNull();
    expect(secureStore.size).toBe(0);
  });
});
