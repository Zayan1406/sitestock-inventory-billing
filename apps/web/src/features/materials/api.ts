import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  materialSchema,
  paginatedMaterialsResponseSchema,
  type CreateMaterialInput,
  type MATERIAL_SORT_FIELDS,
  type MaterialDto,
  type UpdateMaterialInput,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { dashboardKeys } from '../dashboard/api.js';

export type MaterialSortField = (typeof MATERIAL_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListMaterialsParams {
  page: number;
  limit: number;
  sort: MaterialSortField;
  order: SortOrder;
  q?: string | undefined;
  categoryId?: string | undefined;
  isActive?: boolean | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const materialKeys = {
  all: ['materials'] as const,
  list: (params: ListMaterialsParams) => [...materialKeys.all, 'list', params] as const,
  options: () => [...materialKeys.all, 'options'] as const,
};

export async function fetchAllMaterialsRequest(client: Client): Promise<MaterialDto[]> {
  const firstPage = await listMaterialsRequest(client, {
    page: 1,
    limit: 100,
    sort: 'name',
    order: 'asc',
  });
  if (firstPage.meta.totalPages <= 1) return firstPage.data;
  const all = [...firstPage.data];
  for (let page = 2; page <= firstPage.meta.totalPages; page += 1) {
    const next = await listMaterialsRequest(client, {
      page,
      limit: 100,
      sort: 'name',
      order: 'asc',
    });
    all.push(...next.data);
  }
  return all;
}

export function useAllMaterials() {
  return useQuery({
    queryKey: materialKeys.options(),
    queryFn: () => fetchAllMaterialsRequest(apiClient),
    staleTime: 30_000,
  });
}

export function listMaterialsRequest(client: Client, params: ListMaterialsParams) {
  return client.get('/materials', paginatedMaterialsResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    categoryId: params.categoryId || undefined,
    isActive: params.isActive,
  });
}

export function createMaterialRequest(client: Client, input: CreateMaterialInput) {
  return client.post('/materials', input, materialSchema);
}

export function updateMaterialRequest(client: Client, id: string, input: UpdateMaterialInput) {
  return client.patch(`/materials/${id}`, input, materialSchema);
}

export function deleteMaterialRequest(client: Client, id: string) {
  return client.delete(`/materials/${id}`);
}

export function useMaterials(params: ListMaterialsParams) {
  return useQuery({
    queryKey: materialKeys.list(params),
    queryFn: () => listMaterialsRequest(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function useCreateMaterial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateMaterialInput) => createMaterialRequest(apiClient, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: materialKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}

export function useUpdateMaterial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateMaterialInput }) =>
      updateMaterialRequest(apiClient, id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: materialKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
    },
  });
}

export function useDeleteMaterial() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteMaterialRequest(apiClient, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: materialKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}
