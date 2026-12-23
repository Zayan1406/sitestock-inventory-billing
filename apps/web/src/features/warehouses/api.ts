import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  PERMISSIONS,
  paginatedWarehousesResponseSchema,
  warehouseSchema,
  type CreateWarehouseInput,
  type UpdateWarehouseInput,
  type WAREHOUSE_SORT_FIELDS,
  type WarehouseDto,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { useAuth } from '../auth/AuthProvider.js';
import { dashboardKeys } from '../dashboard/api.js';

export type WarehouseSortField = (typeof WAREHOUSE_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListWarehousesParams {
  page: number;
  limit: number;
  sort: WarehouseSortField;
  order: SortOrder;
  q?: string | undefined;
  isActive?: boolean | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const warehouseKeys = {
  all: ['warehouses'] as const,
  list: (params: ListWarehousesParams) => [...warehouseKeys.all, 'list', params] as const,
  options: () => [...warehouseKeys.all, 'options'] as const,
};

export async function fetchAllWarehousesRequest(client: Client): Promise<WarehouseDto[]> {
  const firstPage = await listWarehousesRequest(client, {
    page: 1,
    limit: 100,
    sort: 'name',
    order: 'asc',
  });
  if (firstPage.meta.totalPages <= 1) return firstPage.data;
  const all = [...firstPage.data];
  for (let page = 2; page <= firstPage.meta.totalPages; page += 1) {
    const next = await listWarehousesRequest(client, {
      page,
      limit: 100,
      sort: 'name',
      order: 'asc',
    });
    all.push(...next.data);
  }
  return all;
}

export function useAllWarehouses(enabled = true) {
  const { hasPermission } = useAuth();
  const canReadWarehouses = hasPermission(PERMISSIONS.WAREHOUSES_READ);
  return useQuery({
    queryKey: warehouseKeys.options(),
    queryFn: () => fetchAllWarehousesRequest(apiClient),
    staleTime: 30_000,
    enabled: enabled && canReadWarehouses,
  });
}

export function listWarehousesRequest(client: Client, params: ListWarehousesParams) {
  return client.get('/warehouses', paginatedWarehousesResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    isActive: params.isActive,
  });
}

export function createWarehouseRequest(client: Client, input: CreateWarehouseInput) {
  return client.post('/warehouses', input, warehouseSchema);
}

export function updateWarehouseRequest(client: Client, id: string, input: UpdateWarehouseInput) {
  return client.patch(`/warehouses/${id}`, input, warehouseSchema);
}

export function deleteWarehouseRequest(client: Client, id: string) {
  return client.delete(`/warehouses/${id}`);
}

export function useWarehouses(params: ListWarehousesParams) {
  return useQuery({
    queryKey: warehouseKeys.list(params),
    queryFn: () => listWarehousesRequest(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function useCreateWarehouse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateWarehouseInput) => createWarehouseRequest(apiClient, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}

export function useUpdateWarehouse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateWarehouseInput }) =>
      updateWarehouseRequest(apiClient, id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
    },
  });
}

export function useDeleteWarehouse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteWarehouseRequest(apiClient, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: warehouseKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}
