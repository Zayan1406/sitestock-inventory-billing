import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PERMISSIONS, type GoodsReceiptDto } from '@inventory/shared';
import { useAuth } from '../auth/AuthProvider.js';
import { PlusIcon, SearchIcon } from '../../components/Icons.js';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FeedbackBanner,
  INPUT_CLASS,
  LoadingBlock,
  PaginationBar,
  SectionHeader,
} from '../../components/ui.js';
import { formatDate, formatEnumLabel, formatQuantity, formatUnitSymbol } from '../../lib/format.js';
import { useDebouncedValue } from '../../lib/use-debounced-value.js';
import { usePurchaseOrders } from '../purchase-orders/api.js';
import { useAllSites } from '../sites/api.js';
import { useAllSuppliers } from '../suppliers/api.js';
import { useAllWarehouses } from '../warehouses/api.js';
import { useGoodsReceipts, type GoodsReceiptSortField, type SortOrder } from './api.js';
import { GoodsReceiptDetailModal } from './GoodsReceiptDetailModal.js';
import { RecordGoodsReceiptModal } from './RecordGoodsReceiptModal.js';

export function GoodsReceiptsPage() {
  const { hasPermission } = useAuth();
  const canPostGrn = hasPermission(PERMISSIONS.GRN_POST);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPoId = searchParams.get('poId') ?? undefined;

  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [poFilter, setPoFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sort, setSort] = useState<GoodsReceiptSortField>('createdAt');
  const [order, setOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [recordOpen, setRecordOpen] = useState(Boolean(initialPoId));
  const [recordPoId, setRecordPoId] = useState<string | undefined>(initialPoId);
  const [selectedReceipt, setSelectedReceipt] = useState<GoodsReceiptDto | undefined>(undefined);
  const [feedback, setFeedback] = useState<
    { tone: 'success' | 'error'; message: string } | undefined
  >(undefined);

  useEffect(() => {
    if (initialPoId) {
      setRecordPoId(initialPoId);
      setRecordOpen(true);
    }
  }, [initialPoId]);

  const grnQuery = useGoodsReceipts({
    page,
    limit,
    sort,
    order,
    q: debouncedSearch,
    purchaseOrderId: poFilter || undefined,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
  });

  const posQuery = usePurchaseOrders({
    page: 1,
    limit: 100,
    sort: 'createdAt',
    order: 'desc',
  });
  const suppliersQuery = useAllSuppliers();
  const warehousesQuery = useAllWarehouses();
  const sitesQuery = useAllSites();

  const poById = useMemo(
    () => new Map((posQuery.data?.data ?? []).map((p) => [p.id, p])),
    [posQuery.data?.data],
  );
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

  function resolveDestinationLabel(grn: GoodsReceiptDto): string {
    if (grn.destinationLocationType === 'WAREHOUSE') {
      const wh = warehouseById.get(grn.destinationLocationId);
      return wh ? `${wh.name} (${wh.warehouseCode})` : 'Warehouse';
    }
    const site = siteById.get(grn.destinationLocationId);
    return site ? `${site.name} (${site.siteCode})` : 'Construction Site';
  }

  const hasActiveFilters =
    Boolean(debouncedSearch.trim()) || Boolean(poFilter) || Boolean(fromDate) || Boolean(toDate);

  function clearFilters() {
    setSearchInput('');
    setPoFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  function closeRecordModal() {
    setRecordOpen(false);
    setRecordPoId(undefined);
    if (initialPoId) {
      const next = new URLSearchParams(searchParams);
      next.delete('poId');
      setSearchParams(next, { replace: true });
    }
  }

  return (
    <section aria-labelledby="grn-heading" className="space-y-4">
      <SectionHeader
        title="Goods Receiving (GRN)"
        subtitle="Record physical deliveries against ordered purchase orders. Stock increases atomically in the ledger."
        action={
          canPostGrn ? (
            <Button
              variant="primary"
              onClick={() => {
                setRecordPoId(undefined);
                setRecordOpen(true);
              }}
            >
              <PlusIcon className="h-4 w-4" />
              Record Goods Receipt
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
          <div className="relative md:col-span-3">
            <label htmlFor="grn-search" className="sr-only">
              Search goods receipts
            </label>
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="grn-search"
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="GRN # or delivery note…"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="grn-po-filter" className="sr-only">
              Filter by purchase order
            </label>
            <select
              id="grn-po-filter"
              value={poFilter}
              onChange={(e) => {
                setPoFilter(e.target.value);
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="">All POs</option>
              {(posQuery.data?.data ?? []).map((po) => (
                <option key={po.id} value={po.id}>
                  {po.poNumber}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <input
              type="date"
              aria-label="From date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className={INPUT_CLASS}
            />
          </div>

          <div className="md:col-span-2">
            <input
              type="date"
              aria-label="To date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className={INPUT_CLASS}
            />
          </div>

          <div className="flex gap-2 md:col-span-2">
            <select
              aria-label="Sort goods receipts"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as GoodsReceiptSortField);
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="createdAt">Created</option>
              <option value="receivedDate">Received</option>
              <option value="grnNumber">GRN #</option>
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

          <div className="md:col-span-1">
            <select
              aria-label="Rows per page"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </div>
        </div>
      </Card>

      {grnQuery.isPending ? (
        <LoadingBlock label="Loading goods receipts…" />
      ) : grnQuery.isError ? (
        <ErrorBanner
          title="Unable to load goods receipts"
          message={grnQuery.error.message}
          onRetry={() => void grnQuery.refetch()}
        />
      ) : grnQuery.data.data.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title={
              hasActiveFilters
                ? 'No goods receipts match your filters'
                : 'No goods receipts recorded yet'
            }
            description={
              hasActiveFilters
                ? 'Try clearing your search or date range filters.'
                : 'Record a receipt against an ORDERED or PARTIALLY_RECEIVED purchase order.'
            }
          />
          <div className="mt-4 flex justify-center">
            {hasActiveFilters ? (
              <Button variant="secondary" onClick={clearFilters}>
                Clear Filters
              </Button>
            ) : canPostGrn ? (
              <Button
                variant="primary"
                onClick={() => {
                  setRecordPoId(undefined);
                  setRecordOpen(true);
                }}
              >
                <PlusIcon className="h-4 w-4" />
                Record Goods Receipt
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
                  <th className="px-5 py-3">GRN #</th>
                  <th className="px-5 py-3">Purchase Order</th>
                  <th className="px-5 py-3">Destination</th>
                  <th className="px-5 py-3">Received Date</th>
                  <th className="px-5 py-3">Items</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {grnQuery.data.data.map((grn) => {
                  const po = poById.get(grn.purchaseOrderId);
                  return (
                    <tr key={grn.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 whitespace-nowrap">
                        <p className="font-mono text-xs font-semibold text-slate-900">
                          {grn.grnNumber}
                        </p>
                        {grn.deliveryNoteNumber ? (
                          <p className="text-[11px] text-slate-500">
                            DN: <span className="font-mono">{grn.deliveryNoteNumber}</span>
                          </p>
                        ) : null}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap text-xs">
                        <Link
                          to={`/purchases/${grn.purchaseOrderId}`}
                          className="font-mono font-semibold text-amber-700 hover:underline"
                        >
                          {po?.poNumber ?? 'View PO'}
                        </Link>
                      </td>
                      <td className="px-5 py-3 text-xs">
                        <p className="text-slate-800">{resolveDestinationLabel(grn)}</p>
                        <p className="text-[11px] text-slate-400">
                          {formatEnumLabel(grn.destinationLocationType)}
                        </p>
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-700">
                        {formatDate(grn.receivedDate)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap gap-1">
                          {grn.items.map((item) => (
                            <Badge key={item.id} tone="slate">
                              {item.materialCodeSnapshot}: {formatQuantity(item.receivedQuantity)}{' '}
                              {formatUnitSymbol(item.unit)}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <Badge tone="emerald">{formatEnumLabel(grn.status)}</Badge>
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setSelectedReceipt(grn)}
                        >
                          Details
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <PaginationBar
            page={grnQuery.data.meta.page}
            totalPages={grnQuery.data.meta.totalPages}
            total={grnQuery.data.meta.total}
            itemLabel="goods receipts"
            onPageChange={setPage}
          />
        </Card>
      )}

      <RecordGoodsReceiptModal
        open={recordOpen}
        initialPurchaseOrderId={recordPoId}
        onClose={closeRecordModal}
        onSuccess={(message) => setFeedback({ tone: 'success', message })}
      />

      <GoodsReceiptDetailModal
        open={Boolean(selectedReceipt)}
        receipt={selectedReceipt}
        poNumber={
          selectedReceipt ? poById.get(selectedReceipt.purchaseOrderId)?.poNumber : undefined
        }
        supplierName={
          selectedReceipt ? supplierById.get(selectedReceipt.supplierId)?.name : undefined
        }
        destinationLabel={selectedReceipt ? resolveDestinationLabel(selectedReceipt) : undefined}
        onClose={() => setSelectedReceipt(undefined)}
      />
    </section>
  );
}
