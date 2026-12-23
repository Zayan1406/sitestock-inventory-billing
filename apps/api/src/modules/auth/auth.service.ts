import { randomBytes } from 'node:crypto';
import {
  ROLE_PERMISSIONS,
  type AuthSessionResponse,
  type LoginRequest,
  type PublicUserDto,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { consumeDummyPasswordVerify, hashPassword, verifyPassword } from '../../lib/password.js';
import type { DataStore, User } from '../../store/index.js';

/**
 * Explicit allow-list projection ensuring passwordHash is never exposed by APIs.
 */
export function toPublicUser(user: User): PublicUserDto {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    assignedSiteIds: [...user.assignedSiteIds],
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function buildAuthSessionResponse(
  user: PublicUserDto,
  sessionExpiresAt: string,
): AuthSessionResponse {
  return {
    user,
    permissions: [...ROLE_PERMISSIONS[user.role]],
    sessionExpiresAt,
  };
}

export async function loginWithPassword(
  store: DataStore,
  env: ApiEnv,
  input: LoginRequest,
): Promise<{ rawToken: string; response: AuthSessionResponse }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const user = store.users.findAll((u) => u.email.toLowerCase() === normalizedEmail)[0];

  if (!user) {
    await consumeDummyPasswordVerify(input.password);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const passwordValid = await verifyPassword(user.passwordHash, input.password);
  if (!passwordValid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  if (!user.isActive) {
    throw new AppError(403, 'ACCOUNT_INACTIVE', 'This account is inactive');
  }

  const rawToken = randomBytes(32).toString('base64url');
  const ttlMs = env.SESSION_TTL_HOURS * 60 * 60 * 1000;
  const session = store.sessions.create(rawToken, user.id, ttlMs);

  return {
    rawToken,
    response: buildAuthSessionResponse(toPublicUser(user), session.expiresAt),
  };
}

export function logoutByToken(store: DataStore, rawToken: string | undefined): void {
  if (!rawToken) return;
  store.sessions.deleteByToken(rawToken);
}

/**
 * Seeds a single development-only administrator account idempotently.
 * Never logs credentials and never runs when NODE_ENV === 'production'.
 */
export async function ensureDemoAdminUser(store: DataStore, env: ApiEnv): Promise<boolean> {
  if (!env.LOAD_DEMO_DATA || env.NODE_ENV === 'production') {
    return false;
  }

  const normalizedEmail = env.DEMO_ADMIN_EMAIL.trim().toLowerCase();
  const existing = store.users.findAll((u) => u.email.toLowerCase() === normalizedEmail);
  if (existing.length > 0) {
    return false;
  }

  const passwordHash = await hashPassword(env.DEMO_ADMIN_PASSWORD);
  store.users.create({
    name: 'Demo Administrator',
    email: normalizedEmail,
    passwordHash,
    role: 'ADMIN',
    assignedSiteIds: [],
    isActive: true,
  });
  return true;
}

const DEMO_ROLE_SEED_ACCOUNTS = [
  {
    name: 'Demo Inventory Manager',
    email: 'inventory@sitestock.demo',
    password: 'DemoInv@12345',
    role: 'INVENTORY_MANAGER' as const,
    assignActiveSites: false,
  },
  {
    name: 'Demo Warehouse Manager',
    email: 'warehouse@sitestock.demo',
    password: 'DemoWh@12345',
    role: 'WAREHOUSE_MANAGER' as const,
    assignActiveSites: false,
  },
  {
    name: 'Demo Site Supervisor',
    email: 'supervisor@sitestock.demo',
    password: 'DemoSite@12345',
    role: 'SITE_SUPERVISOR' as const,
    assignActiveSites: true,
  },
  {
    name: 'Demo Viewer (Read-Only)',
    email: 'viewer@sitestock.demo',
    password: 'DemoView@12345',
    role: 'VIEWER' as const,
    assignActiveSites: false,
  },
] as const;

/**
 * Seeds non-admin role accounts idempotently for local client demonstrations only.
 * Runs strictly when LOAD_DEMO_DATA=true and NODE_ENV === 'development'.
 * Never logs credentials and never runs in production.
 */
export async function ensureDemoRoleUsers(store: DataStore, env: ApiEnv): Promise<number> {
  if (!env.LOAD_DEMO_DATA || env.NODE_ENV !== 'development') {
    return 0;
  }

  const activeSiteIds = store.sites
    .findAll((site) => site.status === 'ACTIVE')
    .map((site) => site.id);

  let created = 0;
  for (const account of DEMO_ROLE_SEED_ACCOUNTS) {
    const normalizedEmail = account.email.toLowerCase();
    if (store.users.findAll((u) => u.email.toLowerCase() === normalizedEmail).length > 0) {
      continue;
    }
    const passwordHash = await hashPassword(account.password);
    store.users.create({
      name: account.name,
      email: normalizedEmail,
      passwordHash,
      role: account.role,
      assignedSiteIds: account.assignActiveSites ? activeSiteIds : [],
      isActive: true,
    });
    created += 1;
  }
  return created;
}
