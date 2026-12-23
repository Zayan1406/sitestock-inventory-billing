import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  PERMISSIONS,
  PURCHASE_ORDER_STATUSES,
  type PurchaseOrderDto,
  type PurchaseOrderStatus,
} from '@inventory/shared';
import { useAuth } from '../auth/AuthProvider.js';
import { EditIcon, PlusIcon, SearchIcon } from '../../components/Icons.js';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FeedbackBanner,
  INPUT_CLASS,
  LoadingBlock,
  PaginationBar,
  SectionHeader,
} from '../../components/ui.js';
import { ApiClientError } from '../../lib/api-client.js';
import { formatCurrency, formatDate, formatDateTime, formatEnumLabel } from '../../lib/format.js';
import { useDebouncedValue } from '../../lib/use-debounced-value.js';
import { PurchaseSummarySection } from '../dashboard/components/PurchaseSummarySection.js';
import { useAllSites } from '../sites/api.js';
import { useAllSuppliers } from '../suppliers/api.js';
import { useAllWarehouses } from '../warehouses/api.js';
import {
  useCancelPurchaseOrder,
  useOrderPurchaseOrder,
  usePurchaseOrders,
  type PurchaseOrderSortField,
  type SortOrder,
} from './api.js';
import { PurchaseOrderFormModal } from './PurchaseOrderFormModal.js';
import {
  canCancelPurchaseOrder,
  canEditPurchaseOrder,
  canOrderPurchaseOrder,
  canReceiveAgainstPurchaseOrder,
  poStatusTone,
} from './schema.js';

type ActiveTab = 'manage' | 'summary';

