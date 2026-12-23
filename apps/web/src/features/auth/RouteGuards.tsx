import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import type { PermissionKey, UserRole } from '@inventory/shared';
import { ShieldIcon } from '../../components/Icons.js';
import { Button, Card, ErrorBanner, LoadingBlock } from '../../components/ui.js';
import { resolveDefaultRouteForPermissions, useAuth } from './AuthProvider.js';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, bootstrapError, isManualLogout, retrySession } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-md">
          <LoadingBlock label="Verifying your session…" />
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="w-full max-w-lg space-y-4">
          <ErrorBanner
            title="Unable to verify authentication"
            message={
              bootstrapError ??
              'The inventory API server could not be reached. Please verify the service is running and retry.'
            }
            onRetry={() => void retrySession()}
          />
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" state={isManualLogout ? null : { from: location }} replace />;
  }

  return <>{children}</>;
}

export function AccessDeniedPanel({
  title = 'Access denied',
  message = 'Your role does not have permission to view this page.',
}: {
  title?: string;
  message?: string | undefined;
}) {
  const { permissions, user } = useAuth();
  const fallbackRoute = resolveDefaultRouteForPermissions(permissions, user?.role);

  return (
    <Card className="p-8 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600">
        <ShieldIcon className="h-5 w-5" />
      </div>
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{message}</p>
      <div className="mt-5 flex justify-center">
        <Link to={fallbackRoute}>
          <Button variant="secondary" size="sm">
            Go to an authorized page
          </Button>
        </Link>
      </div>
    </Card>
  );
}

export function RequirePermission({
  permissions: requiredPermissions = [],
  allowedRoles,
  allowSupervisorWithPermissions,
  deniedMessage,
  children,
}: {
  permissions?: readonly PermissionKey[];
  allowedRoles?: readonly UserRole[];
  allowSupervisorWithPermissions?: readonly PermissionKey[];
  deniedMessage?: string;
  children: ReactNode;
}) {
  const { hasAllPermissions, hasRole } = useAuth();

  const passesSupervisorScope = Boolean(
    allowSupervisorWithPermissions &&
    hasRole(['SITE_SUPERVISOR']) &&
    hasAllPermissions(allowSupervisorWithPermissions),
  );

  if (!passesSupervisorScope) {
    if (allowedRoles && !hasRole(allowedRoles)) {
      return <AccessDeniedPanel message={deniedMessage} />;
    }
    if (requiredPermissions.length > 0 && !hasAllPermissions(requiredPermissions)) {
      return <AccessDeniedPanel message={deniedMessage} />;
    }
  }

  return <>{children}</>;
}
