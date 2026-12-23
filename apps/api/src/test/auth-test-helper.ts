import { randomBytes } from 'node:crypto';
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import type { UserRole } from '@inventory/shared';
import type { ApiEnv } from '../config/env.js';
import type { DataStore } from '../store/index.js';

/**
 * Creates a real in-memory user & hashed session cookie strictly for automated API tests.
 * Never bypasses authentication or RBAC middleware — every request passes through real checks.
 */
export function createTestSessionCookie(
  store: DataStore,
  role: UserRole,
  options?: {
    cookieName?: string;
    email?: string;
    isActive?: boolean;
    assignedSiteIds?: readonly string[];
  },
): string {
  const cookieName = options?.cookieName ?? 'sitestock_session';
  const suffix = randomBytes(4).toString('hex');
  const email = options?.email ?? `${role.toLowerCase()}-${suffix}@sitestock.test`;
  const user = store.users.create({
    name: `Test ${role}`,
    email,
    passwordHash: '$argon2id$test-placeholder-never-used-for-login',
    role,
    assignedSiteIds: options?.assignedSiteIds ? [...options.assignedSiteIds] : [],
    isActive: options?.isActive ?? true,
  });
  const rawToken = randomBytes(32).toString('base64url');
  store.sessions.create(rawToken, user.id, 60 * 60 * 1000);
  return `${cookieName}=${rawToken}`;
}

/**
 * Attaches a real authenticated session cookie to app.inject calls inside business-logic tests.
 */
export function attachTestAuth(
  app: FastifyInstance,
  store: DataStore,
  role: UserRole = 'ADMIN',
  env?: Pick<ApiEnv, 'SESSION_COOKIE_NAME'>,
): string {
  const cookie = createTestSessionCookie(store, role, {
    cookieName: env?.SESSION_COOKIE_NAME ?? 'sitestock_session',
  });
  const originalInject = app.inject.bind(app);
  app.inject = ((opts: InjectOptions | string): Promise<LightMyRequestResponse> => {
    const normalized: InjectOptions =
      typeof opts === 'string' ? { method: 'GET', url: opts } : { ...opts };
    normalized.headers = {
      cookie,
      ...(normalized.headers ?? {}),
    };
    return originalInject(normalized);
  }) as FastifyInstance['inject'];
  return cookie;
}
