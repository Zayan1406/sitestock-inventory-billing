import { describe, expect, it } from 'vitest';
import { PERMISSIONS } from '@inventory/shared';
import { buildApp } from '../../app.js';
import { parseApiEnv } from '../../config/env.js';
import { verifyPassword } from '../../lib/password.js';
import { createDataStore } from '../../store/index.js';
import { createRequirePermissions } from './auth.middleware.js';

function extractCookieHeader(setCookieHeader: string | string[] | undefined): string {
  const raw = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!raw) throw new Error('Expected Set-Cookie header');
  return raw.split(';')[0] ?? '';
}

function getSetCookieString(setCookieHeader: string | string[] | undefined): string {
  return Array.isArray(setCookieHeader) ? setCookieHeader.join('; ') : (setCookieHeader ?? '');
}

async function createTestAppWithDemoAdmin(overrides: Record<string, string> = {}) {
  const store = createDataStore();
  const env = parseApiEnv({
    NODE_ENV: 'test',
    LOAD_DEMO_DATA: 'true',
    DEMO_ADMIN_EMAIL: 'admin@sitestock.demo',
    DEMO_ADMIN_PASSWORD: 'Admin@12345',
    ...overrides,
  });
  const app = await buildApp(env, { store });
  return { app, store, env };
}

