import { useQuery } from '@tanstack/react-query';
import {
  dashboardSummaryResponseSchema,
  paginatedRecentActivityResponseSchema,
  purchaseSummaryResponseSchema,
  siteStockResponseSchema,
  storeStatusResponseSchema,
  usageSummaryResponseSchema,
  warehouseStockResponseSchema,
} from '@inventory/shared';
import { apiClient } from '../../lib/api-client.js';

export const dashboardKeys = {
  all: ['dashboard'] as const,
  storeStatus: () => ['system', 'store-status'] as const,
  summary: () => [...dashboardKeys.all, 'summary'] as const,
  warehouseStock: (warehouseId?: string) =>
    [...dashboardKeys.all, 'warehouse-stock', warehouseId ?? 'all'] as const,
  siteStock: (siteId?: string) => [...dashboardKeys.all, 'site-stock', siteId ?? 'all'] as const,
  purchaseSummary: (limit: number) => [...dashboardKeys.all, 'purchase-summary', limit] as const,
  usageSummary: (siteId: string | undefined, limit: number) =>
    [...dashboardKeys.all, 'usage-summary', siteId ?? 'all', limit] as const,
  recentActivity: (page: number, limit: number) =>
    [...dashboardKeys.all, 'recent-activity', page, limit] as const,
};

export function useStoreStatus() {
  return useQuery({
    queryKey: dashboardKeys.storeStatus(),
    queryFn: () => apiClient.get('/system/store-status', storeStatusResponseSchema),
    staleTime: 60_000,
  });
}

export function useDashboardSummary() {
  return useQuery({
    queryKey: dashboardKeys.summary(),
    queryFn: () => apiClient.get('/dashboard/summary', dashboardSummaryResponseSchema),
  });
}

export function useWarehouseStock(warehouseId?: string) {
  return useQuery({
    queryKey: dashboardKeys.warehouseStock(warehouseId),
    queryFn: () =>
      apiClient.get('/dashboard/warehouse-stock', warehouseStockResponseSchema, {
        warehouseId,
      }),
  });
}

export function useSiteStock(siteId?: string) {
  return useQuery({
    queryKey: dashboardKeys.siteStock(siteId),
    queryFn: () =>
      apiClient.get('/dashboard/site-stock', siteStockResponseSchema, {
        siteId,
      }),
  });
}

export function usePurchaseSummary(limit = 5) {
  return useQuery({
    queryKey: dashboardKeys.purchaseSummary(limit),
    queryFn: () =>
      apiClient.get('/dashboard/purchase-summary', purchaseSummaryResponseSchema, {
        limit,
      }),
  });
}

export function useUsageSummary(siteId?: string, limit = 5) {
  return useQuery({
    queryKey: dashboardKeys.usageSummary(siteId, limit),
    queryFn: () =>
      apiClient.get('/dashboard/usage-summary', usageSummaryResponseSchema, {
        siteId,
        limit,
      }),
  });
}

export function useRecentActivity(page: number, limit: number) {
  return useQuery({
    queryKey: dashboardKeys.recentActivity(page, limit),
    queryFn: () =>
      apiClient.get('/dashboard/recent-activity', paginatedRecentActivityResponseSchema, {
        page,
        limit,
      }),
    placeholderData: (previousData) => previousData,
  });
}
