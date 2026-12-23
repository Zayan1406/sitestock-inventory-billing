import { useState } from 'react';
import {
  PERMISSIONS,
  REPORT_MOVEMENT_ACTIVITY_TYPES,
  type ReportMovementActivityType,
} from '@inventory/shared';
import { useAuth } from '../../auth/AuthProvider.js';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  INPUT_CLASS,
  LABEL_CLASS,
  LoadingBlock,
  PaginationBar,
  StatCard,
} from '../../../components/ui.js';
import { ApiClientError } from '../../../lib/api-client.js';
import {
  formatDateTime,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../../lib/format.js';
import { useDebouncedValue } from '../../../lib/use-debounced-value.js';
import { useAllMaterials } from '../../materials/api.js';
import { useAllSites } from '../../sites/api.js';
import { useAllWarehouses } from '../../warehouses/api.js';
import { useStockMovementsReport, type ReportSortOrder } from '../api.js';
import { ReportExportActions } from './ReportExportActions.js';
import {
  ActivityTypeBadge,
  ReportDateRangeInputs,
  ReportFiltersBar,
  UnitTotalsInline,
} from './ReportShared.js';

const PAGE_SIZE = 20;

export function StockMovementsReportTab() {
  const { hasPermission } = useAuth();
  const hasAllSitesScope = hasPermission(PERMISSIONS.SCOPE_ALL_SITES);
  const availableActivityTypes = hasAllSitesScope
    ? REPORT_MOVEMENT_ACTIVITY_TYPES
    : REPORT_MOVEMENT_ACTIVITY_TYPES.filter((type) => type !== 'RETURN' && type !== 'WASTAGE');
  const [search, setSearch] = useState('');
  const [materialId, setMaterialId] = useState('');
  // Encoded as "" | "WAREHOUSE:<id>" | "SITE:<id>" so both warehouseId & siteId are never sent together.
  const [locationValue, setLocationValue] = useState('');
  const [activityType, setActivityType] = useState<ReportMovementActivityType | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [order, setOrder] = useState<ReportSortOrder>('desc');
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(search, 250);
  const materials = useAllMaterials();
  const warehouses = useAllWarehouses();
  const sites = useAllSites();

  const [locationKind, locationId] = locationValue ? locationValue.split(':') : ['', ''];
  const warehouseId = locationKind === 'WAREHOUSE' ? locationId : undefined;
  const siteId = locationKind === 'SITE' ? locationId : undefined;

  const query = useStockMovementsReport({
    page,
    limit: PAGE_SIZE,
    q: debouncedSearch,
    materialId: materialId || undefined,
    warehouseId,
    siteId,
    activityType: activityType || undefined,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    order,
  });

  function resetFilters() {
    setSearch('');
    setMaterialId('');
    setLocationValue('');
    setActivityType('');
    setFromDate('');
    setToDate('');
    setOrder('desc');
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <ReportFiltersBar>
        <div>
          <label htmlFor="sm-search" className={LABEL_CLASS}>
            Search
          </label>
          <input
            id="sm-search"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Material, ref #, or reason…"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="sm-material" className={LABEL_CLASS}>
            Material
          </label>
          <select
            id="sm-material"
            value={materialId}
            onChange={(e) => {
              setMaterialId(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">All materials</option>
            {(materials.data ?? []).map((mat) => (
              <option key={mat.id} value={mat.id}>
                {mat.name} ({mat.materialCode})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="sm-location" className={LABEL_CLASS}>
            Location
          </label>
          <select
            id="sm-location"
            value={locationValue}
            onChange={(e) => {
              setLocationValue(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">All locations</option>
            {(warehouses.data ?? []).length > 0 ? (
              <optgroup label="Warehouses">
                {(warehouses.data ?? []).map((wh) => (
                  <option key={wh.id} value={`WAREHOUSE:${wh.id}`}>
                    {wh.name} ({wh.warehouseCode})
                  </option>
                ))}
              </optgroup>
            ) : null}
            {(sites.data ?? []).length > 0 ? (
              <optgroup label="Construction Sites">
                {(sites.data ?? []).map((site) => (
                  <option key={site.id} value={`SITE:${site.id}`}>
                    {site.name} ({site.siteCode})
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
        </div>
        <div>
          <label htmlFor="sm-activity" className={LABEL_CLASS}>
            Movement Type
          </label>
          <select
            id="sm-activity"
            value={activityType}
            onChange={(e) => {
              setActivityType(e.target.value as ReportMovementActivityType | '');
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">All types</option>
            {availableActivityTypes.map((type) => (
              <option key={type} value={type}>
                {formatEnumLabel(type)}
              </option>
            ))}
          </select>
        </div>
        <ReportDateRangeInputs
          idPrefix="sm"
          fromDate={fromDate}
          toDate={toDate}
          onFromDateChange={(v) => {
            setFromDate(v);
            setPage(1);
          }}
          onToDateChange={(v) => {
            setToDate(v);
            setPage(1);
          }}
        />
        <div>
          <label htmlFor="sm-order" className={LABEL_CLASS}>
            Sort Order
          </label>
          <select
            id="sm-order"
            value={order}
            onChange={(e) => {
              setOrder(e.target.value as ReportSortOrder);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="desc">Newest first</option>
            <option value="asc">Oldest first</option>
          </select>
        </div>
        <div className="flex items-end justify-end">
          <Button size="sm" variant="ghost" onClick={resetFilters}>
            Reset Filters
          </Button>
        </div>
      </ReportFiltersBar>

      <ReportExportActions
        slug="stock-movements"
        filters={{
          q: debouncedSearch.trim() || undefined,
          materialId: materialId || undefined,
          warehouseId,
          siteId,
          activityType: activityType || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          order,
        }}
      />

      <p className="text-xs text-slate-500">
        Paired stock transfers and site returns are combined into single business entries so
        quantities are never double-counted.
      </p>

      {query.isLoading ? <LoadingBlock label="Loading stock movements report…" /> : null}

      {query.isError ? (
        <ErrorBanner
          title="Unable to load stock movements report"
          message={
            query.error instanceof ApiClientError
              ? query.error.message
              : 'An unexpected error occurred.'
          }
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {query.data ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Entries" value={query.data.summary.totalEntries} />
            <StatCard
              label="Inflows"
              tone="emerald"
              value={<UnitTotalsInline totals={query.data.summary.inflowTotalsByUnit} />}
            />
            <StatCard
              label="Outflows"
              tone="amber"
              value={<UnitTotalsInline totals={query.data.summary.outflowTotalsByUnit} />}
            />
            <StatCard
              label="Transfers"
              value={<UnitTotalsInline totals={query.data.summary.transferTotalsByUnit} />}
            />
            <StatCard
              label="Returns"
              value={<UnitTotalsInline totals={query.data.summary.returnTotalsByUnit} />}
            />
          </div>

          <Card className="overflow-hidden">
            {query.data.data.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No stock movements match these filters"
                  description="Broaden your date range, material, location, or movement type filters."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      <tr>
                        <th className="px-4 py-3">Date / Time</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Material</th>
                        <th className="px-4 py-3">Source</th>
                        <th className="px-4 py-3">Destination</th>
                        <th className="px-4 py-3 text-right">Quantity</th>
                        <th className="px-4 py-3">Reference</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {query.data.data.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 text-xs whitespace-nowrap text-slate-600">
                            {formatDateTime(row.timestamp)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <ActivityTypeBadge activityType={row.activityType} />
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{row.materialName}</p>
                            <p className="font-mono text-xs text-slate-500">{row.materialCode}</p>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            {row.sourceLocation ? (
                              <>
                                <p className="font-medium text-slate-900">
                                  {row.sourceLocation.locationName}
                                </p>
                                <p className="font-mono text-slate-500">
                                  {row.sourceLocation.locationCode}
                                </p>
                              </>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            {row.destinationLocation ? (
                              <>
                                <p className="font-medium text-slate-900">
                                  {row.destinationLocation.locationName}
                                </p>
                                <p className="font-mono text-slate-500">
                                  {row.destinationLocation.locationCode}
                                </p>
                              </>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-medium whitespace-nowrap text-slate-900">
                            {formatQuantity(row.quantity)} {formatUnitSymbol(row.unit)}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="font-mono font-medium text-slate-800">
                              {row.referenceNumber ?? '—'}
                            </p>
                            <p className="text-slate-500">{row.reason}</p>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <PaginationBar
                  page={query.data.meta.page}
                  totalPages={query.data.meta.totalPages}
                  total={query.data.meta.total}
                  itemLabel="movements"
                  onPageChange={setPage}
                />
              </>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
