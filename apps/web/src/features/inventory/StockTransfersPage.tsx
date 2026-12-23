import { useMemo, useState } from 'react';
import { PERMISSIONS, type LocationType } from '@inventory/shared';
import { useAuth } from '../auth/AuthProvider.js';
import { ArrowRightIcon, PlusIcon } from '../../components/Icons.js';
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
  formatDateTime,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../lib/format.js';
import { useAllMaterials } from '../materials/api.js';
import { useAllSites } from '../sites/api.js';
import {
  AssignedSitesStrip,
  NoAssignedSitesState,
  formatSiteScopeError,
  useSiteAccessScope,
} from '../sites/assigned-site.js';
import { useAllWarehouses } from '../warehouses/api.js';
import { useStockTransfers, type SortOrder, type StockTransferSortField } from './api.js';
import { StockTransferFormModal } from './StockTransferFormModal.js';

export function StockTransfersPage() {
  const { hasPermission } = useAuth();
  const scope = useSiteAccessScope();
  const canTransfer = hasPermission(PERMISSIONS.STOCK_TRANSFER);
  const canAccessSites = scope.hasAllSitesScope || scope.isSiteSupervisor;
  const [materialFilter, setMaterialFilter] = useState('');
  const [sourceTypeFilter, setSourceTypeFilter] = useState<LocationType | ''>(
    scope.isSiteSupervisor ? 'SITE' : '',
  );
  const [destTypeFilter, setDestTypeFilter] = useState<LocationType | ''>(
    scope.isSiteSupervisor ? 'SITE' : '',
  );
  const [sourceSiteFilter, setSourceSiteFilter] = useState('');
  const [destSiteFilter, setDestSiteFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sort, setSort] = useState<StockTransferSortField>('createdAt');
  const [order, setOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [modalOpen, setModalOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | undefined>(undefined);

  const materialsQuery = useAllMaterials();
  const warehousesQuery = useAllWarehouses(scope.canReadWarehouses);
  const sitesQuery = useAllSites(!scope.hasNoAssignedSites);
  const transfersQuery = useStockTransfers(
    {
      page,
      limit,
      sort,
      order,
      materialId: materialFilter || undefined,
      sourceLocationType: scope.isSiteSupervisor ? 'SITE' : sourceTypeFilter || undefined,
      sourceSiteId: scope.isSiteSupervisor ? sourceSiteFilter || undefined : undefined,
      destinationLocationType: scope.isSiteSupervisor ? 'SITE' : destTypeFilter || undefined,
      destinationSiteId: scope.isSiteSupervisor ? destSiteFilter || undefined : undefined,
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
    },
    !scope.hasNoAssignedSites,
  );

  const materialById = useMemo(
    () => new Map((materialsQuery.data ?? []).map((m) => [m.id, m])),
    [materialsQuery.data],
  );
  const warehouseById = useMemo(
    () => new Map((warehousesQuery.data ?? []).map((w) => [w.id, w])),
    [warehousesQuery.data],
  );
  const siteById = useMemo(
    () => new Map((sitesQuery.data ?? []).map((s) => [s.id, s])),
    [sitesQuery.data],
  );

  function resolveLocation(locationType: LocationType, locationId: string): string {
    if (locationType === 'WAREHOUSE') {
      const wh = warehouseById.get(locationId);
      return wh ? `${wh.name} (${wh.warehouseCode})` : 'Warehouse';
    }
    const site = siteById.get(locationId);
    return site ? `${site.name} (${site.siteCode})` : 'Construction Site';
  }

  const activeAssignedSiteCount = useMemo(
    () => (sitesQuery.data ?? []).filter((s) => s.status === 'ACTIVE').length,
    [sitesQuery.data],
  );

  const hasFilters =
    Boolean(materialFilter) ||
    (!scope.isSiteSupervisor && Boolean(sourceTypeFilter)) ||
    (!scope.isSiteSupervisor && Boolean(destTypeFilter)) ||
    Boolean(sourceSiteFilter) ||
    Boolean(destSiteFilter) ||
    Boolean(fromDate) ||
    Boolean(toDate);

  return (
    <section aria-labelledby="transfers-heading" className="space-y-4">
      <SectionHeader
        title="Stock Transfers"
        subtitle={
          scope.isSiteSupervisor
            ? 'Atomic site-to-site transfers between your assigned ACTIVE construction sites.'
            : 'Immediate atomic transfers across Warehouse↔Warehouse, Warehouse↔Site, and Site↔Site.'
        }
        action={
          canTransfer && !scope.hasNoAssignedSites ? (
            <Button variant="primary" onClick={() => setModalOpen(true)}>
              <PlusIcon className="h-4 w-4" />
              New Transfer
            </Button>
          ) : undefined
        }
      />

      {scope.isSiteSupervisor && !scope.hasNoAssignedSites ? (
        <AssignedSitesStrip
          sites={sitesQuery.data ?? []}
          isLoading={sitesQuery.isPending}
          hint={
            !sitesQuery.isPending && activeAssignedSiteCount < 2
              ? 'At least 2 ACTIVE assigned sites required for transfers'
              : 'Site-to-site transfers only'
          }
        />
      ) : null}

      {scope.hasNoAssignedSites ? (
        <NoAssignedSitesState description="Your Site Supervisor account has no assigned construction sites. Ask an administrator to assign at least two ACTIVE sites to perform site-to-site transfers." />
      ) : (
        <>
          {feedback ? (
            <FeedbackBanner
              tone="success"
              message={feedback}
              onDismiss={() => setFeedback(undefined)}
            />
          ) : null}

          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="md:col-span-3">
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
              <div className="md:col-span-2">
                {scope.isSiteSupervisor ? (
                  <select
                    aria-label="Filter by source site"
                    value={sourceSiteFilter}
                    onChange={(e) => {
                      setSourceSiteFilter(e.target.value);
                      setPage(1);
                    }}
                    className={INPUT_CLASS}
                  >
                    <option value="">Any source site</option>
                    {(sitesQuery.data ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.siteCode} — {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    aria-label="Filter by source type"
                    value={sourceTypeFilter}
                    onChange={(e) => {
                      setSourceTypeFilter(e.target.value as LocationType | '');
                      setPage(1);
                    }}
                    className={INPUT_CLASS}
                  >
                    <option value="">Any source</option>
                    {scope.canReadWarehouses ? <option value="WAREHOUSE">Warehouse</option> : null}
                    {canAccessSites ? <option value="SITE">Site</option> : null}
                  </select>
                )}
              </div>
              <div className="md:col-span-2">
                {scope.isSiteSupervisor ? (
                  <select
                    aria-label="Filter by destination site"
                    value={destSiteFilter}
                    onChange={(e) => {
                      setDestSiteFilter(e.target.value);
                      setPage(1);
                    }}
                    className={INPUT_CLASS}
                  >
                    <option value="">Any destination site</option>
                    {(sitesQuery.data ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.siteCode} — {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    aria-label="Filter by destination type"
                    value={destTypeFilter}
                    onChange={(e) => {
                      setDestTypeFilter(e.target.value as LocationType | '');
                      setPage(1);
                    }}
                    className={INPUT_CLASS}
                  >
                    <option value="">Any destination</option>
                    {scope.canReadWarehouses ? <option value="WAREHOUSE">Warehouse</option> : null}
                    {canAccessSites ? <option value="SITE">Site</option> : null}
                  </select>
                )}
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
              <div className="flex gap-1 md:col-span-1">
                <button
                  type="button"
                  onClick={() => {
                    setOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
                    setPage(1);
                  }}
                  title="Toggle sort direction"
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {order === 'asc' ? 'Asc' : 'Desc'}
                </button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <label htmlFor="trf-sort">Sort:</label>
                <select
                  id="trf-sort"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as StockTransferSortField);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                >
                  <option value="createdAt">Date</option>
                  <option value="transferNumber">Transfer #</option>
                  <option value="quantity">Quantity</option>
                </select>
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
                    setMaterialFilter('');
                    setSourceTypeFilter(scope.isSiteSupervisor ? 'SITE' : '');
                    setDestTypeFilter(scope.isSiteSupervisor ? 'SITE' : '');
                    setSourceSiteFilter('');
                    setDestSiteFilter('');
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

          {transfersQuery.isPending ? (
            <LoadingBlock label="Loading stock transfers…" />
          ) : transfersQuery.isError ? (
            <ErrorBanner
              title="Unable to load stock transfers"
              message={formatSiteScopeError(
                transfersQuery.error,
                'Unable to load stock transfers.',
              )}
              onRetry={() => void transfersQuery.refetch()}
            />
          ) : transfersQuery.data.data.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                title={
                  hasFilters ? 'No transfers match your filters' : 'No stock transfers recorded yet'
                }
                description="Create a transfer to move materials atomically between warehouses and construction sites."
              />
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-medium tracking-wide text-slate-500 uppercase">
                    <tr>
                      <th className="px-5 py-3">Transfer #</th>
                      <th className="px-5 py-3">Material</th>
                      <th className="px-5 py-3">Route</th>
                      <th className="px-5 py-3 text-right">Quantity</th>
                      <th className="px-5 py-3">Reason</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {transfersQuery.data.data.map((trf) => {
                      const material = materialById.get(trf.materialId);
                      return (
                        <tr key={trf.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 whitespace-nowrap">
                            <p className="font-mono text-xs font-semibold text-slate-900">
                              {trf.transferNumber}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {formatDateTime(trf.createdAt)}
                            </p>
                          </td>
                          <td className="px-5 py-3">
                            <p className="font-medium text-slate-900">
                              {material?.name ?? 'Material'}
                            </p>
                            <p className="font-mono text-xs text-slate-500">
                              {material?.materialCode ?? trf.materialId}
                            </p>
                          </td>
                          <td className="px-5 py-3 text-xs text-slate-700">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span>
                                {resolveLocation(trf.sourceLocationType, trf.sourceLocationId)}
                              </span>
                              <ArrowRightIcon className="h-3 w-3 shrink-0 text-slate-400" />
                              <span>
                                {resolveLocation(
                                  trf.destinationLocationType,
                                  trf.destinationLocationId,
                                )}
                              </span>
                            </div>
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap text-right font-mono text-xs font-semibold text-slate-900">
                            {formatQuantity(trf.quantity)} {formatUnitSymbol(trf.unit)}
                          </td>
                          <td className="max-w-xs px-5 py-3 text-xs text-slate-600">
                            <p>{trf.reason}</p>
                            {trf.notes ? (
                              <p className="mt-0.5 text-slate-400">{trf.notes}</p>
                            ) : null}
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap">
                            <Badge tone="emerald">{formatEnumLabel(trf.status)}</Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={transfersQuery.data.meta.page}
                totalPages={transfersQuery.data.meta.totalPages}
                total={transfersQuery.data.meta.total}
                itemLabel="transfers"
                onPageChange={setPage}
              />
            </Card>
          )}
        </>
      )}

      <StockTransferFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={(msg) => setFeedback(msg)}
      />
    </section>
  );
}
