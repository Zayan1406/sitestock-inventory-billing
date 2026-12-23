import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  roleHasAnyRole,
  roleHasPermission,
  type PermissionKey,
  type PublicUserDto,
  type UserRole,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import type { DataStore, Session } from '../../store/index.js';
import { toPublicUser } from './auth.service.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUser: PublicUserDto | null;
    authSession: Session | null;
  }
}

export function resolveCookieSecure(env: Pick<ApiEnv, 'NODE_ENV' | 'COOKIE_SECURE'>): boolean {
  return env.COOKIE_SECURE ?? env.NODE_ENV === 'production';
}

export function clearSessionCookie(reply: FastifyReply, env: ApiEnv): void {
  void reply.clearCookie(env.SESSION_COOKIE_NAME, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: resolveCookieSecure(env),
  });
}

export function setSessionCookie(
  reply: FastifyReply,
  env: ApiEnv,
  rawToken: string,
  expiresAtIso: string,
): void {
  const expiresAt = new Date(expiresAtIso);
  void reply.setCookie(env.SESSION_COOKIE_NAME, rawToken, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: resolveCookieSecure(env),
    maxAge: env.SESSION_TTL_HOURS * 3600,
    expires: expiresAt,
  });
}

/**
 * Reusable authentication onRequest hook.
 * Runs before body parsing and schema validation so unauthenticated requests receive 401.
 * Re-reads the user record from the store on every request so role/status/site-assignment
 * changes take effect immediately for active sessions.
 */
export function createRequireAuth(store: DataStore, env: ApiEnv) {
  return async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const rawToken = request.cookies[env.SESSION_COOKIE_NAME];
    if (!rawToken) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const session = store.sessions.getByToken(rawToken);
    if (!session) {
      clearSessionCookie(reply, env);
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired session');
    }

    const user = store.users.getById(session.userId);
    if (!user || !user.isActive) {
      store.sessions.deleteByToken(rawToken);
      clearSessionCookie(reply, env);
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    request.authUser = toPublicUser(user);
    request.authSession = session;
  };
}

/**
 * Reusable role-based authorization onRequest hook.
 * Enforces authentication (401) first, then checks allowed roles (403).
 */
export function createRequireRoles(
  store: DataStore,
  env: ApiEnv,
  allowedRoles: readonly UserRole[],
) {
  const requireAuth = createRequireAuth(store, env);
  return async function requireRoles(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await requireAuth(request, reply);
    const user = request.authUser;
    if (!user || !roleHasAnyRole(user.role, allowedRoles)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action');
    }
  };
}

/**
 * Reusable permission-based authorization onRequest hook.
 * Enforces authentication (401) first, then checks all required permission keys (403).
 */
export function createRequirePermissions(
  store: DataStore,
  env: ApiEnv,
  requiredPermissions: readonly PermissionKey[],
) {
  const requireAuth = createRequireAuth(store, env);
  return async function requirePermissions(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    await requireAuth(request, reply);
    const user = request.authUser;
    if (
      !user ||
      !requiredPermissions.every((permission) => roleHasPermission(user.role, permission))
    ) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action');
    }
  };
}

export interface LocationAccessScope {
  readonly hasAllSitesScope: boolean;
  readonly warehouseOnly: boolean;
  /** When set, caller may ONLY access rows tied to these assigned site IDs. */
  readonly allowedSiteIds?: readonly string[];
}

export interface SiteAccessScope {
  readonly hasAllSitesScope: boolean;
  /** When set, caller may ONLY access rows tied to these assigned site IDs. */
  readonly allowedSiteIds?: readonly string[];
}

function throwSiteScopeRestricted(message?: string): never {
  throw new AppError(
    403,
    'SITE_SCOPE_RESTRICTED',
    message ?? 'Access to construction site data is restricted to assigned sites for your account',
  );
}

/**
 * Resolves the caller's scope for purely site-specific endpoints (/sites, consumptions,
 * returns, wastages, site-stock/consumption/returns-wastage reports).
 */
export function resolveSiteScope(request: FastifyRequest): SiteAccessScope {
  const user = request.authUser;
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (roleHasPermission(user.role, 'scope:all_sites')) {
    return { hasAllSitesScope: true };
  }
  if (user.role === 'SITE_SUPERVISOR' && user.assignedSiteIds.length > 0) {
    return { hasAllSitesScope: false, allowedSiteIds: user.assignedSiteIds };
  }
  throwSiteScopeRestricted(
    user.role === 'SITE_SUPERVISOR'
      ? 'No construction sites are assigned to your account'
      : 'Access to construction site data is restricted because per-user site assignments are not configured for your role',
  );
}