export function PurchaseOrdersPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<ActiveTab>('manage');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<PurchaseOrderStatus | ''>('');
  const [supplierFilter, setSupplierFilter] = useState('');
  const [sort, setSort] = useState<PurchaseOrderSortField>('createdAt');
  const [order, setOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [formOpen, setFormOpen] = useState(false);
  const [editingPo, setEditingPo] = useState<PurchaseOrderDto | undefined>(undefined);
  const [cancellingPo, setCancellingPo] = useState<PurchaseOrderDto | undefined>(undefined);
  const [cancelError, setCancelError] = useState<string | undefined>(undefined);
  const [orderingId, setOrderingId] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<
    { tone: 'success' | 'error'; message: string } | undefined
  >(undefined);

  const suppliersQuery = useAllSuppliers();
  const warehousesQuery = useAllWarehouses();
  const { hasPermission } = useAuth();
  const canCreatePo = hasPermission(PERMISSIONS.PO_CREATE);
  const canApprovePo = hasPermission(PERMISSIONS.PO_APPROVE);
  const canPostGrn = hasPermission(PERMISSIONS.GRN_POST);
  const sitesQuery = useAllSites();
  const poQuery = usePurchaseOrders({
    page,
    limit,
    sort,
    order,
    q: debouncedSearch,
    status: statusFilter || undefined,
    supplierId: supplierFilter || undefined,
  });

  const orderMutation = useOrderPurchaseOrder();
  const cancelMutation = useCancelPurchaseOrder();

  const supplierById = useMemo(
    () => new Map((suppliersQuery.data ?? []).map((s) => [s.id, s])),
    [suppliersQuery.data],
  );
  const warehouseById = useMemo(
    () => new Map((warehousesQuery.data ?? []).map((w) => [w.id, w])),
    [warehousesQuery.data],
  );
  const siteById = useMemo(
    () => new Map((sitesQuery.data ?? []).map((s) => [s.id, s])),
    [sitesQuery.data],
  );

  const hasActiveFilters =
    Boolean(debouncedSearch.trim()) || Boolean(statusFilter) || Boolean(supplierFilter);

  function clearFilters() {
    setSearchInput('');
    setStatusFilter('');
    setSupplierFilter('');
    setPage(1);
  }

  function resolveDestinationLabel(po: PurchaseOrderDto): string {
    if (po.destinationLocationType === 'WAREHOUSE') {
      const wh = warehouseById.get(po.destinationLocationId);
      return wh ? `${wh.name} (${wh.warehouseCode})` : 'Warehouse';
    }
    const site = siteById.get(po.destinationLocationId);
    return site ? `${site.name} (${site.siteCode})` : 'Construction Site';
  }

  async function handleOrder(po: PurchaseOrderDto) {
    if (orderingId) return;
    setOrderingId(po.id);
    setFeedback(undefined);
    try {
      const ordered = await orderMutation.mutateAsync(po.id);
      setFeedback({
        tone: 'success',
        message: `Purchase order ${ordered.poNumber} marked as ORDERED and ready for goods receiving.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message:
          error instanceof ApiClientError
            ? error.message
            : 'Unable to mark purchase order as ordered.',
      });
    } finally {
      setOrderingId(undefined);
    }
  }

  async function handleConfirmCancel() {
    if (!cancellingPo || cancelMutation.isPending) return;
    setCancelError(undefined);
    try {
      const cancelled = await cancelMutation.mutateAsync(cancellingPo.id);
      setFeedback({
        tone: 'success',
        message: `Purchase order ${cancelled.poNumber} cancelled.`,
      });
      setCancellingPo(undefined);
    } catch (error) {
      setCancelError(
        error instanceof ApiClientError ? error.message : 'Unable to cancel purchase order.',
      );
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('manage')}
          className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
            activeTab === 'manage'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
          }`}
        >
          Manage Purchase Orders
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('summary')}
          className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
            activeTab === 'summary'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
          }`}
        >
          Dashboard Summary
        </button>
      </div>

      {activeTab === 'summary' ? (
        <PurchaseSummarySection limit={10} />
      ) : (
        <section aria-labelledby="purchase-orders-heading" className="space-y-4">
          <SectionHeader
            title="Purchase Orders"
            subtitle="Create draft orders, issue orders to suppliers, and track receiving progress. Stock increases only via GRN."
            action={
              canCreatePo ? (
                <Button
                  variant="primary"
                  onClick={() => {
                    setEditingPo(undefined);
                    setFormOpen(true);
                  }}
                >
                  <PlusIcon className="h-4 w-4" />
                  New Purchase Order
                </Button>
              ) : undefined
            }
          />

          {feedback ? (
            <FeedbackBanner
              tone={feedback.tone}
              message={feedback.message}
              onDismiss={() => setFeedback(undefined)}
            />
          ) : null}

          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="relative md:col-span-4">
                <label htmlFor="po-search" className="sr-only">
                  Search purchase orders
                </label>
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="po-search"
                  type="search"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search PO number or supplier…"
                  className={`${INPUT_CLASS} pl-9`}
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="po-status-filter" className="sr-only">
                  Filter by status
                </label>
                <select
                  id="po-status-filter"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as PurchaseOrderStatus | '');
                    setPage(1);
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="">All statuses</option>
                  {PURCHASE_ORDER_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {formatEnumLabel(status)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label htmlFor="po-supplier-filter" className="sr-only">
                  Filter by supplier
                </label>
                <select
                  id="po-supplier-filter"
                  value={supplierFilter}
                  disabled={suppliersQuery.isPending}
                  onChange={(e) => {
                    setSupplierFilter(e.target.value);
                    setPage(1);
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="">All suppliers</option>
                  {(suppliersQuery.data ?? []).map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-2 md:col-span-2">
                <select
                  aria-label="Sort purchase orders"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as PurchaseOrderSortField);
                    setPage(1);
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="createdAt">Created</option>
                  <option value="orderDate">Order Date</option>
                  <option value="poNumber">PO Number</option>
                  <option value="subtotal">Total</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
                    setPage(1);
                  }}
                  className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {order === 'asc' ? 'Asc' : 'Desc'}
                </button>
              </div>

              <div className="md:col-span-2">
                <select
                  aria-label="Rows per page"
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                  className={INPUT_CLASS}
                >
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>
            </div>
          </Card>

          {poQuery.isPending ? (
            <LoadingBlock label="Loading purchase orders…" />
          ) : poQuery.isError ? (
            <ErrorBanner
              title="Unable to load purchase orders"
              message={poQuery.error.message}
              onRetry={() => void poQuery.refetch()}
            />
          ) : poQuery.data.data.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                title={
                  hasActiveFilters
                    ? 'No purchase orders match your filters'
                    : 'No purchase orders created yet'
                }
                description={
                  hasActiveFilters
                    ? 'Try adjusting your search or filter selections.'
                    : 'Create your first draft purchase order to begin procurement.'
                }
              />
              <div className="mt-4 flex justify-center">
                {hasActiveFilters ? (
                  <Button variant="secondary" onClick={clearFilters}>
                    Clear Filters
                  </Button>
                ) : canCreatePo ? (
                  <Button
                    variant="primary"
                    onClick={() => {
                      setEditingPo(undefined);
                      setFormOpen(true);
                    }}
                  >
                    <PlusIcon className="h-4 w-4" />
                    New Purchase Order
                  </Button>
                ) : null}
              </div>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-medium tracking-wide text-slate-500 uppercase">
                    <tr>
                      <th className="px-5 py-3">PO Number</th>
                      <th className="px-5 py-3">Supplier</th>
                      <th className="px-5 py-3">Destination</th>
                      <th className="px-5 py-3">Dates</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Subtotal</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {poQuery.data.data.map((po) => {
                      const supplier = supplierById.get(po.supplierId);
                      const isOrdering = orderingId === po.id;
                      return (
                        <tr key={po.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 whitespace-nowrap">
                            <Link
                              to={`/purchases/${po.id}`}
                              className="font-mono text-xs font-semibold text-amber-700 hover:text-amber-600 hover:underline"
                            >
                              {po.poNumber}
                            </Link>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              Created {formatDateTime(po.createdAt)}
                            </p>
                          </td>
                          <td className="px-5 py-3 text-xs">
                            <p className="font-medium text-slate-900">
                              {supplier?.name ?? 'Unknown supplier'}
                            </p>
                            {supplier ? (
                              <p className="font-mono text-[11px] text-slate-500">
                                {supplier.supplierCode}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-5 py-3 text-xs">
                            <p className="text-slate-800">{resolveDestinationLabel(po)}</p>
                            <p className="text-[11px] text-slate-400">
                              {formatEnumLabel(po.destinationLocationType)}
                            </p>
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-600">
                            <p>Order: {formatDate(po.orderDate)}</p>
                            {po.expectedDeliveryDate ? (
                              <p className="text-slate-400">
                                Due: {formatDate(po.expectedDeliveryDate)}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap">
                            <Badge tone={poStatusTone(po.status)}>
                              {formatEnumLabel(po.status)}
                            </Badge>
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap text-right font-mono text-xs font-semibold text-slate-900">
                            {formatCurrency(po.subtotal, po.currencyCode)}
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <Link
                                to={`/purchases/${po.id}`}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                View
                              </Link>
                              {canCreatePo && canEditPurchaseOrder(po.status) ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => {
                                    setEditingPo(po);
                                    setFormOpen(true);
                                  }}
                                  aria-label={`Edit ${po.poNumber}`}
                                >
                                  <EditIcon className="h-3.5 w-3.5" />
                                </Button>
                              ) : null}
                              {canApprovePo && canOrderPurchaseOrder(po.status) ? (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={isOrdering}
                                  onClick={() => void handleOrder(po)}
                                >
                                  {isOrdering ? 'Ordering…' : 'Order'}
                                </Button>
                              ) : null}
                              {canPostGrn && canReceiveAgainstPurchaseOrder(po.status) ? (
                                <Link
                                  to={`/goods-receipts?poId=${po.id}`}
                                  className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                                >
                                  Receive
                                </Link>
                              ) : null}
                              {canApprovePo && canCancelPurchaseOrder(po.status) ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                  onClick={() => {
                                    setCancelError(undefined);
                                    setCancellingPo(po);
                                  }}
                                >
                                  Cancel
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <PaginationBar
                page={poQuery.data.meta.page}
                totalPages={poQuery.data.meta.totalPages}
                total={poQuery.data.meta.total}
                itemLabel="purchase orders"
                onPageChange={setPage}
              />
            </Card>
          )}
        </section>
      )}

      <PurchaseOrderFormModal
        open={formOpen}
        purchaseOrder={editingPo}
        onClose={() => setFormOpen(false)}
        onSuccess={(message, savedPo) => {
          setFeedback({ tone: 'success', message });
          if (!editingPo) {
            void navigate(`/purchases/${savedPo.id}`);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(cancellingPo)}
        title="Cancel Purchase Order"
        message={
          cancellingPo
            ? `Are you sure you want to cancel ${cancellingPo.poNumber}? Purchase orders with recorded goods receipts cannot be cancelled.`
            : ''
        }
        confirmLabel="Cancel Order"
        isPending={cancelMutation.isPending}
        errorMessage={cancelError}
        onCancel={() => {
          setCancellingPo(undefined);
          setCancelError(undefined);
        }}
        onConfirm={() => void handleConfirmCancel()}
      />
    </div>
  );
}
