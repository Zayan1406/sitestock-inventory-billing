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
import { formatDate, formatQuantity, formatUnitSymbol } from '../../../lib/format.js';
import { useDebouncedValue } from '../../../lib/use-debounced-value.js';
import { useAllMaterials } from '../../materials/api.js';
import { useAllSites } from '../../sites/api.js';
import { useMaterialConsumptionReport } from '../api.js';
import { ReportExportActions } from './ReportExportActions.js';
import { ReportDateRangeInputs, ReportFiltersBar, UnitTotalsInline } from './ReportShared.js';

const PAGE_SIZE = 15;

export function MaterialConsumptionReportTab() {
  const [search, setSearch] = useState('');
  const [siteId, setSiteId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const debouncedSearch = useDebouncedValue(search, 250);
  const sites = useAllSites();
  const materials = useAllMaterials();

  const query = useMaterialConsumptionReport({
    page,
    limit: PAGE_SIZE,
    q: debouncedSearch,
    siteId: siteId || undefined,
    materialId: materialId || undefined,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    order: 'asc',
  });

  function resetFilters() {
    setSearch('');
    setSiteId('');
    setMaterialId('');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <ReportFiltersBar>
        <div>
          <label htmlFor="mc-search" className={LABEL_CLASS}>
            Search
          </label>
          <input
            id="mc-search"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Site, material, or CON #…"
            className={INPUT_CLASS}
          />
        </div>
        <div>
          <label htmlFor="mc-site" className={LABEL_CLASS}>
            Construction Site
          </label>
          <select
            id="mc-site"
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
          <label htmlFor="mc-material" className={LABEL_CLASS}>
            Material
          </label>
          <select
            id="mc-material"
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
          idPrefix="mc"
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
        <div className="flex items-end justify-end sm:col-span-2 lg:col-span-3">
          <Button size="sm" variant="ghost" onClick={resetFilters}>
            Reset Filters
          </Button>
        </div>
      </ReportFiltersBar>

      <ReportExportActions
        slug="material-consumption"
        filters={{
          q: debouncedSearch.trim() || undefined,
          siteId: siteId || undefined,
          materialId: materialId || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          order: 'asc',
        }}
      />

      {query.isLoading ? <LoadingBlock label="Loading material consumption report…" /> : null}

      {query.isError ? (
        <ErrorBanner
          title="Unable to load material consumption report"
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Consumption Records" value={query.data.summary.totalRecords} />
            <StatCard label="Line Items" value={query.data.summary.totalLines} />
            <StatCard
              label="Total Consumed by Unit"
              value={<UnitTotalsInline totals={query.data.summary.totalsByUnit} />}
            />
          </div>

          <Card className="overflow-hidden">
            {query.data.data.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No consumption records match these filters"
                  description="Record material consumption at a site or broaden the date range."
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
                        <th className="px-4 py-3 text-right">Consumed Qty</th>
                        <th className="px-4 py-3 text-right">Records</th>
                        <th className="px-4 py-3">Date Range</th>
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
                          <td className="px-4 py-3 text-right font-mono font-medium whitespace-nowrap text-slate-900">
                            {formatQuantity(row.totalConsumedQuantity)} {formatUnitSymbol(row.unit)}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-600">{row.recordCount}</td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap text-slate-600">
                            {row.firstConsumptionDate === row.lastConsumptionDate
                              ? formatDate(row.firstConsumptionDate)
                              : `${formatDate(row.firstConsumptionDate)} – ${formatDate(row.lastConsumptionDate)}`}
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
