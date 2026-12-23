import { useQuery } from '@tanstack/react-query';
import {
  apiErrorSchema,
  materialConsumptionReportResponseSchema,
  purchaseGoodsReceiptReportResponseSchema,
  returnsWastageReportResponseSchema,
  siteStockReportResponseSchema,
  stockMovementReportResponseSchema,
  stockSummaryReportResponseSchema,
  warehouseStockReportResponseSchema,
  type MeasurementUnit,
  type PurchaseOrderStatus,
  type ReportExportFormat,
  type ReportExportSlug,
  type ReportMovementActivityType,
  type STOCK_SUMMARY_REPORT_SORT_FIELDS,
} from '@inventory/shared';
import {
  ApiClientError,
  apiClient,
  buildUrl,
  configuredApiBaseUrl,
  notifyUnauthorized,
  type QueryParamValue,
  type createApiClient,
} from '../../lib/api-client.js';

type Client = ReturnType<typeof createApiClient>;
export type ReportSortOrder = 'asc' | 'desc';
export type StockSummarySortField = (typeof STOCK_SUMMARY_REPORT_SORT_FIELDS)[number];

export interface StockSummaryParams {
  page: number;
  limit: number;
  q?: string | undefined;
  categoryId?: string | undefined;
  unit?: MeasurementUnit | undefined;
  includeZeroStock?: boolean | undefined;
  sort?: StockSummarySortField | undefined;
  order?: ReportSortOrder | undefined;
}

export interface WarehouseStockReportParams {
  page: number;
  limit: number;
  q?: string | undefined;
  warehouseId?: string | undefined;
  materialId?: string | undefined;
  unit?: MeasurementUnit | undefined;
  includeZeroStock?: boolean | undefined;
  order?: ReportSortOrder | undefined;
}

export interface SiteStockReportParams {
  page: number;
  limit: number;
  q?: string | undefined;
  siteId?: string | undefined;
  materialId?: string | undefined;
  unit?: MeasurementUnit | undefined;
  includeZeroStock?: boolean | undefined;
  order?: ReportSortOrder | undefined;
}

export interface MaterialConsumptionReportParams {
  page: number;
  limit: number;
  q?: string | undefined;
  siteId?: string | undefined;
  materialId?: string | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
  order?: ReportSortOrder | undefined;
}

export interface ReturnsWastageReportParams {
  page: number;
  limit: number;
  q?: string | undefined;
  siteId?: string | undefined;
  warehouseId?: string | undefined;
  materialId?: string | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
  order?: ReportSortOrder | undefined;
}

export interface PurchasesGrnReportParams {
  page: number;
  limit: number;
  q?: string | undefined;
  supplierId?: string | undefined;
  status?: PurchaseOrderStatus | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
  order?: ReportSortOrder | undefined;
}

export interface StockMovementsReportParams {
  page: number;
  limit: number;
  q?: string | undefined;
  materialId?: string | undefined;
  warehouseId?: string | undefined;
  siteId?: string | undefined;
  activityType?: ReportMovementActivityType | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
  order?: ReportSortOrder | undefined;
}

export const reportKeys = {
  all: ['reports'] as const,
  stockSummary: (params: StockSummaryParams) =>
    [...reportKeys.all, 'stock-summary', params] as const,
  warehouseStock: (params: WarehouseStockReportParams) =>
    [...reportKeys.all, 'warehouse-stock', params] as const,
  siteStock: (params: SiteStockReportParams) => [...reportKeys.all, 'site-stock', params] as const,
  materialConsumption: (params: MaterialConsumptionReportParams) =>
    [...reportKeys.all, 'material-consumption', params] as const,
  returnsWastage: (params: ReturnsWastageReportParams) =>
    [...reportKeys.all, 'returns-wastage', params] as const,
  purchasesGrn: (params: PurchasesGrnReportParams) =>
    [...reportKeys.all, 'purchases-goods-receipts', params] as const,
  stockMovements: (params: StockMovementsReportParams) =>
    [...reportKeys.all, 'stock-movements', params] as const,
};

export function fetchStockSummaryReport(client: Client, params: StockSummaryParams) {
  return client.get('/reports/stock-summary', stockSummaryReportResponseSchema, {
    page: params.page,
    limit: params.limit,
    q: params.q?.trim() || undefined,
    categoryId: params.categoryId || undefined,
    unit: params.unit || undefined,
    includeZeroStock: params.includeZeroStock ? 'true' : undefined,
    sort: params.sort,
    order: params.order,
  });
}

export function fetchWarehouseStockReport(client: Client, params: WarehouseStockReportParams) {
  return client.get('/reports/warehouse-stock', warehouseStockReportResponseSchema, {
    page: params.page,
    limit: params.limit,
    q: params.q?.trim() || undefined,
    warehouseId: params.warehouseId || undefined,
    materialId: params.materialId || undefined,
    unit: params.unit || undefined,
    includeZeroStock: params.includeZeroStock ? 'true' : undefined,
    order: params.order,
  });
}

export function fetchSiteStockReport(client: Client, params: SiteStockReportParams) {
  return client.get('/reports/site-stock', siteStockReportResponseSchema, {
    page: params.page,
    limit: params.limit,
    q: params.q?.trim() || undefined,
    siteId: params.siteId || undefined,
    materialId: params.materialId || undefined,
    unit: params.unit || undefined,
    includeZeroStock: params.includeZeroStock ? 'true' : undefined,
    order: params.order,
  });
}

