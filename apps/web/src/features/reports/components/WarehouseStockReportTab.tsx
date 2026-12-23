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
  formatDateTime,
  formatQuantity,
  formatUnitCost,
  formatUnitSymbol,
} from '../../../lib/format.js';
import { useDebouncedValue } from '../../../lib/use-debounced-value.js';
import { useAllMaterials } from '../../materials/api.js';
import { useAllWarehouses } from '../../warehouses/api.js';
import { useWarehouseStockReport } from '../api.js';
import { ReportExportActions } from './ReportExportActions.js';
import { ReportFiltersBar, UnitTotalsInline, ValuationDisplay } from './ReportShared.js';

const PAGE_SIZE = 15;

export function WarehouseStockReportTab() {
  const [search, setSearch] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [unit, setUnit] = useState<MeasurementUnit | ''>('');
  const [includeZeroStock, setIncludeZeroStock] = useState(false);
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(search, 250);
  const warehouses = useAllWarehouses();
  const materials = useAllMaterials();

  const query = useWarehouseStockReport({
    page,
    limit: PAGE_SIZE,
    q: debouncedSearch,
    warehouseId: warehouseId || undefined,
    materialId: materialId || undefined,
    unit: unit || undefined,
    includeZeroStock,
    order: 'asc',
  });

  function resetFilters() {
    setSearch('');
    setWarehouseId('');
    setMaterialId('');
    setUnit('');
    setIncludeZeroStock(false);
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <ReportFiltersBar>
        <div>
          <label htmlFor="ws-search" className={LABEL_CLASS}>
            Search
          </label>
          <input
            id="ws-search"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Warehouse or material…"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="ws-warehouse" className={LABEL_CLASS}>
            Warehouse
          </label>
          <select
            id="ws-warehouse"
            value={warehouseId}
            onChange={(e) => {
              setWarehouseId(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">All warehouses</option>
            {(warehouses.data ?? []).map((wh) => (
              <option key={wh.id} value={wh.id}>
                {wh.name} ({wh.warehouseCode})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ws-material" className={LABEL_CLASS}>
            Material
          </label>
          <select
            id="ws-material"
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
          <label htmlFor="ws-unit" className={LABEL_CLASS}>
            Unit
          </label>
          <select
            id="ws-unit"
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
            Include zero-stock balances
          </label>
          <Button size="sm" variant="ghost" onClick={resetFilters}>
            Reset Filters
          </Button>
        </div>
      </ReportFiltersBar>

      <ReportExportActions
        slug="warehouse-stock"
        filters={{
          q: debouncedSearch.trim() || undefined,
          warehouseId: warehouseId || undefined,
          materialId: materialId || undefined,
          unit: unit || undefined,
          includeZeroStock: includeZeroStock ? 'true' : undefined,
          order: 'asc',
        }}
      />

      {query.isLoading ? <LoadingBlock label="Loading warehouse stock report…" /> : null}

      {query.isError ? (
        <ErrorBanner
          title="Unable to load warehouse stock report"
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
            <StatCard label="Warehouses" value={query.data.summary.totalWarehouses} />
            <StatCard label="Material Rows" value={query.data.summary.totalRows} />
            <StatCard
              label="Total Stock by Unit"
              value={<UnitTotalsInline totals={query.data.summary.totalsByUnit} />}
            />
            <StatCard
              label="Warehouse Valuation"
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
                  title="No warehouse stock records found"
                  description="Adjust warehouse, material, or unit filters to see available balances."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      <tr>
                        <th className="px-4 py-3">Warehouse</th>
                        <th className="px-4 py-3">Material</th>
                        <th className="px-4 py-3 text-right">On Hand</th>
                        <th className="px-4 py-3 text-right">Avg Unit Cost</th>
                        <th className="px-4 py-3 text-right">Inventory Value</th>
                        <th className="px-4 py-3">Updated</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {query.data.data.map((row) => (
                        <tr
                          key={`${row.warehouseId}:${row.materialId}`}
                          className="hover:bg-slate-50/70"
                        >
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{row.warehouseName}</p>
                            <p className="text-xs text-slate-500">
                              <span className="font-mono">{row.warehouseCode}</span>
                              {row.city ? ` · ${row.city}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{row.materialName}</p>
                            <p className="text-xs text-slate-500">
                              <span className="font-mono">{row.materialCode}</span> ·{' '}
                              {row.categoryName}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-medium whitespace-nowrap text-slate-900">
                            {formatQuantity(row.onHandQty)} {formatUnitSymbol(row.unit)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono whitespace-nowrap text-slate-700">
                            {row.valuationAvailable ? (
                              formatUnitCost(row.avgUnitCost)
                            ) : (
                              <Badge tone="amber">Unavailable</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-medium whitespace-nowrap text-slate-900">
                            {row.valuationAvailable && row.inventoryValue !== null ? (
                              formatCurrency(row.inventoryValue)
                            ) : (
                              <Badge tone="amber">Unavailable</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap text-slate-500">
                            {formatDateTime(row.updatedAt)}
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
                  itemLabel="balances"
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
