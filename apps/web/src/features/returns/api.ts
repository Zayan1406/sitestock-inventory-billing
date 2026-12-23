import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  materialReturnDetailSchema,
  materialReturnTransactionResponseSchema,
  paginatedMaterialReturnsResponseSchema,
  type CreateMaterialReturnRequest,
  type MATERIAL_RETURN_SORT_FIELDS,
  type ReturnReason,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { dashboardKeys } from '../dashboard/api.js';
import { inventoryKeys } from '../inventory/api.js';

export type ReturnSortField = (typeof MATERIAL_RETURN_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListReturnsParams {
  page: number;
  limit: number;
  sort: ReturnSortField;
  order: SortOrder;
  q?: string | undefined;
  siteId?: string | undefined;
  warehouseId?: string | undefined;
  materialId?: string | undefined;
  reason?: ReturnReason | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const returnKeys = {
  all: ['returns'] as const,
  list: (params: ListReturnsParams) => [...returnKeys.all, 'list', params] as const,
  detail: (id: string) => [...returnKeys.all, 'detail', id] as const,
};

export function listReturnsRequest(client: Client, params: ListReturnsParams) {
  return client.get('/inventory/returns', paginatedMaterialReturnsResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    siteId: params.siteId || undefined,
    warehouseId: params.warehouseId || undefined,
    materialId: params.materialId || undefined,
    reason: params.reason || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
  });
}

export function getReturnDetailRequest(client: Client, id: string) {
  return client.get(`/inventory/returns/${id}`, materialReturnDetailSchema);
}

export function postReturnRequest(
  client: Client,
  input: CreateMaterialReturnRequest,
  idempotencyKey: string,
) {
  return client.post('/inventory/returns', input, materialReturnTransactionResponseSchema, {
    'Idempotency-Key': idempotencyKey,
  });
}

export function useReturns(params: ListReturnsParams, enabled = true) {
  return useQuery({
    queryKey: returnKeys.list(params),
    queryFn: () => listReturnsRequest(apiClient, params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useReturnDetail(id: string | undefined) {
  return useQuery({
    queryKey: returnKeys.detail(id ?? ''),
    queryFn: () => getReturnDetailRequest(apiClient, id!),
    enabled: Boolean(id),
  });
}

export function usePostReturn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateMaterialReturnRequest;
      idempotencyKey: string;
    }) => postReturnRequest(apiClient, input, idempotencyKey),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: returnKeys.all });
      void queryClient.invalidateQueries({ queryKey: inventoryKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}
