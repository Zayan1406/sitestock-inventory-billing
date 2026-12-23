import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../../app.js';
import { parseAllowedOrigins, parseApiEnv } from '../../config/env.js';
import { buildLoggerOptions } from '../../lib/logger.js';
import { hashPassword } from '../../lib/password.js';
import { createDataStore } from '../../store/index.js';

function extractCookiePair(setCookie: string | string[] | undefined): string {
  const first = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  if (!first) return '';
  return first.split(';')[0] ?? '';
}

function getRawCookieToken(cookiePair: string): string {
  const idx = cookiePair.indexOf('=');
  return idx >= 0 ? cookiePair.slice(idx + 1) : '';
}

afterEach(() => {
  vi.useRealTimers();
});

describe('Authentication Security Hardening (Task 10D)', () => {
  it('enforces login rate limiting (429), isolates it from logout/health, avoids email leaks, and resets after window', async () => {
    const store = createDataStore();
    const env = parseApiEnv({
      NODE_ENV: 'test',
      LOAD_DEMO_DATA: 'false',
      LOGIN_RATE_LIMIT_MAX: '2',
      LOGIN_RATE_LIMIT_WINDOW_MS: '1500',
    });
    const passwordHash = await hashPassword('ValidPass!2026');
    store.users.create({
      name: 'Rate Limit Admin',
      email: 'limit@sitestock.test',
      passwordHash,
      role: 'ADMIN',
      assignedSiteIds: [],
      isActive: true,
    });

    const app = await buildApp(env, { store });
    try {
      // 1st attempt: wrong password -> generic 401
      const attempt1 = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'limit@sitestock.test', password: 'Wrong!123' },
      });
      expect(attempt1.statusCode).toBe(401);
      expect(attempt1.json().error.message).toBe('Invalid email or password');

      // 2nd attempt (still within limit): valid login succeeds
      const attempt2 = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'limit@sitestock.test', password: 'ValidPass!2026' },
      });
      expect(attempt2.statusCode).toBe(200);
      const cookie = extractCookiePair(attempt2.headers['set-cookie']);

      // 3rd attempt (exceeds limit): HTTP 429 RATE_LIMITED with Retry-After and no email echoed
      const attempt3 = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'nonexistent@sitestock.test', password: 'Wrong!123' },
      });
      expect(attempt3.statusCode).toBe(429);
      expect(attempt3.json().error.code).toBe('RATE_LIMITED');
      expect(attempt3.rawPayload.toString('utf8')).not.toContain('nonexistent@sitestock.test');
      expect(attempt3.headers['retry-after']).toBeDefined();

      // Health, /auth/me, and /auth/logout remain unaffected by the login rate limit
      expect((await app.inject({ method: 'GET', url: '/health/live' })).statusCode).toBe(200);
      expect(
        (await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } }))
          .statusCode,
      ).toBe(200);
      expect(
        (await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { cookie } }))
          .statusCode,
      ).toBe(200);

      // After configured window elapses, login attempts are accepted again
      await new Promise((resolve) => setTimeout(resolve, 1600));
      const afterReset = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'limit@sitestock.test', password: 'ValidPass!2026' },
      });
      expect(afterReset.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it('rejects wildcard CORS_ORIGIN and reflects credentials only for explicitly allowed origins', async () => {
    expect(() => parseApiEnv({ CORS_ORIGIN: '*' })).toThrow();
    expect(() => parseApiEnv({ CORS_ORIGIN: 'https://*.example.com' })).toThrow();
    expect(parseAllowedOrigins('http://localhost:5173, https://app.sitestock.demo/')).toEqual([
      'http://localhost:5173',
      'https://app.sitestock.demo',
    ]);

    const store = createDataStore();
    const env = parseApiEnv({
      NODE_ENV: 'test',
      LOAD_DEMO_DATA: 'false',
      CORS_ORIGIN: 'http://localhost:5173,https://app.sitestock.demo',
    });
    const app = await buildApp(env, { store });
    try {
      // Allowed origin preflight reflects exact origin + credentials
      const allowedPreflight = await app.inject({
        method: 'OPTIONS',
        url: '/api/v1/auth/login',
        headers: {
          origin: 'https://app.sitestock.demo',
          'access-control-request-method': 'POST',
        },
      });
      expect(allowedPreflight.statusCode).toBe(204);
      expect(allowedPreflight.headers['access-control-allow-origin']).toBe(
        'https://app.sitestock.demo',
      );
      expect(allowedPreflight.headers['access-control-allow-credentials']).toBe('true');

      // Disallowed origin receives NO Access-Control-Allow-Origin or credentials header (and no 500)
      const rejected = await app.inject({
        method: 'GET',
        url: '/health/live',
        headers: { origin: 'https://evil.example' },
      });
      expect(rejected.statusCode).toBe(200);
      expect(rejected.headers['access-control-allow-origin']).toBeUndefined();
      expect(rejected.headers['access-control-allow-credentials']).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it('enforces hashed token storage, Secure/HttpOnly/SameSite cookies, expiration, logout, deactivation, and password-change revocation', async () => {
    const store = createDataStore();
    const env = parseApiEnv({
      NODE_ENV: 'production',
      LOAD_DEMO_DATA: 'false',
      SESSION_TTL_HOURS: '1',
    });
    const passwordHash = await hashPassword('Admin!2026');
    const admin = store.users.create({
      name: 'Sec Admin',
      email: 'sec-admin@sitestock.test',
      passwordHash,
      role: 'ADMIN',
      assignedSiteIds: [],
      isActive: true,
    });
    const userHash = await hashPassword('User!2026');
    const member = store.users.create({
      name: 'Member User',
      email: 'member@sitestock.test',
      passwordHash: userHash,
      role: 'VIEWER',
      assignedSiteIds: [],
      isActive: true,
    });

    const app = await buildApp(env, { store });
    try {
      const loginRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'sec-admin@sitestock.test', password: 'Admin!2026' },
      });
      expect(loginRes.statusCode).toBe(200);
      const rawSetCookie = String(loginRes.headers['set-cookie']);
      expect(rawSetCookie).toContain('HttpOnly');
      expect(rawSetCookie).toContain('SameSite=Lax');
      expect(rawSetCookie).toContain('Path=/');
      expect(rawSetCookie).toContain('Secure');
      expect(loginRes.json()).not.toHaveProperty('passwordHash');

      // Verify raw session token is never stored — only its SHA-256 hash
      const adminCookie = extractCookiePair(rawSetCookie);
      const rawToken = getRawCookieToken(adminCookie);
      const expectedHash = createHash('sha256').update(rawToken).digest('hex');
      expect(store.sessions.getByToken(rawToken)?.id).toBe(expectedHash);
      expect(store.sessions.getByToken(expectedHash)).toBeUndefined();

      // Member logs in -> deactivate revokes member session immediately
      const memberLogin = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'member@sitestock.test', password: 'User!2026' },
      });
      const memberCookie = extractCookiePair(memberLogin.headers['set-cookie']);
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: `/api/v1/users/${member.id}/status`,
            headers: { cookie: adminCookie },
            payload: { isActive: false },
          })
        ).statusCode,
      ).toBe(200);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/auth/me',
            headers: { cookie: memberCookie },
          })
        ).statusCode,
      ).toBe(401);

      // Re-activate, re-login, then password change revokes active session immediately
      await app.inject({
        method: 'PATCH',
        url: `/api/v1/users/${member.id}/status`,
        headers: { cookie: adminCookie },
        payload: { isActive: true },
      });
      const memberLogin2 = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'member@sitestock.test', password: 'User!2026' },
      });
      const memberCookie2 = extractCookiePair(memberLogin2.headers['set-cookie']);
      await app.inject({
        method: 'PATCH',
        url: `/api/v1/users/${member.id}`,
        headers: { cookie: adminCookie },
        payload: { password: 'NewUser!2026' },
      });
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/auth/me',
            headers: { cookie: memberCookie2 },
          })
        ).statusCode,
      ).toBe(401);

      // Deterministic session expiration check via fake system clock
      const baseNow = Date.now();
      vi.useFakeTimers();
      vi.setSystemTime(baseNow + 60 * 60 * 1000 + 5_000);
      const expiredMe = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { cookie: adminCookie },
      });
      expect(expiredMe.statusCode).toBe(401);
      expect(String(expiredMe.headers['set-cookie'])).toContain('Max-Age=0');
      expect(admin.id).toBeDefined();
    } finally {
      vi.useRealTimers();
      await app.close();
    }
  });

  it('redacts passwords, cookies, and session tokens from production logger config', () => {
    const logger = buildLoggerOptions({ NODE_ENV: 'production', LOG_LEVEL: 'info' });
    expect(typeof logger).toBe('object');
    if (typeof logger === 'object' && logger !== null && 'redact' in logger) {
      const paths = (logger.redact as { paths: string[] }).paths;
      expect(paths).toContain('req.headers.cookie');
      expect(paths).toContain('res.headers["set-cookie"]');
      expect(paths).toContain('req.body.password');
      expect(paths).toContain('*.passwordHash');
      expect(paths).toContain('*.token');
      expect(paths).toContain('*.rawToken');
      expect(paths).toContain('*.sessionToken');
    }
  });
});
