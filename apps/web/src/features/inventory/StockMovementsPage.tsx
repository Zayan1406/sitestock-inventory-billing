import { useEffect, useMemo, useState } from 'react';
import {
  PERMISSIONS,
  STOCK_MOVEMENT_TYPES,
  type LocationType,
  type StockMovementType,
} from '@inventory/shared';
import { useAuth } from '../auth/AuthProvider.js';
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  INPUT_CLASS,
  LoadingBlock,
  PaginationBar,
  SectionHeader,
  type BadgeTone,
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
  resolvePreselectedSiteId,
  useSiteAccessScope,
} from '../sites/assigned-site.js';
import { useAllWarehouses } from '../warehouses/api.js';
import { useStockMovements, type SortOrder, type StockMovementSortField } from './api.js';

function movementTone(type: StockMovementType): BadgeTone {
  switch (type) {
    case 'OPENING':
    case 'STOCK_IN':
    case 'GRN_IN':
    case 'TRANSFER_IN':
    case 'RETURN_IN':
    case 'ADJUSTMENT_IN':
      return 'emerald';
    case 'STOCK_OUT':
    case 'ISSUE_OUT':
    case 'TRANSFER_OUT':
    case 'RETURN_OUT':
    case 'ADJUSTMENT_OUT':
      return 'rose';
    default:
      return 'slate';
  }
}

