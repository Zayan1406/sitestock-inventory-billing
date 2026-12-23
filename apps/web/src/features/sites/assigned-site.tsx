import type { SiteDto } from '@inventory/shared';
import { PERMISSIONS } from '@inventory/shared';
import { BuildingIcon, ShieldIcon } from '../../components/Icons.js';
import { Badge, Card } from '../../components/ui.js';
import { ApiClientError, formatApiErrorMessage } from '../../lib/api-client.js';
import { useAuth } from '../auth/AuthProvider.js';

export interface SiteAccessScopeState {
  isSiteSupervisor: boolean;
  hasAllSitesScope: boolean;
  canReadWarehouses: boolean;
  assignedSiteIds: readonly string[];
  hasNoAssignedSites: boolean;
  hasSingleAssignedSite: boolean;
  hasMultipleAssignedSites: boolean;
  singleAssignedSiteId: string | undefined;
}

export function useSiteAccessScope(): SiteAccessScopeState {
  const { user, hasPermission } = useAuth();
  const isSiteSupervisor = user?.role === 'SITE_SUPERVISOR';
  const hasAllSitesScope = hasPermission(PERMISSIONS.SCOPE_ALL_SITES);
  const canReadWarehouses = hasPermission(PERMISSIONS.WAREHOUSES_READ);
  const assignedSiteIds = user?.assignedSiteIds ?? [];
  const hasNoAssignedSites = isSiteSupervisor && assignedSiteIds.length === 0;
  const hasSingleAssignedSite = isSiteSupervisor && assignedSiteIds.length === 1;
  const hasMultipleAssignedSites = isSiteSupervisor && assignedSiteIds.length > 1;
  const singleAssignedSiteId = hasSingleAssignedSite ? assignedSiteIds[0] : undefined;

  return {
    isSiteSupervisor,
    hasAllSitesScope,
    canReadWarehouses,
    assignedSiteIds,
    hasNoAssignedSites,
    hasSingleAssignedSite,
    hasMultipleAssignedSites,
    singleAssignedSiteId,
  };
}

/**
 * Returns the preselected site ID only when a SITE_SUPERVISOR has exactly one
 * assigned site present in the provided list (never defaults to an unassigned site).
 */
export function resolvePreselectedSiteId(
  scope: Pick<SiteAccessScopeState, 'hasSingleAssignedSite' | 'singleAssignedSiteId'>,
  availableSites: readonly SiteDto[],
): string {
  if (!scope.hasSingleAssignedSite || !scope.singleAssignedSiteId) {
    return '';
  }
  return availableSites.some((site) => site.id === scope.singleAssignedSiteId)
    ? scope.singleAssignedSiteId
    : '';
}

export function isSiteScopeRestrictedError(error: unknown): boolean {
  return (
    error instanceof ApiClientError &&
    error.status === 403 &&
    error.code === 'SITE_SCOPE_RESTRICTED'
  );
}

export function formatSiteScopeError(error: unknown, fallback: string): string {
  if (isSiteScopeRestrictedError(error)) {
    const detail = error instanceof ApiClientError ? error.message : '';
    return detail
      ? `${detail} Contact an administrator if you need access to another construction site.`
      : 'Access is restricted to your assigned construction sites. Contact an administrator if you need access to another site.';
  }
  return formatApiErrorMessage(error, fallback);
}

export function NoAssignedSitesState({
  title = 'No construction sites assigned',
  description = 'Your Site Supervisor account does not currently have any assigned construction sites. Ask an administrator to assign one or more sites before viewing or recording site activity.',
}: {
  title?: string;
  description?: string;
}) {
  return (
    <Card className="border-[#E6E0D4] bg-white p-8 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-[#E6D5B8] bg-[#FBF0DC] text-[#945614]">
        <BuildingIcon className="h-5 w-5" />
      </div>
      <h3 className="text-base font-semibold text-[#1E2421]">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-[#66625B]">{description}</p>
      <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#E6E0D4] bg-[#F5F2EC] px-3 py-1 text-xs font-medium text-[#66625B]">
        <ShieldIcon className="h-3.5 w-3.5 text-[#66625B]" />
        <span>Site access is enforced by the backend</span>
      </div>
    </Card>
  );
}

export function AssignedSitesStrip({
  sites,
  selectedSiteId,
  isLoading,
  hint,
}: {
  sites: readonly SiteDto[];
  selectedSiteId?: string | undefined;
  isLoading?: boolean;
  hint?: string | undefined;
}) {
  const selectedSite = selectedSiteId
    ? sites.find((site) => site.id === selectedSiteId)
    : undefined;

  return (
    <div
      className="flex flex-col gap-2 rounded-xl border border-[#E6D5B8] bg-[#FBF0DC] px-4 py-3 text-xs text-[#6B3E0E] sm:flex-row sm:items-center sm:justify-between"
      role="status"
      aria-live="polite"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#945614]">
          <BuildingIcon className="h-4 w-4 shrink-0 text-[#945614]" />
          Assigned Sites:
        </span>
        {isLoading ? (
          <span className="text-[#945614]/80">Loading assigned sites…</span>
        ) : sites.length === 0 ? (
          <Badge tone="amber">None visible</Badge>
        ) : (
          sites.map((site) => {
            const isSelected = Boolean(selectedSiteId && site.id === selectedSiteId);
            return (
              <span
                key={site.id}
                className={`inline-flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-lg border px-2.5 py-1 text-[11px] leading-snug font-medium ${
                  isSelected
                    ? 'border-[#1F2D2B] bg-[#1F2D2B] text-white'
                    : 'border-[#E6D5B8] bg-white text-[#1E2421]'
                }`}
              >
                <span
                  className={`font-mono font-semibold whitespace-nowrap ${
                    isSelected ? 'text-[#FBF0DC]' : 'text-[#945614]'
                  }`}
                >
                  {site.siteCode}
                </span>
                <span className="min-w-0 break-words">— {site.name}</span>
              </span>
            );
          })
        )}
      </div>
      {selectedSite ? (
        <p className="min-w-0 break-words text-[11px] font-medium text-[#945614] sm:shrink-0">
          Active filter: <span className="font-mono font-semibold">{selectedSite.siteCode}</span>
        </p>
      ) : hint ? (
        <p className="min-w-0 break-words text-[11px] text-[#945614] sm:shrink-0">{hint}</p>
      ) : null}
    </div>
  );
}
