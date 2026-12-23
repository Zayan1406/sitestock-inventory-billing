import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  paginatedSuppliersResponseSchema,
  supplierSchema,
  type CreateSupplierInput,
  type SUPPLIER_SORT_FIELDS,
  type SupplierDto,
  type UpdateSupplierInput,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { dashboardKeys } from '../dashboard/api.js';

export type SupplierSortField = (typeof SUPPLIER_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListSuppliersParams {
  page: number;
  limit: number;
  sort: SupplierSortField;
  order: SortOrder;
  q?: string | undefined;
  isActive?: boolean | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const supplierKeys = {
  all: ['suppliers'] as const,
  list: (params: ListSuppliersParams) => [...supplierKeys.all, 'list', params] as const,
  options: () => [...supplierKeys.all, 'options'] as const,
};

export async function fetchAllSuppliersRequest(client: Client): Promise<SupplierDto[]> {
  const firstPage = await listSuppliersRequest(client, {
    page: 1,
    limit: 100,
    sort: 'name',
    order: 'asc',
  });
  if (firstPage.meta.totalPages <= 1) return firstPage.data;
  const all = [...firstPage.data];
  for (let page = 2; page <= firstPage.meta.totalPages; page += 1) {
    const next = await listSuppliersRequest(client, {
      page,
      limit: 100,
      sort: 'name',
      order: 'asc',
    });
    all.push(...next.data);
  }
  return all;
}

export function useAllSuppliers() {
  return useQuery({
    queryKey: supplierKeys.options(),
    queryFn: () => fetchAllSuppliersRequest(apiClient),
    staleTime: 30_000,
  });
}

export function listSuppliersRequest(client: Client, params: ListSuppliersParams) {
  return client.get('/suppliers', paginatedSuppliersResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    isActive: params.isActive,
  });
}

export function createSupplierRequest(client: Client, input: CreateSupplierInput) {
  return client.post('/suppliers', input, supplierSchema);
}

export function updateSupplierRequest(client: Client, id: string, input: UpdateSupplierInput) {
  return client.patch(`/suppliers/${id}`, input, supplierSchema);
}

export function deleteSupplierRequest(client: Client, id: string) {
  return client.delete(`/suppliers/${id}`);
}

export function useSuppliers(params: ListSuppliersParams) {
  return useQuery({
    queryKey: supplierKeys.list(params),
    queryFn: () => listSuppliersRequest(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function useCreateSupplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSupplierInput) => createSupplierRequest(apiClient, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: supplierKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}

export function useUpdateSupplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateSupplierInput }) =>
      updateSupplierRequest(apiClient, id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: supplierKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
    },
  });
}

export function useDeleteSupplier() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteSupplierRequest(apiClient, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: supplierKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}
