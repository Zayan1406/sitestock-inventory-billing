import { useState } from 'react';
import { MEASUREMENT_UNITS, UNIT_DEFINITIONS, type MeasurementUnit } from '@inventory/shared';
import {
  Badge,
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
  formatCurrency,
  formatQuantity,
  formatUnitCost,
  formatUnitSymbol,
} from '../../../lib/format.js';
import { useDebouncedValue } from '../../../lib/use-debounced-value.js';
import { useAllCategories } from '../../categories/api.js';
import { useStockSummaryReport, type ReportSortOrder, type StockSummarySortField } from '../api.js';
import { ReportExportActions } from './ReportExportActions.js';
import { ReportFiltersBar, UnitTotalsInline, ValuationDisplay } from './ReportShared.js';

const PAGE_SIZE = 15;

export function StockSummaryReportTab() {
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unit, setUnit] = useState<MeasurementUnit | ''>('');
  const [sort, setSort] = useState<StockSummarySortField>('materialCode');
  const [order, setOrder] = useState<ReportSortOrder>('asc');
  const [includeZeroStock, setIncludeZeroStock] = useState(false);
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(search, 250);
  const categories = useAllCategories();

  const query = useStockSummaryReport({
    page,
    limit: PAGE_SIZE,
    q: debouncedSearch,
    categoryId: categoryId || undefined,
    unit: unit || undefined,
    includeZeroStock,
    sort,
    order,
  });

  function resetFilters() {
    setSearch('');
    setCategoryId('');
    setUnit('');
    setSort('materialCode');
    setOrder('asc');
    setIncludeZeroStock(false);
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <ReportFiltersBar>
        <div>
          <label htmlFor="ss-search" className={LABEL_CLASS}>
            Search
          </label>
          <input
            id="ss-search"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Material code or name…"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="ss-category" className={LABEL_CLASS}>
            Category
          </label>
          <select
            id="ss-category"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">All categories</option>
            {(categories.data ?? []).map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ss-unit" className={LABEL_CLASS}>
            Unit
          </label>
          <select
            id="ss-unit"
            value={unit}
            onChange={(e) => {
              setUnit(e.target.value as MeasurementUnit | '');
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">All units</option>
            {MEASUREMENT_UNITS.map((u) => (
              <option key={u} value={u}>
                {UNIT_DEFINITIONS[u].label} ({UNIT_DEFINITIONS[u].symbol})
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="ss-sort" className={LABEL_CLASS}>
              Sort By
            </label>
            <select
              id="ss-sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as StockSummarySortField);
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="materialCode">Code</option>
              <option value="materialName">Name</option>
              <option value="totalQuantity">Quantity</option>
            </select>
          </div>
          <div>
            <label htmlFor="ss-order" className={LABEL_CLASS}>
              Order
            </label>
            <select
              id="ss-order"
              value={order}
              onChange={(e) => {
                setOrder(e.target.value as ReportSortOrder);
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="asc">Asc</option>
              <option value="desc">Desc</option>
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 sm:col-span-2 lg:col-span-4">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={includeZeroStock}
              onChange={(e) => {
                setIncludeZeroStock(e.target.checked);
                setPage(1);
              }}
              className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500"
            />
            Include zero-stock materials
          </label>
          <Button size="sm" variant="ghost" onClick={resetFilters}>
            Reset Filters
          </Button>
        </div>
      </ReportFiltersBar>

      <ReportExportActions
        slug="stock-summary"
        filters={{
          q: debouncedSearch.trim() || undefined,
          categoryId: categoryId || undefined,
          unit: unit || undefined,
          includeZeroStock: includeZeroStock ? 'true' : undefined,
          sort,
          order,
        }}
      />

      {query.isLoading ? <LoadingBlock label="Loading stock summary report…" /> : null}

      {query.isError ? (
        <ErrorBanner
          title="Unable to load stock summary report"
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Materials" value={query.data.summary.totalMaterials} />
            <StatCard label="Tracked Balances" value={query.data.summary.trackedStockBalances} />
            <StatCard
              label="Total Stock by Unit"
              value={<UnitTotalsInline totals={query.data.summary.totalsByUnit} />}
            />
            <StatCard
              label="Inventory Valuation"
              tone={query.data.summary.valuationComplete ? 'emerald' : 'amber'}
              value={
                <ValuationDisplay
                  value={query.data.summary.totalInventoryValue}
                  complete={query.data.summary.valuationComplete}
                  unavailableCount={query.data.summary.unavailableValuationBalanceCount}
                />
              }
            />
          </div>

          <Card className="overflow-hidden">
            {query.data.data.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No matching stock records"
                  description="Try adjusting filters or enable zero-stock materials to view catalog entries without stock."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      <tr>
                        <th className="px-4 py-3">Material</th>
                        <th className="px-4 py-3">Category</th>
                        <th className="px-4 py-3 text-right">Available Qty</th>
                        <th className="px-4 py-3 text-right">Locations</th>
                        <th className="px-4 py-3 text-right">Avg Unit Cost</th>
                        <th className="px-4 py-3 text-right">Inventory Value</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {query.data.data.map((row) => (
                        <tr key={row.materialId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{row.materialName}</p>
                            <p className="font-mono text-xs text-slate-500">{row.materialCode}</p>
                          </td>
                          <td className="px-4 py-3 text-slate-600">{row.categoryName}</td>
                          <td className="px-4 py-3 text-right font-mono font-medium whitespace-nowrap text-slate-900">
                            {formatQuantity(row.totalQuantity)} {formatUnitSymbol(row.unit)}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-600">
                            {row.locationCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono whitespace-nowrap text-slate-700">
                            {row.weightedAvgUnitCost !== null ? (
                              formatUnitCost(row.weightedAvgUnitCost)
                            ) : (
                              <Badge tone="amber">Unavailable</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-medium whitespace-nowrap text-slate-900">
                            {row.valuationComplete && row.inventoryValue !== null ? (
                              formatCurrency(row.inventoryValue)
                            ) : (
                              <Badge tone="amber">Unavailable</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {!row.isActive ? (
                              <Badge tone="neutral">Inactive</Badge>
                            ) : row.isLowStock ? (
                              <Badge tone="rose">Low Stock</Badge>
                            ) : (
                              <Badge tone="emerald">In Stock</Badge>
                            )}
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
                  itemLabel="materials"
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
