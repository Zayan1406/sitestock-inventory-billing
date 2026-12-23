import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  materialConsumptionDetailSchema,
  materialConsumptionTransactionResponseSchema,
  paginatedMaterialConsumptionsResponseSchema,
  type CreateMaterialConsumptionRequest,
  type MATERIAL_CONSUMPTION_SORT_FIELDS,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { dashboardKeys } from '../dashboard/api.js';
import { inventoryKeys } from '../inventory/api.js';

export type ConsumptionSortField = (typeof MATERIAL_CONSUMPTION_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListConsumptionsParams {
  page: number;
  limit: number;
  sort: ConsumptionSortField;
  order: SortOrder;
  q?: string | undefined;
  siteId?: string | undefined;
  materialId?: string | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const consumptionKeys = {
  all: ['consumptions'] as const,
  list: (params: ListConsumptionsParams) => [...consumptionKeys.all, 'list', params] as const,
  detail: (id: string) => [...consumptionKeys.all, 'detail', id] as const,
};

export function listConsumptionsRequest(client: Client, params: ListConsumptionsParams) {
  return client.get('/inventory/consumptions', paginatedMaterialConsumptionsResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    siteId: params.siteId || undefined,
    materialId: params.materialId || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
  });
}

export function getConsumptionDetailRequest(client: Client, id: string) {
  return client.get(`/inventory/consumptions/${id}`, materialConsumptionDetailSchema);
}

export function postConsumptionRequest(
  client: Client,
  input: CreateMaterialConsumptionRequest,
  idempotencyKey: string,
) {
  return client.post(
    '/inventory/consumptions',
    input,
    materialConsumptionTransactionResponseSchema,
    { 'Idempotency-Key': idempotencyKey },
  );
}

export function useConsumptions(params: ListConsumptionsParams, enabled = true) {
  return useQuery({
    queryKey: consumptionKeys.list(params),
    queryFn: () => listConsumptionsRequest(apiClient, params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useConsumptionDetail(id: string | undefined) {
  return useQuery({
    queryKey: consumptionKeys.detail(id ?? ''),
    queryFn: () => getConsumptionDetailRequest(apiClient, id!),
    enabled: Boolean(id),
  });
}

export function usePostConsumption() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateMaterialConsumptionRequest;
      idempotencyKey: string;
    }) => postConsumptionRequest(apiClient, input, idempotencyKey),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: consumptionKeys.all });
      void queryClient.invalidateQueries({ queryKey: inventoryKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}