/**
 * Resolves the caller's location-access scope for mixed warehouse/site endpoints.
 * - ADMIN, INVENTORY_MANAGER (`scope:all_sites`): full warehouse + all sites access.
 * - WAREHOUSE_MANAGER, VIEWER (`warehouses:read`): strictly warehouse-only; any site filter/record returns 403.
 * - SITE_SUPERVISOR with non-empty `assignedSiteIds`: strictly assigned sites only; any warehouse or unassigned site returns 403.
 * - SITE_SUPERVISOR with empty `assignedSiteIds`: 403 SITE_SCOPE_RESTRICTED.
 */
export function resolveLocationReadScope(request: FastifyRequest): LocationAccessScope {
  const user = request.authUser;
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (roleHasPermission(user.role, 'scope:all_sites')) {
    return { hasAllSitesScope: true, warehouseOnly: false };
  }
  if (roleHasPermission(user.role, 'warehouses:read')) {
    return { hasAllSitesScope: false, warehouseOnly: true };
  }
  if (user.role === 'SITE_SUPERVISOR' && user.assignedSiteIds.length > 0) {
    return {
      hasAllSitesScope: false,
      warehouseOnly: false,
      allowedSiteIds: user.assignedSiteIds,
    };
  }
  throwSiteScopeRestricted(
    user.role === 'SITE_SUPERVISOR'
      ? 'No construction sites are assigned to your account'
      : 'Access to site-specific records is restricted for your role',
  );
}

/**
 * Enforces that the caller may access a specific site ID (returns 403 SITE_SCOPE_RESTRICTED otherwise).
 */
export function assertSiteIdAccess(request: FastifyRequest, siteId: string): void {
  const user = request.authUser;
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (roleHasPermission(user.role, 'scope:all_sites')) {
    return;
  }
  if (user.role === 'SITE_SUPERVISOR' && user.assignedSiteIds.includes(siteId)) {
    return;
  }
  throwSiteScopeRestricted();
}

/**
 * Enforces site-level authorization for operations or queries that touch site locations.
 * - Roles with `scope:all_sites` are always permitted.
 * - When `touchesSite` is true and `siteIds` are supplied, a `SITE_SUPERVISOR` is permitted
 *   only when EVERY referenced site ID belongs to their active `assignedSiteIds`.
 * - Non-supervisors without `scope:all_sites` are always rejected when `touchesSite` is true.
 */
export function assertSiteLocationAccess(
  request: FastifyRequest,
  touchesSite: boolean,
  siteIds?: readonly string[],
): void {
  const user = request.authUser;
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (!touchesSite || roleHasPermission(user.role, 'scope:all_sites')) {
    return;
  }
  if (
    user.role === 'SITE_SUPERVISOR' &&
    siteIds !== undefined &&
    siteIds.length > 0 &&
    siteIds.every((siteId) => user.assignedSiteIds.includes(siteId))
  ) {
    return;
  }
  throwSiteScopeRestricted();
}

/**
 * Helper for route handlers validating a mixed location filter under a resolved LocationAccessScope.
 * Rejects warehouse filters for SITE_SUPERVISOR, site filters for warehouse-only roles, and
 * unassigned site IDs for SITE_SUPERVISOR with 403 SITE_SCOPE_RESTRICTED.
 */
export function assertLocationFilterScope(
  request: FastifyRequest,
  scope: LocationAccessScope,
  filter: {
    locationType?: 'WAREHOUSE' | 'SITE' | undefined;
    warehouseId?: string | undefined;
    siteId?: string | undefined;
  },
): void {
  if (scope.hasAllSitesScope) {
    return;
  }
  if (scope.warehouseOnly) {
    assertSiteLocationAccess(request, filter.locationType === 'SITE' || Boolean(filter.siteId));
    return;
  }
  if (filter.locationType === 'WAREHOUSE' || Boolean(filter.warehouseId)) {
    throwSiteScopeRestricted('Warehouse records are not accessible with a site-scoped account');
  }
  if (filter.siteId) {
    assertSiteIdAccess(request, filter.siteId);
  }
}
