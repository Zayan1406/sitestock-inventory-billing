import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PERMISSIONS,
  paginatedSitesResponseSchema,
  siteSchema,
  type CreateSiteInput,
  type SITE_SORT_FIELDS,
  type SiteDto,
  type SiteStatus,
  type UpdateSiteInput,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { useAuth } from '../auth/AuthProvider.js';
import { dashboardKeys } from '../dashboard/api.js';

export type SiteSortField = (typeof SITE_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListSitesParams {
  page: number;
  limit: number;
  sort: SiteSortField;
  order: SortOrder;
  q?: string | undefined;
  status?: SiteStatus | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const siteKeys = {
  all: ['sites'] as const,
  list: (params: ListSitesParams) => [...siteKeys.all, 'list', params] as const,
  options: () => [...siteKeys.all, 'options'] as const,
};

export async function fetchAllSitesRequest(client: Client): Promise<SiteDto[]> {
  const firstPage = await listSitesRequest(client, {
    page: 1,
    limit: 100,
    sort: 'name',
    order: 'asc',
  });
  if (firstPage.meta.totalPages <= 1) return firstPage.data;
  const all = [...firstPage.data];
  for (let page = 2; page <= firstPage.meta.totalPages; page += 1) {
    const next = await listSitesRequest(client, { page, limit: 100, sort: 'name', order: 'asc' });
    all.push(...next.data);
  }
  return all;
}

export function useAllSites(enabled = true) {
  const { user, hasAllPermissions, hasPermission } = useAuth();
  const canReadAllSites = hasAllPermissions([PERMISSIONS.SITES_READ, PERMISSIONS.SCOPE_ALL_SITES]);
  const isAssignedSupervisor =
    user?.role === 'SITE_SUPERVISOR' &&
    hasPermission(PERMISSIONS.SITES_READ) &&
    user.assignedSiteIds.length > 0;
  const scopeKey =
    user?.role === 'SITE_SUPERVISOR' ? [...user.assignedSiteIds].sort().join(',') : 'all';

  return useQuery({
    queryKey: [...siteKeys.options(), user?.role ?? 'anon', scopeKey] as const,
    queryFn: () => fetchAllSitesRequest(apiClient),
    staleTime: 30_000,
    enabled: enabled && (canReadAllSites || isAssignedSupervisor),
  });
}

export function listSitesRequest(client: Client, params: ListSitesParams) {
  return client.get('/sites', paginatedSitesResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    status: params.status,
  });
}

export function createSiteRequest(client: Client, input: CreateSiteInput) {
  return client.post('/sites', input, siteSchema);
}

export function updateSiteRequest(client: Client, id: string, input: UpdateSiteInput) {
  return client.patch(`/sites/${id}`, input, siteSchema);
}

export function deleteSiteRequest(client: Client, id: string) {
  return client.delete(`/sites/${id}`);
}

export function useSites(params: ListSitesParams, enabled = true) {
  return useQuery({
    queryKey: siteKeys.list(params),
    queryFn: () => listSitesRequest(apiClient, params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useCreateSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSiteInput) => createSiteRequest(apiClient, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: siteKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}

export function useUpdateSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateSiteInput }) =>
      updateSiteRequest(apiClient, id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: siteKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
    },
  });
}

export function useDeleteSite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteSiteRequest(apiClient, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: siteKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}
