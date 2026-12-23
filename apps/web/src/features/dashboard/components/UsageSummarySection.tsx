import { useState } from 'react';
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingBlock,
  SectionHeader,
  StatCard,
} from '../../../components/ui.js';
import {
  formatDate,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../../lib/format.js';
import { useUsageSummary } from '../api.js';

type UsageTab = 'consumptions' | 'returns' | 'wastages';

export function UsageSummarySection({ limit = 5 }: { limit?: number }) {
  const [selectedSiteId, setSelectedSiteId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<UsageTab>('consumptions');

  const allQuery = useUsageSummary(undefined, limit);
  const filteredQuery = useUsageSummary(selectedSiteId || undefined, limit);
  const query = selectedSiteId ? filteredQuery : allQuery;

  const siteOptions = allQuery.data?.siteUsage ?? [];

  return (
    <section aria-labelledby="usage-summary-heading" className="space-y-4">
      <SectionHeader
        title="Material Usage Summary"
        subtitle="Site consumptions, returns to warehouse, and wastage grouped strictly by unit."
        action={
          siteOptions.length > 0 ? (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span className="sr-only">Filter usage by site</span>
              <select
                value={selectedSiteId}
                onChange={(e) => setSelectedSiteId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs focus:border-amber-500 focus:outline-none"
              >
                <option value="">All construction sites</option>
                {siteOptions.map((site) => (
                  <option key={site.siteId} value={site.siteId}>
                    {site.siteName} ({site.siteCode})
                  </option>
                ))}
              </select>
            </label>
          ) : null
        }
      />

      {query.isPending ? (
        <LoadingBlock label="Loading usage summary…" />
      ) : query.isError ? (
        <ErrorBanner
          title="Unable to load usage summary"
          message={query.error.message}
          onRetry={() => void query.refetch()}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label="Consumptions" value={query.data.totalConsumptions} />
            <StatCard label="Returns to Warehouse" value={query.data.totalReturns} />
            <StatCard
              label="Wastage Records"
              value={query.data.totalWastages}
              tone={query.data.totalWastages > 0 ? 'amber' : 'default'}
            />
          </div>

          {/* Material-wise Totals */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <UsageMaterialCard
              title="Consumed by Material"
              emptyText="No consumptions recorded yet"
              rows={query.data.consumedByMaterial}
            />
            <UsageMaterialCard
              title="Returned by Material"
              emptyText="No returns recorded yet"
              rows={query.data.returnedByMaterial}
            />
            <UsageMaterialCard
              title="Wasted by Material"
              emptyText="No wastage recorded yet"
              rows={query.data.wastedByMaterial}
            />
          </div>

          {/* Site-wise Usage Table */}
          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-slate-900">Site-wise Usage</h3>
            </div>
            {query.data.siteUsage.length === 0 ? (
              <div className="p-5">
                <EmptyState title="No sites available" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                    <tr>
                      <th className="px-5 py-2.5">Site</th>
                      <th className="px-5 py-2.5">Consumed</th>
                      <th className="px-5 py-2.5">Returned</th>
                      <th className="px-5 py-2.5">Wasted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {query.data.siteUsage.map((site) => (
                      <tr key={site.siteId} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-900">{site.siteName}</p>
                          <p className="font-mono text-xs text-slate-500">{site.siteCode}</p>
                        </td>
                        <td className="px-5 py-3 text-xs">
                          <UnitListCell
                            count={site.consumptionCount}
                            totals={site.consumedTotalsByUnit}
                          />
                        </td>
                        <td className="px-5 py-3 text-xs">
                          <UnitListCell
                            count={site.returnCount}
                            totals={site.returnedTotalsByUnit}
                          />
                        </td>
                        <td className="px-5 py-3 text-xs">
                          <UnitListCell
                            count={site.wastageCount}
                            totals={site.wastedTotalsByUnit}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Recent Usage Records Tabs */}
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
              <h3 className="text-sm font-semibold text-slate-900">Recent Usage Records</h3>
              <div className="flex gap-1 rounded-lg bg-slate-100 p-1" role="tablist">
                {(
                  [
                    ['consumptions', 'Consumptions'],
                    ['returns', 'Returns'],
                    ['wastages', 'Wastage'],
                  ] as const
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab}
                    onClick={() => setActiveTab(tab)}
                    className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                      activeTab === tab
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5">
              {activeTab === 'consumptions' ? (
                query.data.recentConsumptions.length === 0 ? (
                  <EmptyState title="No consumption records yet" />
                ) : (
                  <div className="space-y-2">
                    {query.data.recentConsumptions.map((c) => (
                      <div
                        key={c.id}
                        className="flex flex-col justify-between gap-2 rounded-lg border border-slate-100 p-3 text-xs sm:flex-row sm:items-center"
                      >
                        <div>
                          <span className="font-mono font-semibold text-slate-900">
                            {c.consumptionNumber}
                          </span>
                          <span className="mx-2 text-slate-300">·</span>
                          <span className="text-slate-600">{formatDate(c.consumptionDate)}</span>
                          {c.workDescription ? (
                            <p className="mt-0.5 text-slate-500">{c.workDescription}</p>
                          ) : null}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {c.items.map((item) => (
                            <Badge key={item.id} tone="blue">
                              {item.materialCodeSnapshot}: {formatQuantity(item.consumedQuantity)}{' '}
                              {formatUnitSymbol(item.unit)}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : activeTab === 'returns' ? (
                query.data.recentReturns.length === 0 ? (
                  <EmptyState title="No return records yet" />
                ) : (
                  <div className="space-y-2">
                    {query.data.recentReturns.map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-col justify-between gap-2 rounded-lg border border-slate-100 p-3 text-xs sm:flex-row sm:items-center"
                      >
                        <div>
                          <span className="font-mono font-semibold text-slate-900">
                            {r.returnNumber}
                          </span>
                          <span className="mx-2 text-slate-300">·</span>
                          <span className="text-slate-600">{formatDate(r.returnDate)}</span>
                          <span className="ml-2">
                            <Badge tone="indigo">{formatEnumLabel(r.reason)}</Badge>
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {r.items.map((item) => (
                            <Badge key={item.id} tone="emerald">
                              {item.materialCodeSnapshot}: {formatQuantity(item.returnedQuantity)}{' '}
                              {formatUnitSymbol(item.unit)}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : query.data.recentWastages.length === 0 ? (
                <EmptyState title="No wastage records yet" />
              ) : (
                <div className="space-y-2">
                  {query.data.recentWastages.map((w) => (
                    <div
                      key={w.id}
                      className="flex flex-col justify-between gap-2 rounded-lg border border-slate-100 p-3 text-xs sm:flex-row sm:items-center"
                    >
                      <div>
                        <span className="font-mono font-semibold text-slate-900">
                          {w.wastageNumber}
                        </span>
                        <span className="mx-2 text-slate-300">·</span>
                        <span className="text-slate-600">{formatDate(w.wastageDate)}</span>
                        <span className="ml-2">
                          <Badge tone="rose">{formatEnumLabel(w.reason)}</Badge>
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {w.items.map((item) => (
                          <Badge key={item.id} tone="amber">
                            {item.materialCodeSnapshot}: {formatQuantity(item.wastedQuantity)}{' '}
                            {formatUnitSymbol(item.unit)}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </>
      )}
    </section>
  );
}

function UsageMaterialCard({
  title,
  emptyText,
  rows,
}: {
  title: string;
  emptyText: string;
  rows: Array<{
    materialId: string;
    materialCode: string;
    materialName: string;
    unit: Parameters<typeof formatUnitSymbol>[0];
    totalQuantity: string;
  }>;
}) {
  return (
    <Card className="p-4">
      <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</h3>
      {rows.length === 0 ? (
        <div className="mt-3">
          <EmptyState title={emptyText} />
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 text-xs">
          {rows.map((row) => (
            <li key={row.materialId} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-800">{row.materialName}</p>
                <p className="font-mono text-[11px] text-slate-400">{row.materialCode}</p>
              </div>
              <span className="shrink-0 font-mono font-semibold text-slate-900">
                {formatQuantity(row.totalQuantity)} {formatUnitSymbol(row.unit)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function UnitListCell({
  count,
  totals,
}: {
  count: number;
  totals: Array<{ unit: Parameters<typeof formatUnitSymbol>[0]; totalQuantity: string }>;
}) {
  if (count === 0) {
    return <span className="text-slate-400">0 records</span>;
  }
  return (
    <div className="space-y-1">
      <p className="text-slate-500">
        {count} record{count === 1 ? '' : 's'}
      </p>
      <div className="flex flex-wrap gap-1">
        {totals.map((t) => (
          <span key={t.unit} className="font-mono text-slate-800">
            {formatQuantity(t.totalQuantity)} {formatUnitSymbol(t.unit)}
          </span>
        ))}
      </div>
    </div>
  );
}
