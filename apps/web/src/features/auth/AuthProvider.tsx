import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { LoginRequest, PermissionKey, PublicUserDto, UserRole } from '@inventory/shared';
import { ApiClientError, registerUnauthorizedHandler } from '../../lib/api-client.js';
import { fetchCurrentSession, loginWithCredentials, logoutSession } from './api.js';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';

export interface AuthContextValue {
  status: AuthStatus;
  user: PublicUserDto | null;
  permissions: readonly string[];
  sessionExpiresAt: string | null;
  bootstrapError: string | null;
  sessionExpiredNotice: string | null;
  isManualLogout: boolean;
  login: (input: LoginRequest) => Promise<void>;
  logout: () => Promise<{ serverError: string | null }>;
  retrySession: () => Promise<void>;
  clearSessionExpiredNotice: () => void;
  hasPermission: (permission: PermissionKey) => boolean;
  hasAllPermissions: (required: readonly PermissionKey[]) => boolean;
  hasRole: (allowedRoles: readonly UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Administrator',
  INVENTORY_MANAGER: 'Inventory Manager',
  WAREHOUSE_MANAGER: 'Warehouse Manager',
  SITE_SUPERVISOR: 'Site Supervisor',
  VIEWER: 'Viewer (Read-Only)',
};

export function resolveDefaultRouteForPermissions(
  permissions: readonly string[],
  role?: UserRole,
): string {
  const has = (perm: string) => permissions.includes(perm);
  if (has('dashboard:read') && has('scope:all_sites')) {
    return '/';
  }
  if (has('warehouses:read')) {
    return '/warehouses';
  }
  if (role === 'SITE_SUPERVISOR' && has('sites:read')) {
    return '/sites';
  }
  return '/inventory/materials';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<PublicUserDto | null>(null);
  const [permissions, setPermissions] = useState<readonly string[]>([]);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(null);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState<string | null>(null);
  const [isManualLogout, setIsManualLogout] = useState(false);
  const statusRef = useRef<AuthStatus>('loading');

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  const applyAuthenticatedSession = useCallback(
    (session: { user: PublicUserDto; permissions: string[]; sessionExpiresAt: string }) => {
      setUser(session.user);
      setPermissions(session.permissions);
      setSessionExpiresAt(session.sessionExpiresAt);
      setBootstrapError(null);
      setSessionExpiredNotice(null);
      setIsManualLogout(false);
      setStatus('authenticated');
    },
    [],
  );

  const clearClientSession = useCallback(
    (notice: string | null, options?: { manualLogout?: boolean }) => {
      setUser(null);
      setPermissions([]);
      setSessionExpiresAt(null);
      setBootstrapError(null);
      setSessionExpiredNotice(notice);
      setIsManualLogout(Boolean(options?.manualLogout));
      setStatus('unauthenticated');
      queryClient.clear();
    },
    [queryClient],
  );

  const loadSession = useCallback(async () => {
    setStatus('loading');
    setBootstrapError(null);
    try {
      const session = await fetchCurrentSession();
      applyAuthenticatedSession(session);
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        clearClientSession(null);
        return;
      }
      setUser(null);
      setPermissions([]);
      setSessionExpiresAt(null);
      setBootstrapError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to verify your session. Please check your connection and try again.',
      );
      setStatus('error');
    }
  }, [applyAuthenticatedSession, clearClientSession]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    return registerUnauthorizedHandler(() => {
      if (statusRef.current === 'authenticated') {
        clearClientSession('Your session has expired. Please sign in again.');
      }
    });
  }, [clearClientSession]);

  const login = useCallback(
    async (input: LoginRequest) => {
      const session = await loginWithCredentials(input);
      // Clear any stale cached data from a previous user before storing the new session.
      queryClient.clear();
      applyAuthenticatedSession(session);
    },
    [applyAuthenticatedSession, queryClient],
  );

  const logout = useCallback(async (): Promise<{ serverError: string | null }> => {
    let serverError: string | null = null;
    try {
      await logoutSession();
    } catch {
      serverError = 'Signed out locally, but the server could not be reached to confirm logout.';
    }
    clearClientSession(null, { manualLogout: true });
    return { serverError };
  }, [clearClientSession]);

  const clearSessionExpiredNotice = useCallback(() => {
    setSessionExpiredNotice(null);
  }, []);

  const permissionSet = useMemo(() => new Set(permissions), [permissions]);

  const hasPermission = useCallback(
    (permission: PermissionKey) => permissionSet.has(permission),
    [permissionSet],
  );

  const hasAllPermissions = useCallback(
    (required: readonly PermissionKey[]) => required.every((perm) => permissionSet.has(perm)),
    [permissionSet],
  );

  const hasRole = useCallback(
    (allowedRoles: readonly UserRole[]) => (user ? allowedRoles.includes(user.role) : false),
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      permissions,
      sessionExpiresAt,
      bootstrapError,
      sessionExpiredNotice,
      isManualLogout,
      login,
      logout,
      retrySession: loadSession,
      clearSessionExpiredNotice,
      hasPermission,
      hasAllPermissions,
      hasRole,
    }),
    [
      status,
      user,
      permissions,
      sessionExpiresAt,
      bootstrapError,
      sessionExpiredNotice,
      isManualLogout,
      login,
      logout,
      loadSession,
      clearSessionExpiredNotice,
      hasPermission,
      hasAllPermissions,
      hasRole,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
