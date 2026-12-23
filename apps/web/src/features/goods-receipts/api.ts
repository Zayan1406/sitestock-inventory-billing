import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  goodsReceiptSchema,
  goodsReceiptTransactionResponseSchema,
  paginatedGoodsReceiptsResponseSchema,
  type CreateGoodsReceiptRequest,
  type GOODS_RECEIPT_SORT_FIELDS,
  type LocationType,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { dashboardKeys } from '../dashboard/api.js';
import { purchaseOrderKeys } from '../purchase-orders/api.js';

export type GoodsReceiptSortField = (typeof GOODS_RECEIPT_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListGoodsReceiptsParams {
  page: number;
  limit: number;
  sort: GoodsReceiptSortField;
  order: SortOrder;
  q?: string | undefined;
  purchaseOrderId?: string | undefined;
  supplierId?: string | undefined;
  materialId?: string | undefined;
  destinationLocationType?: LocationType | undefined;
  destinationWarehouseId?: string | undefined;
  destinationSiteId?: string | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const goodsReceiptKeys = {
  all: ['goods-receipts'] as const,
  list: (params: ListGoodsReceiptsParams) => [...goodsReceiptKeys.all, 'list', params] as const,
  detail: (id: string) => [...goodsReceiptKeys.all, 'detail', id] as const,
};

export function listGoodsReceiptsRequest(client: Client, params: ListGoodsReceiptsParams) {
  return client.get('/goods-receipts', paginatedGoodsReceiptsResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    purchaseOrderId: params.purchaseOrderId || undefined,
    supplierId: params.supplierId || undefined,
    materialId: params.materialId || undefined,
    destinationLocationType: params.destinationLocationType || undefined,
    destinationWarehouseId: params.destinationWarehouseId || undefined,
    destinationSiteId: params.destinationSiteId || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
  });
}

export function getGoodsReceiptByIdRequest(client: Client, id: string) {
  return client.get(`/goods-receipts/${id}`, goodsReceiptSchema);
}

export function postGoodsReceiptRequest(
  client: Client,
  input: CreateGoodsReceiptRequest,
  idempotencyKey: string,
) {
  return client.post('/goods-receipts', input, goodsReceiptTransactionResponseSchema, {
    'Idempotency-Key': idempotencyKey,
  });
}

export function useGoodsReceipts(params: ListGoodsReceiptsParams) {
  return useQuery({
    queryKey: goodsReceiptKeys.list(params),
    queryFn: () => listGoodsReceiptsRequest(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function useGoodsReceipt(id: string | undefined) {
  return useQuery({
    queryKey: goodsReceiptKeys.detail(id ?? ''),
    queryFn: () => getGoodsReceiptByIdRequest(apiClient, id!),
    enabled: Boolean(id),
  });
}

export function usePostGoodsReceipt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateGoodsReceiptRequest;
      idempotencyKey: string;
    }) => postGoodsReceiptRequest(apiClient, input, idempotencyKey),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: goodsReceiptKeys.all });
      void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all });
      void queryClient.invalidateQueries({
        queryKey: purchaseOrderKeys.detail(variables.input.purchaseOrderId),
      });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
      void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}
