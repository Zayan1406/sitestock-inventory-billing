import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  materialWastageDetailSchema,
  materialWastageTransactionResponseSchema,
  paginatedMaterialWastagesResponseSchema,
  type CreateMaterialWastageRequest,
  type MATERIAL_WASTAGE_SORT_FIELDS,
  type WastageReason,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { dashboardKeys } from '../dashboard/api.js';
import { inventoryKeys } from '../inventory/api.js';

export type WastageSortField = (typeof MATERIAL_WASTAGE_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListWastagesParams {
  page: number;
  limit: number;
  sort: WastageSortField;
  order: SortOrder;
  q?: string | undefined;
  siteId?: string | undefined;
  materialId?: string | undefined;
  reason?: WastageReason | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const wastageKeys = {
  all: ['wastages'] as const,
  list: (params: ListWastagesParams) => [...wastageKeys.all, 'list', params] as const,
  detail: (id: string) => [...wastageKeys.all, 'detail', id] as const,
};

export function listWastagesRequest(client: Client, params: ListWastagesParams) {
  return client.get('/inventory/wastages', paginatedMaterialWastagesResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    siteId: params.siteId || undefined,
    materialId: params.materialId || undefined,
    reason: params.reason || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
  });
}

export function getWastageDetailRequest(client: Client, id: string) {
  return client.get(`/inventory/wastages/${id}`, materialWastageDetailSchema);
}

export function postWastageRequest(
  client: Client,
  input: CreateMaterialWastageRequest,
  idempotencyKey: string,
) {
  return client.post('/inventory/wastages', input, materialWastageTransactionResponseSchema, {
    'Idempotency-Key': idempotencyKey,
  });
}

export function useWastages(params: ListWastagesParams, enabled = true) {
  return useQuery({
    queryKey: wastageKeys.list(params),
    queryFn: () => listWastagesRequest(apiClient, params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useWastageDetail(id: string | undefined) {
  return useQuery({
    queryKey: wastageKeys.detail(id ?? ''),
    queryFn: () => getWastageDetailRequest(apiClient, id!),
    enabled: Boolean(id),
  });
}

export function usePostWastage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateMaterialWastageRequest;
      idempotencyKey: string;
    }) => postWastageRequest(apiClient, input, idempotencyKey),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: wastageKeys.all });
      void queryClient.invalidateQueries({ queryKey: inventoryKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}
