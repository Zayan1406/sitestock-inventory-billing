import { useState } from 'react';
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
import { formatQuantity, formatUnitSymbol } from '../../../lib/format.js';
import { useDebouncedValue } from '../../../lib/use-debounced-value.js';
import { useAllMaterials } from '../../materials/api.js';
import { useAllSites } from '../../sites/api.js';
import { useAllWarehouses } from '../../warehouses/api.js';
import { useReturnsWastageReport } from '../api.js';
import { ReportExportActions } from './ReportExportActions.js';
import { ReportDateRangeInputs, ReportFiltersBar, UnitTotalsInline } from './ReportShared.js';

const PAGE_SIZE = 15;

export function ReturnsWastageReportTab() {
  const [search, setSearch] = useState('');
  const [siteId, setSiteId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(search, 250);
  const sites = useAllSites();
  const warehouses = useAllWarehouses();
  const materials = useAllMaterials();

  const query = useReturnsWastageReport({
    page,
    limit: PAGE_SIZE,
    q: debouncedSearch,
    siteId: siteId || undefined,
    warehouseId: warehouseId || undefined,
    materialId: materialId || undefined,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    order: 'asc',
  });

  function resetFilters() {
    setSearch('');
    setSiteId('');
    setWarehouseId('');
    setMaterialId('');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <ReportFiltersBar>
        <div>
          <label htmlFor="rw-search" className={LABEL_CLASS}>
            Search
          </label>
          <input
            id="rw-search"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Site, material, RET/WAS #…"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="rw-site" className={LABEL_CLASS}>
            Construction Site
          </label>
          <select
            id="rw-site"
            value={siteId}
            onChange={(e) => {
              setSiteId(e.target.value);
              setPage(1);
            }}
            className={INPUT_CLASS}
          >
            <option value="">All sites</option>
            {(sites.data ?? []).map((site) => (
              <option key={site.id} value={site.id}>
                {site.name} ({site.siteCode})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="rw-warehouse" className={LABEL_CLASS}>
            Return Warehouse
          </label>
          <select
            id="rw-warehouse"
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
          <label htmlFor="rw-material" className={LABEL_CLASS}>
            Material
          </label>
          <select
            id="rw-material"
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
        <ReportDateRangeInputs
          idPrefix="rw"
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
        <div className="flex items-end justify-end sm:col-span-2">
          <Button size="sm" variant="ghost" onClick={resetFilters}>
            Reset Filters
          </Button>
        </div>
      </ReportFiltersBar>

      <ReportExportActions
        slug="returns-wastage"
        filters={{
          q: debouncedSearch.trim() || undefined,
          siteId: siteId || undefined,
          warehouseId: warehouseId || undefined,
          materialId: materialId || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          order: 'asc',
        }}
      />

      {warehouseId ? (
        <p className="text-xs text-slate-500">
          Filtering by destination warehouse scopes this view to material returns (site wastage has
          no destination warehouse).
        </p>
      ) : null}

      {query.isLoading ? <LoadingBlock label="Loading returns and wastage report…" /> : null}

      {query.isError ? (
        <ErrorBanner
          title="Unable to load returns and wastage report"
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
            <StatCard label="Return Records" value={query.data.summary.totalReturnRecords} />
            <StatCard label="Wastage Records" value={query.data.summary.totalWastageRecords} />
            <StatCard
              label="Total Returned"
              value={<UnitTotalsInline totals={query.data.summary.returnedTotalsByUnit} />}
            />
            <StatCard
              label="Total Wasted"
              tone="amber"
              value={<UnitTotalsInline totals={query.data.summary.wastedTotalsByUnit} />}
            />
          </div>

          <Card className="overflow-hidden">
            {query.data.data.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No return or wastage records found"
                  description="Broaden your filters or record site returns / wastage to populate this report."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-slate-600 uppercase">
                      <tr>
                        <th className="px-4 py-3">Construction Site</th>
                        <th className="px-4 py-3">Material</th>
                        <th className="px-4 py-3 text-right">Returned Qty</th>
                        <th className="px-4 py-3 text-right">Wasted Qty</th>
                        <th className="px-4 py-3 text-right">Combined Qty</th>
                        <th className="px-4 py-3 text-right">Records (Ret / Was)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {query.data.data.map((row) => (
                        <tr
                          key={`${row.siteId}:${row.materialId}`}
                          className="hover:bg-slate-50/70"
                        >
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{row.siteName}</p>
                            <p className="font-mono text-xs text-slate-500">{row.siteCode}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{row.materialName}</p>
                            <p className="font-mono text-xs text-slate-500">{row.materialCode}</p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono whitespace-nowrap text-indigo-700">
                            {formatQuantity(row.returnedQuantity)} {formatUnitSymbol(row.unit)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono whitespace-nowrap text-rose-700">
                            {formatQuantity(row.wastedQuantity)} {formatUnitSymbol(row.unit)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-medium whitespace-nowrap text-slate-900">
                            {formatQuantity(row.totalQuantity)} {formatUnitSymbol(row.unit)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap text-slate-600">
                            {row.returnRecordCount} / {row.wastageRecordCount}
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
                  itemLabel="groups"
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
