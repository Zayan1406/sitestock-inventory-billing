import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { PERMISSIONS } from '@inventory/shared';
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  FeedbackBanner,
  LoadingBlock,
  PaginationBar,
  SectionHeader,
} from '../../components/ui.js';
import {
  formatCurrency,
  formatDateTime,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../lib/format.js';
import { useAuth } from '../auth/AuthProvider.js';
import { useAllMaterials } from '../materials/api.js';
import { useAllSites } from '../sites/api.js';
import { useAllWarehouses } from '../warehouses/api.js';
import { useStockBalances } from './api.js';
import { StockAdjustmentForm } from './components/StockAdjustmentForm.js';
import { StockInForm } from './components/StockInForm.js';
import { StockOutForm } from './components/StockOutForm.js';

type OperationTab = 'in' | 'out' | 'adjust';

export function StockOperationsPage() {
  const { hasPermission } = useAuth();
  const availableTabs = useMemo(() => {
    const tabs: Array<{ id: OperationTab; label: string }> = [];
    if (hasPermission(PERMISSIONS.STOCK_IN)) {
      tabs.push({ id: 'in', label: 'Stock In' });
    }
    if (hasPermission(PERMISSIONS.STOCK_ISSUE)) {
      tabs.push({ id: 'out', label: 'Stock Out' });
    }
    if (hasPermission(PERMISSIONS.STOCK_ADJUST)) {
      tabs.push({ id: 'adjust', label: 'Adjustments' });
    }
    return tabs;
  }, [hasPermission]);

  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const requestedTab: OperationTab =
    tabParam === 'out' || tabParam === 'adjust' || tabParam === 'in' ? tabParam : 'in';

  const activeTab: OperationTab | null = availableTabs.some((t) => t.id === requestedTab)
    ? requestedTab
    : (availableTabs[0]?.id ?? null);

  const [feedback, setFeedback] = useState<string | undefined>(undefined);
  const [balancePage, setBalancePage] = useState(1);

  const materialsQuery = useAllMaterials();
  const warehousesQuery = useAllWarehouses();
  const sitesQuery = useAllSites();
  const balancesQuery = useStockBalances({
    page: balancePage,
    limit: 10,
    sort: 'updatedAt',
    order: 'desc',
  });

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

  function resolveLocation(locationType: 'WAREHOUSE' | 'SITE', locationId: string): string {
    if (locationType === 'WAREHOUSE') {
      const wh = warehouseById.get(locationId);
      return wh ? `${wh.name} (${wh.warehouseCode})` : 'Warehouse';
    }
    const site = siteById.get(locationId);
    return site ? `${site.name} (${site.siteCode})` : 'Construction Site';
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="stock-ops-heading" className="space-y-4">
        <SectionHeader
          title="Stock Operations"
          subtitle="Controlled manual Stock In, Stock Out, and Stock Adjustments backed by the immutable inventory ledger. Balances cannot be edited directly."
        />

        {feedback ? (
          <FeedbackBanner
            tone="success"
            message={feedback}
            onDismiss={() => setFeedback(undefined)}
          />
        ) : null}

        {availableTabs.length > 0 && activeTab ? (
          <Card className="overflow-hidden">
            <div className="flex flex-wrap gap-2 border-b border-[#E6E0D4] bg-[#FBF9F5] px-5 py-3">
              {availableTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    const next = new URLSearchParams(searchParams);
                    next.set('tab', tab.id);
                    setSearchParams(next, { replace: true });
                    setFeedback(undefined);
                  }}
                  className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
                    activeTab === tab.id
                      ? 'bg-[#1F2D2B] text-[#F7F4EE]'
                      : 'border border-[#E2DBCE] bg-white text-[#4A5855] hover:bg-[#F5F2EC]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-5">
              {activeTab === 'in' ? (
                <StockInForm onSuccess={(msg) => setFeedback(msg)} />
              ) : activeTab === 'out' ? (
                <StockOutForm onSuccess={(msg) => setFeedback(msg)} />
              ) : (
                <StockAdjustmentForm onSuccess={(msg) => setFeedback(msg)} />
              )}
            </div>
          </Card>
        ) : (
          <Card className="p-5 text-sm text-slate-600">
            Your role has read-only access to stock balances. Stock posting, issues, and adjustments
            are hidden.
          </Card>
        )}
      </section>

      <section aria-labelledby="balances-snapshot-heading" className="space-y-3">
        <SectionHeader
          title="Current Stock Balances"
          subtitle="Read-only projection updated atomically by stock transactions, transfers, and goods receipts."
        />

        {balancesQuery.isPending ? (
          <LoadingBlock label="Loading stock balances…" />
        ) : balancesQuery.isError ? (
          <ErrorBanner
            title="Unable to load stock balances"
            message={balancesQuery.error.message}
            onRetry={() => void balancesQuery.refetch()}
          />
        ) : balancesQuery.data.data.length === 0 ? (
          <Card className="p-6">
            <EmptyState
              title="No stock balances tracked yet"
              description="Record a Stock In or receive a purchase order via GRN to create opening stock balances."
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium tracking-wide text-slate-500 uppercase">
                  <tr>
                    <th className="px-5 py-3">Material</th>
                    <th className="px-5 py-3">Location</th>
                    <th className="px-5 py-3 text-right">On Hand</th>
                    <th className="px-5 py-3 text-right">Avg Unit Cost</th>
                    <th className="px-5 py-3">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {balancesQuery.data.data.map((balance) => {
                    const material = materialById.get(balance.materialId);
                    return (
                      <tr key={balance.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-900">
                            {material?.name ?? 'Material'}
                          </p>
                          <p className="font-mono text-xs text-slate-500">
                            {material?.materialCode ?? balance.materialId}
                          </p>
                        </td>
                        <td className="px-5 py-3 text-xs">
                          <p className="font-medium text-slate-800">
                            {resolveLocation(balance.locationType, balance.locationId)}
                          </p>
                          <Badge tone="slate">{formatEnumLabel(balance.locationType)}</Badge>
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap text-right font-mono text-xs font-semibold text-slate-900">
                          {formatQuantity(balance.onHandQty)} {formatUnitSymbol(balance.unit)}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap text-right font-mono text-xs text-slate-600">
                          {formatCurrency(balance.avgUnitCost)}
                        </td>
                        <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-500">
                          {formatDateTime(balance.updatedAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={balancesQuery.data.meta.page}
              totalPages={balancesQuery.data.meta.totalPages}
              total={balancesQuery.data.meta.total}
              itemLabel="balances"
              onPageChange={setBalancePage}
            />
          </Card>
        )}
      </section>
    </div>
  );
}
