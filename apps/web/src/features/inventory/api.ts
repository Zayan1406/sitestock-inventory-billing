import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  paginatedStockBalancesResponseSchema,
  paginatedStockMovementsResponseSchema,
  paginatedStockTransfersResponseSchema,
  stockTransactionResponseSchema,
  stockAlertsResponseSchema,
  stockTransferTransactionResponseSchema,
  type CreateStockTransferRequest,
  type LocationType,
  type STOCK_BALANCE_SORT_FIELDS,
  type STOCK_MOVEMENT_SORT_FIELDS,
  type STOCK_TRANSFER_SORT_FIELDS,
  type StockAdjustmentRequest,
  type StockInRequest,
  type StockMovementType,
  type StockOutRequest,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { dashboardKeys } from '../dashboard/api.js';

export type StockBalanceSortField = (typeof STOCK_BALANCE_SORT_FIELDS)[number];
export type StockMovementSortField = (typeof STOCK_MOVEMENT_SORT_FIELDS)[number];
export type StockTransferSortField = (typeof STOCK_TRANSFER_SORT_FIELDS)[number];
export type SortOrder = 'asc' | 'desc';

export interface ListStockBalancesParams {
  page: number;
  limit: number;
  sort?: StockBalanceSortField | undefined;
  order?: SortOrder | undefined;
  materialId?: string | undefined;
  locationType?: LocationType | undefined;
  warehouseId?: string | undefined;
  siteId?: string | undefined;
}

export interface ListStockMovementsParams {
  page: number;
  limit: number;
  sort: StockMovementSortField;
  order: SortOrder;
  materialId?: string | undefined;
  locationType?: LocationType | undefined;
  warehouseId?: string | undefined;
  siteId?: string | undefined;
  movementType?: StockMovementType | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
}

export interface ListStockTransfersParams {
  page: number;
  limit: number;
  sort: StockTransferSortField;
  order: SortOrder;
  materialId?: string | undefined;
  sourceLocationType?: LocationType | undefined;
  sourceWarehouseId?: string | undefined;
  sourceSiteId?: string | undefined;
  destinationLocationType?: LocationType | undefined;
  destinationWarehouseId?: string | undefined;
  destinationSiteId?: string | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const inventoryKeys = {
  all: ['inventory'] as const,
  balances: () => [...inventoryKeys.all, 'balances'] as const,
  balancesList: (params: ListStockBalancesParams) => [...inventoryKeys.balances(), params] as const,
  movements: () => [...inventoryKeys.all, 'movements'] as const,
  movementsList: (params: ListStockMovementsParams) =>
    [...inventoryKeys.movements(), params] as const,
  transfers: () => [...inventoryKeys.all, 'transfers'] as const,
  transfersList: (params: ListStockTransfersParams) =>
    [...inventoryKeys.transfers(), params] as const,
};

export function listStockBalancesRequest(client: Client, params: ListStockBalancesParams) {
  return client.get('/inventory/balances', paginatedStockBalancesResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    materialId: params.materialId || undefined,
    locationType: params.locationType || undefined,
    warehouseId: params.warehouseId || undefined,
    siteId: params.siteId || undefined,
  });
}

export function listStockMovementsRequest(client: Client, params: ListStockMovementsParams) {
  return client.get('/inventory/movements', paginatedStockMovementsResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    materialId: params.materialId || undefined,
    locationType: params.locationType || undefined,
    warehouseId: params.warehouseId || undefined,
    siteId: params.siteId || undefined,
    movementType: params.movementType || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
  });
}

export function listStockTransfersRequest(client: Client, params: ListStockTransfersParams) {
  return client.get('/inventory/transfers', paginatedStockTransfersResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    materialId: params.materialId || undefined,
    sourceLocationType: params.sourceLocationType || undefined,
    sourceWarehouseId: params.sourceWarehouseId || undefined,
    sourceSiteId: params.sourceSiteId || undefined,
    destinationLocationType: params.destinationLocationType || undefined,
    destinationWarehouseId: params.destinationWarehouseId || undefined,
    destinationSiteId: params.destinationSiteId || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
  });
}