describe('Authentication & RBAC Foundation (/api/v1/auth, /api/v1/users)', () => {
  it('seeds development demo admin idempotently with Argon2id hash and skips in production', async () => {
    const { app, store, env } = await createTestAppWithDemoAdmin();
    try {
      const admins = store.users.findAll((u) => u.role === 'ADMIN');
      expect(admins).toHaveLength(1);
      expect(admins[0]!.email).toBe('admin@sitestock.demo');
      expect(admins[0]!.passwordHash.startsWith('$argon2id$')).toBe(true);
      expect(admins[0]!.passwordHash).not.toContain('Admin@12345');
      expect(await verifyPassword(admins[0]!.passwordHash, 'Admin@12345')).toBe(true);

      // Re-initializing against same store does not duplicate demo admin
      const secondApp = await buildApp(env, { store });
      try {
        expect(store.users.findAll((u) => u.role === 'ADMIN')).toHaveLength(1);
      } finally {
        await secondApp.close();
      }
    } finally {
      await app.close();
    }

    const prodStore = createDataStore();
    const prodApp = await buildApp(
      parseApiEnv({ NODE_ENV: 'production', LOAD_DEMO_DATA: 'true' }),
      { store: prodStore },
    );
    try {
      expect(prodStore.users.count()).toBe(0);
    } finally {
      await prodApp.close();
    }
  });

  it('supports login, HttpOnly cookie session, /auth/me, logout, and invalidates sessions', async () => {
    const { app, store } = await createTestAppWithDemoAdmin();
    try {
      // Unauthenticated /auth/me -> 401
      expect((await app.inject({ method: 'GET', url: '/api/v1/auth/me' })).statusCode).toBe(401);

      // Forged cookie -> 401
      const forged = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { cookie: 'sitestock_session=forged-token-value' },
      });
      expect(forged.statusCode).toBe(401);

      // Successful login (case-insensitive email)
      const loginRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'ADMIN@SITESTOCK.DEMO', password: 'Admin@12345' },
      });
      expect(loginRes.statusCode).toBe(200);
      const setCookieRaw = getSetCookieString(loginRes.headers['set-cookie']);
      expect(setCookieRaw).toContain('HttpOnly');
      expect(setCookieRaw).toContain('SameSite=Lax');

      const loginBody = loginRes.json();
      expect(loginBody.user.email).toBe('admin@sitestock.demo');
      expect(loginBody.user.role).toBe('ADMIN');
      expect(loginBody.user).not.toHaveProperty('passwordHash');
      expect(loginBody.permissions).toContain(PERMISSIONS.USERS_MANAGE);
      expect(store.sessions.count()).toBe(1);

      const cookieHeader = extractCookieHeader(loginRes.headers['set-cookie']);
      // Raw token must never be stored directly as session ID
      const rawToken = cookieHeader.split('=')[1]!;
      expect(store.sessions.getByToken(rawToken)?.id).not.toBe(rawToken);

      // Valid session /auth/me
      const meRes = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { cookie: cookieHeader },
      });
      expect(meRes.statusCode).toBe(200);
      expect(meRes.json().user.email).toBe('admin@sitestock.demo');
      expect(meRes.json().user).not.toHaveProperty('passwordHash');

      // Logout invalidates session server-side
      const logoutRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        headers: { cookie: cookieHeader },
      });
      expect(logoutRes.statusCode).toBe(200);
      expect(logoutRes.json()).toEqual({ success: true });
      expect(store.sessions.count()).toBe(0);

      // Old cookie is now rejected
      const afterLogout = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { cookie: cookieHeader },
      });
      expect(afterLogout.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it('sets Secure cookie attribute when COOKIE_SECURE=true', async () => {
    const { app } = await createTestAppWithDemoAdmin({ COOKIE_SECURE: 'true' });
    try {
      const loginRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'admin@sitestock.demo', password: 'Admin@12345' },
      });
      expect(loginRes.statusCode).toBe(200);
      expect(getSetCookieString(loginRes.headers['set-cookie'])).toContain('Secure');
    } finally {
      await app.close();
    }
  });

  it('returns identical generic 401 errors for unknown email or wrong password, and 403 for inactive account', async () => {
    const { app } = await createTestAppWithDemoAdmin();
    try {
      const unknown = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'nobody@sitestock.demo', password: 'WrongPassword!1' },
      });
      const wrongPass = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'admin@sitestock.demo', password: 'WrongPassword!1' },
      });
      expect(unknown.statusCode).toBe(401);
      expect(wrongPass.statusCode).toBe(401);
      expect(unknown.json().error.code).toBe('INVALID_CREDENTIALS');
      expect(wrongPass.json().error.code).toBe('INVALID_CREDENTIALS');
      expect(unknown.json().error.message).toBe(wrongPass.json().error.message);

      // Login as admin and create inactive viewer
      const adminCookie = extractCookieHeader(
        (
          await app.inject({
            method: 'POST',
            url: '/api/v1/auth/login',
            payload: { email: 'admin@sitestock.demo', password: 'Admin@12345' },
          })
        ).headers['set-cookie'],
      );
      await app.inject({
        method: 'POST',
        url: '/api/v1/users',
        headers: { cookie: adminCookie },
        payload: {
          name: 'Inactive User',
          email: 'inactive@sitestock.demo',
          password: 'UserPass!123',
          role: 'VIEWER',
          isActive: false,
        },
      });

      const inactiveLogin = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'inactive@sitestock.demo', password: 'UserPass!123' },
      });
      expect(inactiveLogin.statusCode).toBe(403);
      expect(inactiveLogin.json().error.code).toBe('ACCOUNT_INACTIVE');
      expect(inactiveLogin.headers['set-cookie']).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it('enforces ADMIN-only user management, duplicate email check, password policy, session revocation, and last active admin protection', async () => {
    const { app, store, env } = await createTestAppWithDemoAdmin();
    try {
      // Register a temporary route exercising reusable requirePermissions middleware
      app.get(
        '/api/v1/test-permission-check',
        { preHandler: createRequirePermissions(store, env, [PERMISSIONS.STOCK_ADJUST]) },
        async () => ({ ok: true }),
      );

      // Unauthenticated user management -> 401
      expect((await app.inject({ method: 'GET', url: '/api/v1/users' })).statusCode).toBe(401);

      const adminLogin = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'admin@sitestock.demo', password: 'Admin@12345' },
      });
      const adminCookie = extractCookieHeader(adminLogin.headers['set-cookie']);
      const adminId = adminLogin.json().user.id as string;

      // Weak password rejected -> 400
      const weakRes = await app.inject({
        method: 'POST',
        url: '/api/v1/users',
        headers: { cookie: adminCookie },
        payload: {
          name: 'Weak Pass',
          email: 'weak@sitestock.demo',
          password: 'password',
          role: 'VIEWER',
        },
      });
      expect(weakRes.statusCode).toBe(400);

      // Create WAREHOUSE_MANAGER user
      const whRes = await app.inject({
        method: 'POST',
        url: '/api/v1/users',
        headers: { cookie: adminCookie },
        payload: {
          name: 'Yard Manager',
          email: 'WH@SiteStock.Demo',
          password: 'Manager!2026',
          role: 'WAREHOUSE_MANAGER',
        },
      });
      expect(whRes.statusCode).toBe(201);
      expect(whRes.json().email).toBe('wh@sitestock.demo');
      expect(whRes.json()).not.toHaveProperty('passwordHash');
      const whId = whRes.json().id as string;

      // Case-insensitive duplicate email -> 409
      const dupRes = await app.inject({
        method: 'POST',
        url: '/api/v1/users',
        headers: { cookie: adminCookie },
        payload: {
          name: 'Duplicate',
          email: 'wh@sitestock.demo',
          password: 'Manager!2026',
          role: 'VIEWER',
        },
      });
      expect(dupRes.statusCode).toBe(409);
      expect(dupRes.json().error.code).toBe('EMAIL_ALREADY_EXISTS');

      // Login as WAREHOUSE_MANAGER -> denied on /users (403) and STOCK_ADJUST (403)
      const whCookie = extractCookieHeader(
        (
          await app.inject({
            method: 'POST',
            url: '/api/v1/auth/login',
            payload: { email: 'wh@sitestock.demo', password: 'Manager!2026' },
          })
        ).headers['set-cookie'],
      );
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/users',
            headers: { cookie: whCookie },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/test-permission-check',
            headers: { cookie: whCookie },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/test-permission-check',
            headers: { cookie: adminCookie },
          })
        ).statusCode,
      ).toBe(200);

      // List & filter users, verify no passwordHash leaked
      const listRes = await app.inject({
        method: 'GET',
        url: '/api/v1/users?role=WAREHOUSE_MANAGER&q=yard',
        headers: { cookie: adminCookie },
      });
      expect(listRes.statusCode).toBe(200);
      expect(listRes.json().data).toHaveLength(1);
      expect(listRes.json().data[0]).not.toHaveProperty('passwordHash');

      // Password change revokes user's active session immediately
      const pwUpdate = await app.inject({
        method: 'PATCH',
        url: `/api/v1/users/${whId}`,
        headers: { cookie: adminCookie },
        payload: { password: 'NewManager!2026' },
      });
      expect(pwUpdate.statusCode).toBe(200);
      expect(
        (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: whCookie } }))
          .statusCode,
      ).toBe(401);

      // Last active ADMIN cannot be deactivated or demoted
      const deactivateLast = await app.inject({
        method: 'PATCH',
        url: `/api/v1/users/${adminId}/status`,
        headers: { cookie: adminCookie },
        payload: { isActive: false },
      });
      expect(deactivateLast.statusCode).toBe(409);
      expect(deactivateLast.json().error.code).toBe('LAST_ACTIVE_ADMIN');

      const demoteLast = await app.inject({
        method: 'PATCH',
        url: `/api/v1/users/${adminId}`,
        headers: { cookie: adminCookie },
        payload: { role: 'VIEWER' },
      });
      expect(demoteLast.statusCode).toBe(409);
      expect(demoteLast.json().error.code).toBe('LAST_ACTIVE_ADMIN');

      // Promote WH user to ADMIN -> now demoting original admin succeeds
      const promoteRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/users/${whId}`,
        headers: { cookie: adminCookie },
        payload: { role: 'ADMIN' },
      });
      expect(promoteRes.statusCode).toBe(200);
      const demoteOk = await app.inject({
        method: 'PATCH',
        url: `/api/v1/users/${adminId}`,
        headers: { cookie: adminCookie },
        payload: { role: 'VIEWER' },
      });
      expect(demoteOk.statusCode).toBe(200);
      expect(demoteOk.json().role).toBe('VIEWER');

      // Unauthenticated business routes now return 401; authenticated VIEWER (demoted admin) succeeds with 200
      expect((await app.inject({ method: 'GET', url: '/api/v1/materials' })).statusCode).toBe(401);
      expect(
        (await app.inject({ method: 'GET', url: '/api/v1/reports/stock-summary' })).statusCode,
      ).toBe(401);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/materials',
            headers: { cookie: adminCookie },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/warehouse-stock',
            headers: { cookie: adminCookie },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/stock-summary',
            headers: { cookie: adminCookie },
          })
        ).statusCode,
      ).toBe(403);
    } finally {
      await app.close();
    }
  });

  it('seeds all 5 demo role accounts idempotently in development mode with supervisor site assignments', async () => {
    const devStore = createDataStore();
    const devEnv = parseApiEnv({
      NODE_ENV: 'development',
      LOAD_DEMO_DATA: 'true',
      DEMO_ADMIN_EMAIL: 'admin@sitestock.demo',
      DEMO_ADMIN_PASSWORD: 'Admin@12345',
    });
    const app = await buildApp(devEnv, { store: devStore });
    try {
      expect(devStore.users.count()).toBe(5);
      const roles = new Set(devStore.users.list().map((u) => u.role));
      expect(roles).toEqual(
        new Set(['ADMIN', 'INVENTORY_MANAGER', 'WAREHOUSE_MANAGER', 'SITE_SUPERVISOR', 'VIEWER']),
      );
      const supervisor = devStore.users.findAll((u) => u.role === 'SITE_SUPERVISOR')[0]!;
      const activeSites = devStore.sites.findAll((s) => s.status === 'ACTIVE');
      expect(supervisor.assignedSiteIds).toHaveLength(activeSites.length);
      expect(activeSites.length).toBe(2);

      // Re-initializing does not duplicate any demo role account
      const secondApp = await buildApp(devEnv, { store: devStore });
      try {
        expect(devStore.users.count()).toBe(5);
      } finally {
        await secondApp.close();
      }
    } finally {
      await app.close();
    }
  });
});
