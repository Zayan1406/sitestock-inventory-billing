import { useSearchParams } from 'react-router';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS } from '@inventory/shared';
import { RefreshIcon } from '../../components/Icons.js';
import { Button, SectionHeader } from '../../components/ui.js';
import { useAuth } from '../auth/AuthProvider.js';
import { reportKeys } from './api.js';
import { StockSummaryReportTab } from './components/StockSummaryReportTab.js';
import { WarehouseStockReportTab } from './components/WarehouseStockReportTab.js';
import { SiteStockReportTab } from './components/SiteStockReportTab.js';
import { MaterialConsumptionReportTab } from './components/MaterialConsumptionReportTab.js';
import { ReturnsWastageReportTab } from './components/ReturnsWastageReportTab.js';
import { PurchasesGrnReportTab } from './components/PurchasesGrnReportTab.js';
import { StockMovementsReportTab } from './components/StockMovementsReportTab.js';

export const REPORT_TABS = [
  { id: 'stock-summary', label: 'Stock Summary', requiresAllSites: true },
  { id: 'warehouse-stock', label: 'Warehouse Stock', requiresAllSites: false },
  { id: 'site-stock', label: 'Site Stock', requiresAllSites: true },
  { id: 'material-consumption', label: 'Material Consumption', requiresAllSites: true },
  { id: 'returns-wastage', label: 'Returns & Wastage', requiresAllSites: true },
  { id: 'purchases-goods-receipts', label: 'Purchase & Goods Receipts', requiresAllSites: false },
  { id: 'stock-movements', label: 'Stock Movements', requiresAllSites: false },
] as const;

export type ReportTabId = (typeof REPORT_TABS)[number]['id'];

export function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const isFetching = useIsFetching({ queryKey: reportKeys.all }) > 0;
  const { hasPermission } = useAuth();
  const hasAllSitesScope = hasPermission(PERMISSIONS.SCOPE_ALL_SITES);

  const visibleTabs = REPORT_TABS.filter((tab) => !tab.requiresAllSites || hasAllSitesScope);
  const defaultTab: ReportTabId = visibleTabs[0]?.id ?? 'warehouse-stock';

  const rawTab = searchParams.get('tab');
  const activeTab: ReportTabId = visibleTabs.some((tab) => tab.id === rawTab)
    ? (rawTab as ReportTabId)
    : defaultTab;

  function handleSelectTab(tabId: ReportTabId) {
    setSearchParams({ tab: tabId }, { replace: true });
  }

  function handleRefresh() {
    void queryClient.invalidateQueries({ queryKey: reportKeys.all });
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Inventory & Material Reports"
        subtitle="Real-time operational reports backed by exact decimal calculations from the in-memory inventory ledger."
        action={
          <Button variant="secondary" size="sm" onClick={handleRefresh} disabled={isFetching}>
            <RefreshIcon className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span>{isFetching ? 'Refreshing…' : 'Refresh Reports'}</span>
          </Button>
        }
      />

      <div
        role="tablist"
        aria-label="Inventory reports"
        className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs"
      >
        {visibleTabs.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`report-panel-${tab.id}`}
              id={`report-tab-${tab.id}`}
              onClick={() => handleSelectTab(tab.id)}
              className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-medium transition sm:text-sm ${
                isActive
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <section
        role="tabpanel"
        id={`report-panel-${activeTab}`}
        aria-labelledby={`report-tab-${activeTab}`}
      >
        {activeTab === 'stock-summary' ? <StockSummaryReportTab /> : null}
        {activeTab === 'warehouse-stock' ? <WarehouseStockReportTab /> : null}
        {activeTab === 'site-stock' ? <SiteStockReportTab /> : null}
        {activeTab === 'material-consumption' ? <MaterialConsumptionReportTab /> : null}
        {activeTab === 'returns-wastage' ? <ReturnsWastageReportTab /> : null}
        {activeTab === 'purchases-goods-receipts' ? <PurchasesGrnReportTab /> : null}
        {activeTab === 'stock-movements' ? <StockMovementsReportTab /> : null}
      </section>
    </div>
  );
}
