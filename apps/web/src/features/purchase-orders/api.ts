import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  paginatedPurchaseOrdersResponseSchema,
  purchaseOrderDetailSchema,
  purchaseOrderSchema,
  type CreatePurchaseOrderRequest,
  type LocationType,
  type PURCHASE_ORDER_SORT_FIELDS,
  type PurchaseOrderDto,
  type PurchaseOrderStatus,
  type UpdatePurchaseOrderRequest,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { dashboardKeys } from '../dashboard/api.js';

export type PurchaseOrderSortField = (typeof PURCHASE_ORDER_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListPurchaseOrdersParams {
  page: number;
  limit: number;
  sort: PurchaseOrderSortField;
  order: SortOrder;
  q?: string | undefined;
  supplierId?: string | undefined;
  status?: PurchaseOrderStatus | undefined;
  destinationLocationType?: LocationType | undefined;
  destinationWarehouseId?: string | undefined;
  destinationSiteId?: string | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const purchaseOrderKeys = {
  all: ['purchase-orders'] as const,
  list: (params: ListPurchaseOrdersParams) => [...purchaseOrderKeys.all, 'list', params] as const,
  detail: (id: string) => [...purchaseOrderKeys.all, 'detail', id] as const,
  eligibleForReceipt: () => [...purchaseOrderKeys.all, 'eligible-for-receipt'] as const,
};

export function listPurchaseOrdersRequest(client: Client, params: ListPurchaseOrdersParams) {
  return client.get('/purchase-orders', paginatedPurchaseOrdersResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    supplierId: params.supplierId || undefined,
    status: params.status || undefined,
    destinationLocationType: params.destinationLocationType || undefined,
    destinationWarehouseId: params.destinationWarehouseId || undefined,
    destinationSiteId: params.destinationSiteId || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
  });
}

export function getPurchaseOrderDetailRequest(client: Client, id: string) {
  return client.get(`/purchase-orders/${id}`, purchaseOrderDetailSchema);
}

export function createPurchaseOrderRequest(client: Client, input: CreatePurchaseOrderRequest) {
  return client.post('/purchase-orders', input, purchaseOrderSchema);
}

export function updatePurchaseOrderRequest(
  client: Client,
  id: string,
  input: UpdatePurchaseOrderRequest,
) {
  return client.patch(`/purchase-orders/${id}`, input, purchaseOrderSchema);
}

export function orderPurchaseOrderRequest(client: Client, id: string) {
  return client.post(`/purchase-orders/${id}/order`, {}, purchaseOrderSchema);
}

export function cancelPurchaseOrderRequest(client: Client, id: string) {
  return client.post(`/purchase-orders/${id}/cancel`, {}, purchaseOrderSchema);
}

export async function fetchEligiblePurchaseOrdersRequest(
  client: Client,
): Promise<PurchaseOrderDto[]> {
  const [ordered, partial] = await Promise.all([
    listPurchaseOrdersRequest(client, {
      page: 1,
      limit: 100,
      sort: 'orderDate',
      order: 'desc',
      status: 'ORDERED',
    }),
    listPurchaseOrdersRequest(client, {
      page: 1,
      limit: 100,
      sort: 'orderDate',
      order: 'desc',
      status: 'PARTIALLY_RECEIVED',
    }),
  ]);
  return [...ordered.data, ...partial.data].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function usePurchaseOrders(params: ListPurchaseOrdersParams) {
  return useQuery({
    queryKey: purchaseOrderKeys.list(params),
    queryFn: () => listPurchaseOrdersRequest(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function usePurchaseOrderDetail(id: string | undefined) {
  return useQuery({
    queryKey: purchaseOrderKeys.detail(id ?? ''),
    queryFn: () => getPurchaseOrderDetailRequest(apiClient, id!),
    enabled: Boolean(id),
  });
}

export function useEligiblePurchaseOrders(enabled = true) {
  return useQuery({
    queryKey: purchaseOrderKeys.eligibleForReceipt(),
    queryFn: () => fetchEligiblePurchaseOrdersRequest(apiClient),
    enabled,
  });
}

export function useCreatePurchaseOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreatePurchaseOrderRequest) => createPurchaseOrderRequest(apiClient, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}

export function useUpdatePurchaseOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdatePurchaseOrderRequest }) =>
      updatePurchaseOrderRequest(apiClient, id, input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
    },
  });
}

export function useOrderPurchaseOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => orderPurchaseOrderRequest(apiClient, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
    },
  });
}

export function useCancelPurchaseOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => cancelPurchaseOrderRequest(apiClient, id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
    },
  });
}
