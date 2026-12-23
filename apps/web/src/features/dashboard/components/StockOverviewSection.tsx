import { useState } from 'react';
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingBlock,
  SectionHeader,
} from '../../../components/ui.js';
import {
  formatCurrency,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../../lib/format.js';
import { useSiteStock, useWarehouseStock } from '../api.js';

export function WarehouseStockSection() {
  const [selectedId, setSelectedId] = useState<string>('');
  const allQuery = useWarehouseStock();
  const filteredQuery = useWarehouseStock(selectedId || undefined);

  const activeQuery = selectedId ? filteredQuery : allQuery;

  return (
    <section aria-labelledby="warehouse-stock-heading" className="space-y-4">
      <SectionHeader
        title="Warehouse Stock"
        subtitle="Material-wise stock balances and valuation across active warehouses."
        action={
          allQuery.data && allQuery.data.data.length > 0 ? (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span className="sr-only">Filter by warehouse</span>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs focus:border-amber-500 focus:outline-none"
              >
                <option value="">All active warehouses</option>
                {allQuery.data.data.map((wh) => (
                  <option key={wh.warehouseId} value={wh.warehouseId}>
                    {wh.warehouseName} ({wh.warehouseCode})
                  </option>
                ))}
              </select>
            </label>
          ) : null
        }
      />

      {activeQuery.isPending ? (
        <LoadingBlock label="Loading warehouse stock…" />
      ) : activeQuery.isError ? (
        <ErrorBanner
          title="Unable to load warehouse stock"
          message={activeQuery.error.message}
          onRetry={() => void activeQuery.refetch()}
        />
      ) : activeQuery.data.data.length === 0 ? (
        <Card className="p-5">
          <EmptyState title="No warehouses found" description="Add a warehouse to view stock." />
        </Card>
      ) : (
        <div className="space-y-4">
          {activeQuery.data.data.map((wh) => (
            <Card key={wh.warehouseId} className="overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{wh.warehouseName}</h3>
                    <span className="font-mono text-xs text-slate-500">{wh.warehouseCode}</span>
                    <Badge tone={wh.isActive ? 'emerald' : 'slate'}>
                      {wh.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {wh.city ? `${wh.city} · ` : ''}
                    {wh.distinctMaterialCount} distinct material
                    {wh.distinctMaterialCount === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
                    Warehouse Value
                  </p>
                  {wh.valuationComplete && wh.inventoryValue !== null ? (
                    <p className="font-mono text-sm font-semibold text-slate-900">
                      {formatCurrency(wh.inventoryValue)}
                    </p>
                  ) : (
                    <Badge tone="amber">Incomplete cost data</Badge>
                  )}
                </div>
              </div>

              {wh.totalsByUnit.length > 0 ? (
                <div className="flex flex-wrap gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-2.5 text-xs">
                  {wh.totalsByUnit.map((t) => (
                    <span
                      key={t.unit}
                      className="rounded-md bg-white px-2.5 py-1 font-mono text-slate-700 ring-1 ring-slate-200"
                    >
                      {formatQuantity(t.totalQuantity)} {formatUnitSymbol(t.unit)}
                    </span>
                  ))}
                </div>
              ) : null}

              {wh.materials.length === 0 ? (
                <div className="p-5">
                  <EmptyState title="No material balances at this warehouse" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-medium tracking-wide text-slate-500 uppercase">
                      <tr>
                        <th className="px-5 py-2.5">Material</th>
                        <th className="px-5 py-2.5">On Hand</th>
                        <th className="px-5 py-2.5">Avg Unit Cost</th>
                        <th className="px-5 py-2.5 text-right">Line Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {wh.materials.map((mat) => (
                        <tr key={mat.materialId} className="hover:bg-slate-50/70">
                          <td className="px-5 py-2.5">
                            <p className="font-medium text-slate-900">{mat.materialName}</p>
                            <p className="font-mono text-xs text-slate-500">{mat.materialCode}</p>
                          </td>
                          <td className="px-5 py-2.5 font-mono text-slate-800">
                            {formatQuantity(mat.onHandQty)} {formatUnitSymbol(mat.unit)}
                          </td>
                          <td className="px-5 py-2.5 font-mono text-slate-600">
                            {formatCurrency(mat.avgUnitCost)}
                          </td>
                          <td className="px-5 py-2.5 text-right font-mono text-slate-800">
                            {mat.inventoryValue !== null ? (
                              formatCurrency(mat.inventoryValue)
                            ) : (
                              <span className="text-xs text-amber-700">Missing cost</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}

export function SiteStockSection() {
  const [selectedId, setSelectedId] = useState<string>('');
  const allQuery = useSiteStock();
  const filteredQuery = useSiteStock(selectedId || undefined);

  const activeQuery = selectedId ? filteredQuery : allQuery;

  return (
    <section aria-labelledby="site-stock-heading" className="space-y-4">
      <SectionHeader
        title="Construction Site Stock"
        subtitle="Material-wise stock currently allocated at active construction sites."
        action={
          allQuery.data && allQuery.data.data.length > 0 ? (
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <span className="sr-only">Filter by construction site</span>
              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs focus:border-amber-500 focus:outline-none"
              >
                <option value="">All active sites</option>
                {allQuery.data.data.map((site) => (
                  <option key={site.siteId} value={site.siteId}>
                    {site.siteName} ({site.siteCode})
                  </option>
                ))}
              </select>
            </label>
          ) : null
        }
      />

      {activeQuery.isPending ? (
        <LoadingBlock label="Loading construction site stock…" />
      ) : activeQuery.isError ? (
        <ErrorBanner
          title="Unable to load site stock"
          message={activeQuery.error.message}
          onRetry={() => void activeQuery.refetch()}
        />
      ) : activeQuery.data.data.length === 0 ? (
        <Card className="p-5">
          <EmptyState
            title="No active construction sites found"
            description="Only ACTIVE construction sites appear in the default stock overview."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {activeQuery.data.data.map((site) => (
            <Card key={site.siteId} className="overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{site.siteName}</h3>
                    <span className="font-mono text-xs text-slate-500">{site.siteCode}</span>
                    <Badge tone={site.status === 'ACTIVE' ? 'emerald' : 'slate'}>
                      {formatEnumLabel(site.status)}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {site.city ? `${site.city} · ` : ''}
                    {site.distinctMaterialCount} distinct material
                    {site.distinctMaterialCount === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">
                    Site Stock Value
                  </p>
                  {site.valuationComplete && site.inventoryValue !== null ? (
                    <p className="font-mono text-sm font-semibold text-slate-900">
                      {formatCurrency(site.inventoryValue)}
                    </p>
                  ) : (
                    <Badge tone="amber">Incomplete cost data</Badge>
                  )}
                </div>
              </div>

              {site.totalsByUnit.length > 0 ? (
                <div className="flex flex-wrap gap-2 border-b border-slate-100 bg-slate-50/60 px-5 py-2.5 text-xs">
                  {site.totalsByUnit.map((t) => (
                    <span
                      key={t.unit}
                      className="rounded-md bg-white px-2.5 py-1 font-mono text-slate-700 ring-1 ring-slate-200"
                    >
                      {formatQuantity(t.totalQuantity)} {formatUnitSymbol(t.unit)}
                    </span>
                  ))}
                </div>
              ) : null}

              {site.materials.length === 0 ? (
                <div className="p-5">
                  <EmptyState title="No material balances at this site" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-medium tracking-wide text-slate-500 uppercase">
                      <tr>
                        <th className="px-5 py-2.5">Material</th>
                        <th className="px-5 py-2.5">On Hand</th>
                        <th className="px-5 py-2.5">Avg Unit Cost</th>
                        <th className="px-5 py-2.5 text-right">Line Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {site.materials.map((mat) => (
                        <tr key={mat.materialId} className="hover:bg-slate-50/70">
                          <td className="px-5 py-2.5">
                            <p className="font-medium text-slate-900">{mat.materialName}</p>
                            <p className="font-mono text-xs text-slate-500">{mat.materialCode}</p>
                          </td>
                          <td className="px-5 py-2.5 font-mono text-slate-800">
                            {formatQuantity(mat.onHandQty)} {formatUnitSymbol(mat.unit)}
                          </td>
                          <td className="px-5 py-2.5 font-mono text-slate-600">
                            {formatCurrency(mat.avgUnitCost)}
                          </td>
                          <td className="px-5 py-2.5 text-right font-mono text-slate-800">
                            {mat.inventoryValue !== null ? (
                              formatCurrency(mat.inventoryValue)
                            ) : (
                              <span className="text-xs text-amber-700">Missing cost</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
