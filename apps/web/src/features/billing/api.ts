import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  billSchema,
  billingMachineSchema,
  billingSummarySchema,
  importBillsResponseSchema,
  listBillingMachinesResponseSchema,
  listMachinePresetsResponseSchema,
  listPrintJobsResponseSchema,
  paginatedBillsResponseSchema,
  renderedReceiptResponseSchema,
  type BillStatus,
  type BillType,
  type CreateBillRequest,
  type CreateBillingMachineRequest,
  type DispatchPrintJobRequest,
  type ImportBillsRequest,
  type LocationType,
  type PaymentStatus,
  type RecordBillPaymentRequest,
  type UpdateBillingMachineRequest,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';
import { dashboardKeys } from '../dashboard/api.js';
import { inventoryKeys } from '../inventory/api.js';
import { materialKeys } from '../materials/api.js';
import { reportKeys } from '../reports/api.js';
import { siteKeys } from '../sites/api.js';
import { warehouseKeys } from '../warehouses/api.js';

export type BillSortField = 'billDate' | 'billNumber' | 'grandTotal' | 'createdAt';

export interface ListBillsParams {
  page: number;
  limit: number;
  sort: BillSortField;
  order: 'asc' | 'desc';
  q?: string | undefined;
  billType?: BillType | undefined;
  status?: BillStatus | undefined;
  paymentStatus?: PaymentStatus | undefined;
  locationType?: LocationType | undefined;
  locationId?: string | undefined;
  fromDate?: string | undefined;
  toDate?: string | undefined;
}

type Client = ReturnType<typeof createApiClient>;

export const billingKeys = {
  all: ['billing'] as const,
  summary: () => [...billingKeys.all, 'summary'] as const,
  list: (params: ListBillsParams) => [...billingKeys.all, 'bills', params] as const,
  detail: (id: string) => [...billingKeys.all, 'bill', id] as const,
  machines: () => [...billingKeys.all, 'machines'] as const,
  presets: () => [...billingKeys.all, 'presets'] as const,
  printJobs: () => [...billingKeys.all, 'print-jobs'] as const,
};

export function listBillsRequest(client: Client, params: ListBillsParams) {
  return client.get('/bills', paginatedBillsResponseSchema, {
    page: params.page,
    limit: params.limit,
    sort: params.sort,
    order: params.order,
    q: params.q?.trim() || undefined,
    billType: params.billType || undefined,
    status: params.status || undefined,
    paymentStatus: params.paymentStatus || undefined,
    locationType: params.locationType || undefined,
    locationId: params.locationId || undefined,
    fromDate: params.fromDate || undefined,
    toDate: params.toDate || undefined,
  });
}

export function useBillingSummary() {
  return useQuery({
    queryKey: billingKeys.summary(),
    queryFn: () => apiClient.get('/billing/summary', billingSummarySchema),
  });
}

export function useBills(params: ListBillsParams) {
  return useQuery({
    queryKey: billingKeys.list(params),
    queryFn: () => listBillsRequest(apiClient, params),
    placeholderData: (prev) => prev,
  });
}

export function useBillingMachines() {
  return useQuery({
    queryKey: billingKeys.machines(),
    queryFn: () => apiClient.get('/billing/machines', listBillingMachinesResponseSchema),
  });
}

export function useMachinePresets() {
  return useQuery({
    queryKey: billingKeys.presets(),
    queryFn: () => apiClient.get('/billing/presets', listMachinePresetsResponseSchema),
  });
}

export function usePrintJobs() {
  return useQuery({
    queryKey: billingKeys.printJobs(),
    queryFn: () => apiClient.get('/billing/print-jobs', listPrintJobsResponseSchema),
  });
}

function invalidateAfterBillStockChange(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ queryKey: billingKeys.all });
  void qc.invalidateQueries({ queryKey: inventoryKeys.all });
  void qc.invalidateQueries({ queryKey: dashboardKeys.all });
  void qc.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
  void qc.invalidateQueries({ queryKey: materialKeys.all });
  void qc.invalidateQueries({ queryKey: reportKeys.all });
  void qc.invalidateQueries({ queryKey: warehouseKeys.all });
  void qc.invalidateQueries({ queryKey: siteKeys.all });
}

export function useCreateBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateBillRequest) => apiClient.post('/bills', input, billSchema),
    onSuccess: () => invalidateAfterBillStockChange(qc),
  });
}

export function useIssueBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.post(`/bills/${id}/issue`, {}, billSchema),
    onSuccess: () => invalidateAfterBillStockChange(qc),
  });
}

export function useRecordBillPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RecordBillPaymentRequest }) =>
      apiClient.post(`/bills/${id}/payments`, input, billSchema),
    onSuccess: () => invalidateAfterBillStockChange(qc),
  });
}

export function useVoidBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiClient.post(`/bills/${id}/void`, { reason }, billSchema),
    onSuccess: () => invalidateAfterBillStockChange(qc),
  });
}

export function usePrintBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: DispatchPrintJobRequest }) =>
      apiClient.post(`/bills/${id}/print`, input, renderedReceiptResponseSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: billingKeys.printJobs() });
      void qc.invalidateQueries({ queryKey: billingKeys.machines() });
      void qc.invalidateQueries({ queryKey: billingKeys.summary() });
    },
  });
}

export function useCreateBillingMachine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateBillingMachineRequest) =>
      apiClient.post('/billing/machines', input, billingMachineSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: billingKeys.machines() });
      void qc.invalidateQueries({ queryKey: billingKeys.summary() });
      void qc.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}

export function useUpdateBillingMachine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateBillingMachineRequest }) =>
      apiClient.patch(`/billing/machines/${id}`, input, billingMachineSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: billingKeys.machines() });
      void qc.invalidateQueries({ queryKey: billingKeys.summary() });
    },
  });
}

export function useDeleteBillingMachine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete(`/billing/machines/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: billingKeys.machines() });
      void qc.invalidateQueries({ queryKey: billingKeys.summary() });
      void qc.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}

export function useTestPrintMachine() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiClient.post(`/billing/machines/${id}/test-print`, {}, renderedReceiptResponseSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: billingKeys.printJobs() });
      void qc.invalidateQueries({ queryKey: billingKeys.machines() });
      void qc.invalidateQueries({ queryKey: billingKeys.summary() });
    },
  });
}

export function useKickCashDrawer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiClient.post(`/billing/machines/${id}/drawer-kick`, {}, renderedReceiptResponseSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: billingKeys.printJobs() });
      void qc.invalidateQueries({ queryKey: billingKeys.machines() });
    },
  });
}

export function useImportBills() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ImportBillsRequest) =>
      apiClient.post('/billing/import', input, importBillsResponseSchema),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: billingKeys.all });
      void qc.invalidateQueries({ queryKey: inventoryKeys.all });
      void qc.invalidateQueries({ queryKey: dashboardKeys.all });
      void qc.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    },
  });
}