export function postStockInRequest(client: Client, input: StockInRequest, idempotencyKey: string) {
  return client.post('/inventory/stock-in', input, stockTransactionResponseSchema, {
    'Idempotency-Key': idempotencyKey,
  });
}

export function postStockOutRequest(
  client: Client,
  input: StockOutRequest,
  idempotencyKey: string,
) {
  return client.post('/inventory/stock-out', input, stockTransactionResponseSchema, {
    'Idempotency-Key': idempotencyKey,
  });
}

export function postStockAdjustmentRequest(
  client: Client,
  input: StockAdjustmentRequest,
  idempotencyKey: string,
) {
  return client.post('/inventory/adjustments', input, stockTransactionResponseSchema, {
    'Idempotency-Key': idempotencyKey,
  });
}

export function postStockTransferRequest(
  client: Client,
  input: CreateStockTransferRequest,
  idempotencyKey: string,
) {
  return client.post('/inventory/transfers', input, stockTransferTransactionResponseSchema, {
    'Idempotency-Key': idempotencyKey,
  });
}

export function useStockBalances(params: ListStockBalancesParams, enabled = true) {
  return useQuery({
    queryKey: inventoryKeys.balancesList(params),
    queryFn: () => listStockBalancesRequest(apiClient, params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useStockBalanceLookup(
  materialId: string | undefined,
  locationType: LocationType,
  locationId: string | undefined,
) {
  return useQuery({
    queryKey: inventoryKeys.balancesList({
      page: 1,
      limit: 1,
      materialId,
      locationType,
      warehouseId: locationType === 'WAREHOUSE' ? locationId : undefined,
      siteId: locationType === 'SITE' ? locationId : undefined,
    }),
    queryFn: () =>
      listStockBalancesRequest(apiClient, {
        page: 1,
        limit: 1,
        materialId,
        locationType,
        warehouseId: locationType === 'WAREHOUSE' ? locationId : undefined,
        siteId: locationType === 'SITE' ? locationId : undefined,
      }),
    enabled: Boolean(materialId && locationId),
  });
}

export function useStockMovements(params: ListStockMovementsParams, enabled = true) {
  return useQuery({
    queryKey: inventoryKeys.movementsList(params),
    queryFn: () => listStockMovementsRequest(apiClient, params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

export function useStockTransfers(params: ListStockTransfersParams, enabled = true) {
  return useQuery({
    queryKey: inventoryKeys.transfersList(params),
    queryFn: () => listStockTransfersRequest(apiClient, params),
    enabled,
    placeholderData: (previousData) => previousData,
  });
}

function invalidateAfterInventoryMutation(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: inventoryKeys.all });
  void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
  void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
}

export function usePostStockIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ input, idempotencyKey }: { input: StockInRequest; idempotencyKey: string }) =>
      postStockInRequest(apiClient, input, idempotencyKey),
    onSuccess: () => invalidateAfterInventoryMutation(queryClient),
  });
}

export function usePostStockOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ input, idempotencyKey }: { input: StockOutRequest; idempotencyKey: string }) =>
      postStockOutRequest(apiClient, input, idempotencyKey),
    onSuccess: () => invalidateAfterInventoryMutation(queryClient),
  });
}

export function usePostStockAdjustment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: StockAdjustmentRequest;
      idempotencyKey: string;
    }) => postStockAdjustmentRequest(apiClient, input, idempotencyKey),
    onSuccess: () => invalidateAfterInventoryMutation(queryClient),
  });
}

export function usePostStockTransfer() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreateStockTransferRequest;
      idempotencyKey: string;
    }) => postStockTransferRequest(apiClient, input, idempotencyKey),
    onSuccess: () => invalidateAfterInventoryMutation(queryClient),
  });
}

export function useStockAlerts(enabled = true) {
  return useQuery({
    queryKey: [...inventoryKeys.all, 'alerts'] as const,
    queryFn: () => apiClient.get('/inventory/alerts', stockAlertsResponseSchema),
    enabled,
    staleTime: 10_000,
    refetchInterval: 30_000,
  });
}