export function StockMovementsPage() {
  const { hasPermission } = useAuth();
  const scope = useSiteAccessScope();
  const hasAllSitesScope = hasPermission(PERMISSIONS.SCOPE_ALL_SITES);
  const [materialFilter, setMaterialFilter] = useState('');
  const [locationTypeFilter, setLocationTypeFilter] = useState<LocationType | ''>(
    scope.isSiteSupervisor ? 'SITE' : '',
  );
  const [siteFilter, setSiteFilter] = useState('');
  const [movementTypeFilter, setMovementTypeFilter] = useState<StockMovementType | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sort, setSort] = useState<StockMovementSortField>('createdAt');
  const [order, setOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const materialsQuery = useAllMaterials();
  const warehousesQuery = useAllWarehouses(scope.canReadWarehouses);
  const sitesQuery = useAllSites(!scope.hasNoAssignedSites);

  const preselectedSiteId = useMemo(
    () => resolvePreselectedSiteId(scope, sitesQuery.data ?? []),
    [scope, sitesQuery.data],
  );
  useEffect(() => {
    if (preselectedSiteId && !siteFilter) {
      setSiteFilter(preselectedSiteId);
    }
  }, [preselectedSiteId, siteFilter]);

  const effectiveSiteFilter = scope.isSiteSupervisor
    ? siteFilter || preselectedSiteId || undefined
    : undefined;

  const movementsQuery = useStockMovements(
    {
      page,
      limit,
      sort,
      order,
      materialId: materialFilter || undefined,
      locationType: scope.isSiteSupervisor ? 'SITE' : locationTypeFilter || undefined,
      siteId: effectiveSiteFilter,
      movementType: movementTypeFilter || undefined,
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

  const hasFilters =
    Boolean(materialFilter) ||
    (!scope.isSiteSupervisor && Boolean(locationTypeFilter)) ||
    Boolean(siteFilter) ||
    Boolean(movementTypeFilter) ||
    Boolean(fromDate) ||
    Boolean(toDate);

  return (
    <section aria-labelledby="movements-heading" className="space-y-4">
      <SectionHeader
        title="Stock Movement Ledger"
        subtitle={
          scope.isSiteSupervisor
            ? 'Immutable stock movement history scoped strictly to your assigned construction sites.'
            : 'Immutable, append-only history of every stock change. Movements cannot be edited or deleted.'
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
        <NoAssignedSitesState description="Your Site Supervisor account has no assigned construction sites. Ask an administrator to assign a site before viewing stock movement history." />
      ) : (
        <>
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
                      <option value="">All assigned sites</option>
                    ) : null}
                    {(sitesQuery.data ?? []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.siteCode} — {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    aria-label="Filter by location type"
                    value={locationTypeFilter}
                    onChange={(e) => {
                      setLocationTypeFilter(e.target.value as LocationType | '');
                      setPage(1);
                    }}
                    className={INPUT_CLASS}
                  >
                    <option value="">All locations</option>
                    {scope.canReadWarehouses ? <option value="WAREHOUSE">Warehouses</option> : null}
                    {hasAllSitesScope ? <option value="SITE">Construction Sites</option> : null}
                  </select>
                )}
              </div>
              <div className="md:col-span-2">
                <select
                  aria-label="Filter by movement type"
                  value={movementTypeFilter}
                  onChange={(e) => {
                    setMovementTypeFilter(e.target.value as StockMovementType | '');
                    setPage(1);
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="">All movement types</option>
                  {STOCK_MOVEMENT_TYPES.map((mt) => (
                    <option key={mt} value={mt}>
                      {formatEnumLabel(mt)}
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
              <div className="md:col-span-1">
                <button
                  type="button"
                  onClick={() => {
                    setOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
                    setPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {order === 'asc' ? 'Asc' : 'Desc'}
                </button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <label htmlFor="mov-sort">Sort:</label>
                <select
                  id="mov-sort"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as StockMovementSortField);
                    setPage(1);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
                >
                  <option value="createdAt">Timestamp</option>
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
                    setLocationTypeFilter(scope.isSiteSupervisor ? 'SITE' : '');
                    setSiteFilter('');
                    setMovementTypeFilter('');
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

          {movementsQuery.isPending ? (
            <LoadingBlock label="Loading stock movements…" />
          ) : movementsQuery.isError ? (
            <ErrorBanner
              title="Unable to load stock movements"
              message={formatSiteScopeError(
                movementsQuery.error,
                'Unable to load stock movements.',
              )}
              onRetry={() => void movementsQuery.refetch()}
            />
          ) : movementsQuery.data.data.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                title={hasFilters ? 'No movements match your filters' : 'No stock movements yet'}
                description="Every stock-in, stock-out, adjustment, transfer, GRN, consumption, return, and wastage creates an immutable entry here."
              />
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-medium tracking-wide text-slate-500 uppercase">
                    <tr>
                      <th className="px-5 py-3">Date &amp; Time</th>
                      <th className="px-5 py-3">Type</th>
                      <th className="px-5 py-3">Material</th>
                      <th className="px-5 py-3">Location</th>
                      <th className="px-5 py-3 text-right">Qty Delta</th>
                      <th className="px-5 py-3">Reference &amp; Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {movementsQuery.data.data.map((mov) => {
                      const material = materialById.get(mov.materialId);
                      return (
                        <tr key={mov.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-600">
                            {formatDateTime(mov.createdAt)}
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap">
                            <Badge tone={movementTone(mov.movementType)}>
                              {formatEnumLabel(mov.movementType)}
                            </Badge>
                          </td>
                          <td className="px-5 py-3">
                            <p className="font-medium text-slate-900">
                              {material?.name ?? 'Material'}
                            </p>
                            <p className="font-mono text-xs text-slate-500">
                              {material?.materialCode ?? mov.materialId}
                            </p>
                          </td>
                          <td className="px-5 py-3 text-xs text-slate-700">
                            <p>{resolveLocation(mov.locationType, mov.locationId)}</p>
                            <p className="text-[11px] text-slate-400">
                              {formatEnumLabel(mov.locationType)}
                            </p>
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap text-right font-mono text-xs font-semibold">
                            <span
                              className={
                                mov.direction === 'IN' ? 'text-emerald-700' : 'text-rose-700'
                              }
                            >
                              {mov.direction === 'IN' ? '+' : ''}
                              {formatQuantity(mov.quantityDelta)} {formatUnitSymbol(mov.unit)}
                            </span>
                          </td>
                          <td className="max-w-xs px-5 py-3 text-xs text-slate-600">
                            <p className="font-mono font-medium text-slate-800">
                              {mov.referenceNumber ?? formatEnumLabel(mov.referenceType)}
                            </p>
                            <p className="mt-0.5 text-slate-500">{mov.reason}</p>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={movementsQuery.data.meta.page}
                totalPages={movementsQuery.data.meta.totalPages}
                total={movementsQuery.data.meta.total}
                itemLabel="movements"
                onPageChange={setPage}
              />
            </Card>
          )}
        </>
      )}
    </section>
  );
}
