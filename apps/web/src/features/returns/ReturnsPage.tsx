import { useEffect, useMemo, useState } from 'react';
import { PERMISSIONS, RETURN_REASONS, type ReturnReason } from '@inventory/shared';
import { useAuth } from '../auth/AuthProvider.js';
import { ArrowRightIcon, PlusIcon, SearchIcon } from '../../components/Icons.js';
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
import {
  formatDate,
  formatDateTime,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../lib/format.js';
import { useDebouncedValue } from '../../lib/use-debounced-value.js';
import { useAllMaterials } from '../materials/api.js';
import { useAllSites } from '../sites/api.js';
import {
  AssignedSitesStrip,
  NoAssignedSitesState,
  formatSiteScopeError,
  resolvePreselectedSiteId,
  useSiteAccessScope,
} from '../sites/assigned-site.js';
import { useAllWarehouses } from '../warehouses/api.js';
import { useReturns, type ReturnSortField, type SortOrder } from './api.js';
import { RecordReturnModal } from './RecordReturnModal.js';
import { ReturnDetailModal } from './ReturnDetailModal.js';

export function ReturnsPage() {
  const { hasPermission } = useAuth();
  const scope = useSiteAccessScope();
  const canTransfer = hasPermission(PERMISSIONS.STOCK_TRANSFER);
  const canRecordWarehouseReturn = canTransfer && scope.canReadWarehouses;
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [siteFilter, setSiteFilter] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('');
  const [materialFilter, setMaterialFilter] = useState('');
  const [reasonFilter, setReasonFilter] = useState<ReturnReason | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sort, setSort] = useState<ReturnSortField>('createdAt');
  const [order, setOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [recordOpen, setRecordOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<
    { id: string; siteLabel: string; warehouseLabel: string } | undefined
  >(undefined);
  const [feedback, setFeedback] = useState<string | undefined>(undefined);

  const sitesQuery = useAllSites(!scope.hasNoAssignedSites);
  const warehousesQuery = useAllWarehouses(scope.canReadWarehouses);
  const materialsQuery = useAllMaterials();

  const preselectedSiteId = useMemo(
    () => resolvePreselectedSiteId(scope, sitesQuery.data ?? []),
    [scope, sitesQuery.data],
  );
  useEffect(() => {
    if (preselectedSiteId && !siteFilter) {
      setSiteFilter(preselectedSiteId);
    }
  }, [preselectedSiteId, siteFilter]);

  const effectiveSiteFilter = siteFilter || preselectedSiteId || undefined;
  const listQuery = useReturns(
    {
      page,
      limit,
      sort,
      order,
      q: debouncedSearch,
      siteId: effectiveSiteFilter,
      warehouseId: scope.canReadWarehouses ? warehouseFilter || undefined : undefined,
      materialId: materialFilter || undefined,
      reason: reasonFilter || undefined,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
    },
    !scope.hasNoAssignedSites,
  );

  const siteById = useMemo(
    () => new Map((sitesQuery.data ?? []).map((s) => [s.id, s])),
    [sitesQuery.data],
  );
  const warehouseById = useMemo(
    () => new Map((warehousesQuery.data ?? []).map((w) => [w.id, w])),
    [warehousesQuery.data],
  );

  function resolveSite(id: string): string {
    const s = siteById.get(id);
    return s ? `${s.name} (${s.siteCode})` : 'Site';
  }
  function resolveWarehouse(id: string): string {
    const w = warehouseById.get(id);
    return w ? `${w.name} (${w.warehouseCode})` : 'Warehouse';
  }

  const hasFilters =
    Boolean(debouncedSearch.trim()) ||
    Boolean(siteFilter) ||
    Boolean(warehouseFilter) ||
    Boolean(materialFilter) ||
    Boolean(reasonFilter) ||
    Boolean(fromDate) ||
    Boolean(toDate);

  return (
    <section aria-labelledby="returns-heading" className="space-y-4">
      <SectionHeader
        title="Material Returns"
        subtitle="Return unused materials from active construction sites back to warehouses (total tracked stock stays unchanged)."
        action={
          canRecordWarehouseReturn && !scope.hasNoAssignedSites ? (
            <Button variant="primary" onClick={() => setRecordOpen(true)}>
              <PlusIcon className="h-4 w-4" />
              Record Return
            </Button>
          ) : undefined
        }
      />

      {scope.isSiteSupervisor && !scope.hasNoAssignedSites ? (
        <AssignedSitesStrip
          sites={sitesQuery.data ?? []}
          selectedSiteId={effectiveSiteFilter}
          isLoading={sitesQuery.isPending}
        />
      ) : null}

      {scope.hasNoAssignedSites ? (
        <NoAssignedSitesState description="Your Site Supervisor account has no assigned construction sites. Ask an administrator to assign a site before viewing material return history." />
      ) : (
        <>
          {canTransfer && !scope.canReadWarehouses ? (
            <FeedbackBanner
              tone="info"
              message="Showing return history for your assigned sites only. Recording a new return to a warehouse requires warehouse access—coordinate with a Warehouse Manager or Inventory Manager to initiate a warehouse return."
            />
          ) : null}

          {feedback ? (
            <FeedbackBanner
              tone="success"
              message={feedback}
              onDismiss={() => setFeedback(undefined)}
            />
          ) : null}

          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="relative md:col-span-3">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  aria-label="Search return records"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search RET #…"
                  className={`${INPUT_CLASS} pl-9`}
                />
              </div>
              <div className="md:col-span-2">
                <select
                  aria-label="Filter by site"
                  value={siteFilter}
                  disabled={scope.hasSingleAssignedSite}
                  onChange={(e) => {
                    setSiteFilter(e.target.value);
                    setPage(1);
                  }}
                  className={INPUT_CLASS}
                >
                  {!scope.hasSingleAssignedSite ? (
                    <option value="">
                      {scope.isSiteSupervisor ? 'All assigned sites' : 'All sites'}
                    </option>
                  ) : null}
                  {(sitesQuery.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.siteCode} — {s.name}
                    </option>
                  ))}
                </select>
              </div>
              {scope.canReadWarehouses ? (
                <div className="md:col-span-2">
                  <select
                    aria-label="Filter by warehouse"
                    value={warehouseFilter}
                    onChange={(e) => {
                      setWarehouseFilter(e.target.value);
                      setPage(1);
                    }}
                    className={INPUT_CLASS}
                  >
                    <option value="">All warehouses</option>
                    {(warehousesQuery.data ?? []).map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.warehouseCode} — {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div className="md:col-span-2">
                <select
                  aria-label="Filter by material"
                  value={materialFilter}
                  onChange={(e) => {
                    setMaterialFilter(e.target.value);
                    setPage(1);
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="">All materials</option>
                  {(materialsQuery.data ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.materialCode} — {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <select
                  aria-label="Filter by reason"
                  value={reasonFilter}
                  onChange={(e) => {
                    setReasonFilter(e.target.value as ReturnReason | '');
                    setPage(1);
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="">All reasons</option>
                  {RETURN_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {formatEnumLabel(r)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  aria-label="From date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                />
                <input
                  type="date"
                  aria-label="To date"
                  value={toDate}
                  onChange={(e) => {
                    setToDate(e.target.value);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                />
                <select
                  aria-label="Sort returns"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as ReturnSortField);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                >
                  <option value="createdAt">Created</option>
                  <option value="returnDate">Return Date</option>
                  <option value="returnNumber">RET #</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setOrder((p) => (p === 'asc' ? 'desc' : 'asc'));
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700"
                >
                  {order === 'asc' ? 'Asc' : 'Desc'}
                </button>
                <select
                  aria-label="Rows per page"
                  value={limit}
                  onChange={(e) => {
                    setLimit(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                >
                  <option value={10}>10 / page</option>
                  <option value={20}>20 / page</option>
                  <option value={50}>50 / page</option>
                </select>
              </div>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSiteFilter('');
                    setWarehouseFilter('');
                    setMaterialFilter('');
                    setReasonFilter('');
                    setFromDate('');
                    setToDate('');
                    setPage(1);
                  }}
                  className="font-medium text-amber-700 hover:underline"
                >
                  Clear filters
                </button>
              ) : null}
            </div>
          </Card>

          {listQuery.isPending ? (
            <LoadingBlock label="Loading material returns…" />
          ) : listQuery.isError ? (
            <ErrorBanner
              title="Unable to load return records"
              message={formatSiteScopeError(listQuery.error, 'Unable to load return records.')}
              onRetry={() => void listQuery.refetch()}
            />
          ) : listQuery.data.data.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                title={
                  hasFilters ? 'No returns match your filters' : 'No material returns recorded yet'
                }
                description="Record unused materials returned from construction sites back to warehouses."
              />
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-medium tracking-wide text-slate-500 uppercase">
                    <tr>
                      <th className="px-5 py-3">Reference</th>
                      <th className="px-5 py-3">Route</th>
                      <th className="px-5 py-3">Materials Returned</th>
                      <th className="px-5 py-3">Reason</th>
                      <th className="px-5 py-3">Date</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {listQuery.data.data.map((record) => {
                      const siteLabel = resolveSite(record.sourceSiteId);
                      const warehouseLabel = resolveWarehouse(record.destinationWarehouseId);
                      return (
                        <tr key={record.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-slate-900">
                              {record.returnNumber}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {formatDateTime(record.createdAt)}
                            </p>
                          </td>
                          <td className="px-5 py-3 text-xs text-slate-700">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>{siteLabel}</span>
                              <ArrowRightIcon className="h-3 w-3 shrink-0 text-slate-400" />
                              <span>{warehouseLabel}</span>
                            </div>
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex flex-wrap gap-1">
                              {record.items.map((item) => (
                                <Badge key={item.id} tone="slate">
                                  {item.materialCodeSnapshot}:{' '}
                                  {formatQuantity(item.returnedQuantity)}{' '}
                                  {formatUnitSymbol(item.unit)}
                                </Badge>
                              ))}
                            </div>
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap">
                            <Badge tone="blue">{formatEnumLabel(record.reason)}</Badge>
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-600">
                            {formatDate(record.returnDate)}
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap text-right">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setDetailTarget({ id: record.id, siteLabel, warehouseLabel })
                              }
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
                page={listQuery.data.meta.page}
                totalPages={listQuery.data.meta.totalPages}
                total={listQuery.data.meta.total}
                itemLabel="returns"
                onPageChange={setPage}
              />
            </Card>
          )}
        </>
      )}

      <RecordReturnModal
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        onSuccess={(msg) => setFeedback(msg)}
      />

      <ReturnDetailModal
        returnId={detailTarget?.id}
        siteLabel={detailTarget?.siteLabel}
        warehouseLabel={detailTarget?.warehouseLabel}
        onClose={() => setDetailTarget(undefined)}
      />
    </section>
  );
}