export function fetchMaterialConsumptionReport(
  client: Client,
  params: MaterialConsumptionReportParams,
) {
  return client.get('/reports/material-consumption', materialConsumptionReportResponseSchema, {
    page: params.page,
    limit: params.limit,
    q: params.q?.trim() || undefined,
    siteId: params.siteId || undefined,
    materialId: params.materialId || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
    order: params.order,
  });
}

export function fetchReturnsWastageReport(client: Client, params: ReturnsWastageReportParams) {
  return client.get('/reports/returns-wastage', returnsWastageReportResponseSchema, {
    page: params.page,
    limit: params.limit,
    q: params.q?.trim() || undefined,
    siteId: params.siteId || undefined,
    warehouseId: params.warehouseId || undefined,
    materialId: params.materialId || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
    order: params.order,
  });
}

export function fetchPurchasesGrnReport(client: Client, params: PurchasesGrnReportParams) {
  return client.get('/reports/purchases-goods-receipts', purchaseGoodsReceiptReportResponseSchema, {
    page: params.page,
    limit: params.limit,
    q: params.q?.trim() || undefined,
    supplierId: params.supplierId || undefined,
    status: params.status || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
    order: params.order,
  });
}

export function fetchStockMovementsReport(client: Client, params: StockMovementsReportParams) {
  return client.get('/reports/stock-movements', stockMovementReportResponseSchema, {
    page: params.page,
    limit: params.limit,
    q: params.q?.trim() || undefined,
    materialId: params.materialId || undefined,
    warehouseId: params.warehouseId || undefined,
    siteId: params.siteId || undefined,
    activityType: params.activityType || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
    order: params.order,
  });
}

export function useStockSummaryReport(params: StockSummaryParams) {
  return useQuery({
    queryKey: reportKeys.stockSummary(params),
    queryFn: () => fetchStockSummaryReport(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function useWarehouseStockReport(params: WarehouseStockReportParams) {
  return useQuery({
    queryKey: reportKeys.warehouseStock(params),
    queryFn: () => fetchWarehouseStockReport(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function useSiteStockReport(params: SiteStockReportParams) {
  return useQuery({
    queryKey: reportKeys.siteStock(params),
    queryFn: () => fetchSiteStockReport(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function useMaterialConsumptionReport(params: MaterialConsumptionReportParams) {
  return useQuery({
    queryKey: reportKeys.materialConsumption(params),
    queryFn: () => fetchMaterialConsumptionReport(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function useReturnsWastageReport(params: ReturnsWastageReportParams) {
  return useQuery({
    queryKey: reportKeys.returnsWastage(params),
    queryFn: () => fetchReturnsWastageReport(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function usePurchasesGrnReport(params: PurchasesGrnReportParams) {
  return useQuery({
    queryKey: reportKeys.purchasesGrn(params),
    queryFn: () => fetchPurchasesGrnReport(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

export function useStockMovementsReport(params: StockMovementsReportParams) {
  return useQuery({
    queryKey: reportKeys.stockMovements(params),
    queryFn: () => fetchStockMovementsReport(apiClient, params),
    placeholderData: (previousData) => previousData,
  });
}

function extractFilenameFromHeader(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const match = /filename="([^"]+)"/i.exec(disposition);
  return match?.[1]?.trim() || fallback;
}

export async function downloadReportExport(
  slug: ReportExportSlug,
  format: ReportExportFormat,
  filters: Record<string, QueryParamValue>,
  options?: {
    baseUrl?: string;
    fetchImpl?: typeof fetch;
    triggerDownload?: (blob: Blob, filename: string) => void;
  },
): Promise<string> {
  const baseUrl = options?.baseUrl ?? configuredApiBaseUrl;
  const fetchImpl = options?.fetchImpl ?? ((...args) => globalThis.fetch(...args));
  const exportPath = `/reports/${slug}/export`;
  const url = buildUrl(baseUrl, exportPath, { ...filters, format });

  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept:
          format === 'csv'
            ? 'text/csv'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    });
  } catch {
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the inventory API server to export this report.',
    );
  }

  if (!response.ok) {
    if (response.status === 401) {
      notifyUnauthorized(exportPath);
    }
    const contentType = response.headers.get('content-type') ?? '';
    const payload: unknown = contentType.includes('application/json')
      ? await response.json()
      : undefined;
    const parsedError = apiErrorSchema.safeParse(payload);
    if (parsedError.success) {
      throw new ApiClientError(
        response.status,
        parsedError.data.error.code,
        parsedError.data.error.message,
        {
          requestId: parsedError.data.error.requestId,
          details: parsedError.data.error.details,
        },
      );
    }
    throw new ApiClientError(
      response.status,
      'EXPORT_FAILED',
      `Export failed with status ${response.status}`,
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const fallbackName = `${slug}-${today}.${format}`;
  const filename = extractFilenameFromHeader(
    response.headers.get('content-disposition'),
    fallbackName,
  );
  const blob = await response.blob();

  if (options?.triggerDownload) {
    options.triggerDownload(blob, filename);
  } else {
    const objectUrl = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.rel = 'noopener';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  }

  return filename;
}
