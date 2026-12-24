import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { PERMISSIONS } from '@inventory/shared';
import {
  AlertIcon,
  ArrowRightIcon,
  BoxIcon,
  BuildingIcon,
  CheckCircleIcon,
  PrinterIcon,
  ReceiptIcon,
  SlidersIcon,
  UsageIcon,
} from '../../../components/Icons.js';
import { Badge, ErrorBanner, LoadingBlock } from '../../../components/ui.js';
import {
  formatCurrency,
  formatDate,
  formatQuantity,
  formatUnitLabel,
  formatUnitSymbol,
} from '../../../lib/format.js';
import { useAuth } from '../../auth/AuthProvider.js';
import { useBillingSummary, useBills } from '../../billing/api.js';
import { useStockAlerts } from '../../inventory/api.js';
import { useDashboardSummary } from '../api.js';

function isZeroQuantity(qty: string): boolean {
  return qty === '0.0000' || /^0+(\.0+)?$/.test(qty.trim());
}

type KpiTone = 'default' | 'amber' | 'rose' | 'emerald';

function KpiCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
  to,
}: {
  label: string;
  value: string | number;
  hint: string;
  icon: ReactNode;
  tone?: KpiTone;
  to?: string;
}) {
  const iconTone =
    tone === 'amber'
      ? 'bg-[#FBF0DC] text-[#945614]'
      : tone === 'rose'
        ? 'bg-[#F9E6E2] text-[#A33927]'
        : tone === 'emerald'
          ? 'bg-[#E7F2EB] text-[#256341]'
          : 'bg-[#F4F0E8] text-[#66625B]';

  const valueTone =
    tone === 'amber'
      ? 'text-[#945614]'
      : tone === 'rose'
        ? 'text-[#A33927]'
        : tone === 'emerald'
          ? 'text-[#256341]'
          : 'text-[#1E2421]';

  const inner = (
    <div className="h-full rounded-2xl border border-[#E6E0D4] bg-white p-5 shadow-2xs transition hover:border-[#C26D3A]/40 hover:shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-[#66625B]">{label}</p>
        <span
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${iconTone}`}
        >
          {icon}
        </span>
      </div>
      <p className={`mt-2.5 text-2xl font-bold tracking-tight tabular-nums ${valueTone}`}>
        {value}
      </p>
      <p className="mt-1 text-xs text-[#7D786F]">{hint}</p>
    </div>
  );

  return to ? (
    <Link to={to} className="block">
      {inner}
    </Link>
  ) : (
    inner
  );
}

export function OverviewSection() {
  const { hasPermission } = useAuth();
  const canReadBilling = hasPermission(PERMISSIONS.BILLS_READ);

  const query = useDashboardSummary();
  const alertsQuery = useStockAlerts();
  const billingSummaryQuery = useBillingSummary();
  const recentBillsQuery = useBills({
    page: 1,
    limit: 4,
    sort: 'createdAt',
    order: 'desc',
  });

  if (query.isPending) {
    return <LoadingBlock label="Loading command dashboard…" />;
  }

  if (query.isError) {
    return (
      <ErrorBanner
        title="Unable to load dashboard summary"
        message={query.error.message}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const { inventoryOverview, lowStockSummary } = query.data;
  const totalLocations =
    inventoryOverview.totalActiveWarehouses + inventoryOverview.totalActiveSites;

  const alertsData = alertsQuery.data;
  const criticalAlerts =
    alertsData?.alerts.filter(
      (a) => a.severity === 'CRITICAL_10_PERCENT' || a.severity === 'OUT_OF_STOCK',
    ) ?? [];
  const allAlerts = alertsData?.alerts ?? [];

  let lowStockCount = 0;
  let outOfStockCount = 0;
  for (const item of lowStockSummary.items) {
    if (isZeroQuantity(item.availableQty)) {
      outOfStockCount += 1;
    } else {
      lowStockCount += 1;
    }
  }

  const billingSummary = canReadBilling ? billingSummaryQuery.data : undefined;
  const recentBills = canReadBilling ? (recentBillsQuery.data?.data ?? []) : [];

  const quickActions = [
    {
      title: 'New POS Bill',
      description: 'Bill items & auto-deduct stock',
      to: '/billing',
      icon: ReceiptIcon,
      cardClass: 'bg-[#1F2D2B] text-white border-[#1F2D2B] hover:bg-[#283B38]',
      iconBg: 'bg-[#C26D3A] text-white',
      descClass: 'text-[#C4CBC8]',
      arrowClass: 'text-[#F2C39A]',
    },
    {
      title: 'Stock In',
      description: 'Receive stock & clear alerts',
      to: '/inventory/operations?tab=in',
      icon: SlidersIcon,
      cardClass:
        'bg-white text-[#1E2421] border-[#E6E0D4] hover:border-[#256341]/50 hover:bg-[#FAF7F2]',
      iconBg: 'bg-[#E7F2EB] text-[#256341]',
      descClass: 'text-[#66625B]',
      arrowClass: 'text-[#66625B]',
    },
    {
      title: 'Stock Out',
      description: 'Issue materials to sites',
      to: '/inventory/operations?tab=out',
      icon: UsageIcon,
      cardClass:
        'bg-white text-[#1E2421] border-[#E6E0D4] hover:border-[#C26D3A]/50 hover:bg-[#FAF7F2]',
      iconBg: 'bg-[#FBF0DC] text-[#945614]',
      descClass: 'text-[#66625B]',
      arrowClass: 'text-[#66625B]',
    },
    {
      title: 'Billing Machines',
      description: 'Printers, scanners & POS',
      to: '/billing/machines',
      icon: PrinterIcon,
      cardClass:
        'bg-white text-[#1E2421] border-[#E6E0D4] hover:border-[#305568]/50 hover:bg-[#FAF7F2]',
      iconBg: 'bg-[#E8EEF2] text-[#305568]',
      descClass: 'text-[#66625B]',
      arrowClass: 'text-[#66625B]',
    },
  ] as const;

  return (
    <section aria-labelledby="overview-heading" className="space-y-6">
      {/* Header row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 id="overview-heading" className="text-2xl font-bold tracking-tight text-[#1E2421]">
            Operations Dashboard
          </h1>
          <p className="mt-1 text-sm text-[#66625B]">
            Live inventory levels, ≤10% critical alerts, billing revenue, and connected machines.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/inventory/materials"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCD5C7] bg-white px-3.5 py-2 text-xs font-semibold text-[#1E2421] transition hover:bg-[#F2EFE9]"
          >
            <BoxIcon className="h-3.5 w-3.5" />
            Materials
          </Link>
          <Link
            to="/billing?tab=bills"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C26D3A] bg-[#C26D3A] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#A85A2D]"
          >
            <ReceiptIcon className="h-3.5 w-3.5" />
            View Invoices
          </Link>
        </div>
      </div>

      {/* Prominent ≤10% Critical Low-Stock Alert Banner */}
      {criticalAlerts.length > 0 ? (
        <div
          role="alert"
          className="rounded-2xl border border-[#E5B8AF] bg-[#FDF1EE] p-4 shadow-xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#B3402E] text-white">
                <AlertIcon className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-bold text-[#7A271A]">
                  {criticalAlerts.length} item{criticalAlerts.length > 1 ? 's' : ''} at ≤10% or out
                  of stock — immediate restock alert
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {criticalAlerts.slice(0, 4).map((alert) => (
                    <span
                      key={alert.materialId}
                      className="inline-flex items-center gap-2 rounded-lg border border-[#E5B8AF] bg-white px-2.5 py-1 text-xs font-medium text-[#7A271A]"
                    >
                      <span>{alert.materialName}</span>
                      <span className="rounded bg-[#F9E6E2] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                        {alert.percentRemaining}% left
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <Link
              to="/inventory/operations?tab=in"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#B3402E] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#963425]"
            >
              Restock Now
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      ) : null}

      {/* 4 Fast Quick-Action Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {quickActions.map((action) => {
          const Icon = action.icon;
          return (
            <Link
              key={action.title}
              to={action.to}
              className={`group flex items-center gap-3.5 rounded-2xl border p-4 shadow-2xs transition ${action.cardClass}`}
            >
              <span
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition group-hover:scale-105 ${action.iconBg}`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{action.title}</p>
                <p className={`mt-0.5 truncate text-xs ${action.descClass}`}>
                  {action.description}
                </p>
              </div>
              <ArrowRightIcon
                className={`h-4 w-4 shrink-0 transition group-hover:translate-x-0.5 ${action.arrowClass}`}
              />
            </Link>
          );
        })}
      </div>

      {/* Unified KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-5">
        <KpiCard
          label="Total Materials"
          value={inventoryOverview.totalActiveMaterials}
          hint="Active catalog items"
          icon={<BoxIcon className="h-4 w-4" />}
          to="/inventory/materials"
        />
        <KpiCard
          label="Locations"
          value={totalLocations}
          hint={`${inventoryOverview.totalActiveWarehouses} WH · ${inventoryOverview.totalActiveSites} sites`}
          icon={<BuildingIcon className="h-4 w-4" />}
          to="/warehouses"
        />
        <KpiCard
          label="≤10% Critical / Out"
          value={criticalAlerts.length || outOfStockCount}
          tone={criticalAlerts.length > 0 || outOfStockCount > 0 ? 'rose' : 'default'}
          hint={`${lowStockCount} below minimum`}
          icon={<AlertIcon className="h-4 w-4" />}
          to="/inventory/operations?tab=in"
        />
        <KpiCard
          label="Billed Sales"
          value={billingSummary ? formatCurrency(billingSummary.totalSalesAmount) : '—'}
          tone="emerald"
          hint={
            billingSummary
              ? `${billingSummary.totalBills} bills · ${formatCurrency(billingSummary.totalCollectedAmount)} paid`
              : 'Open Billing'
          }
          icon={<ReceiptIcon className="h-4 w-4" />}
          to="/billing?tab=bills"
        />
        <KpiCard
          label="Billing Machines"
          value={
            billingSummary
              ? `${billingSummary.connectedMachines}/${billingSummary.totalMachines}`
              : '—'
          }
          hint="Ready / configured"
          icon={<PrinterIcon className="h-4 w-4" />}
          to="/billing/machines"
        />
      </div>

      {/* 2-Column Command Grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Stock Health & Alerts Table */}
        <div className="overflow-hidden rounded-2xl border border-[#E6E0D4] bg-white shadow-2xs lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E0D4] px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-[#1E2421]">
                Stock Health &amp; Restock Alerts
              </h2>
              <p className="text-xs text-[#66625B]">
                Live tracking with automatic alerts when ≤10% of stock remains.
              </p>
            </div>
            <Link
              to="/inventory/materials"
              className="inline-flex items-center gap-1 rounded-lg border border-[#E6E0D4] bg-[#FAF7F2] px-3 py-1.5 text-xs font-medium text-[#1E2421] transition hover:border-[#C26D3A]/40 hover:text-[#A85A2D]"
            >
              All Materials
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </Link>
          </div>

          {allAlerts.length === 0 && lowStockSummary.items.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#E7F2EB] text-[#256341]">
                <CheckCircleIcon className="h-5 w-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-[#1E2421]">All stock levels healthy</p>
              <p className="mt-1 text-xs text-[#66625B]">
                Every material is safely above the 10% critical threshold and reorder level.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#EFECE4] text-left text-sm">
                <thead className="bg-[#FAF7F2] text-xs font-medium text-[#66625B]">
                  <tr>
                    <th className="px-5 py-3">Material</th>
                    <th className="px-4 py-3">Available</th>
                    <th className="px-4 py-3 w-40">Health</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2EFE9]">
                  {(allAlerts.length > 0 ? allAlerts : []).map((alert) => {
                    const isOut = alert.severity === 'OUT_OF_STOCK';
                    const isCrit = alert.severity === 'CRITICAL_10_PERCENT';
                    const barColor = isOut
                      ? 'bg-[#B3402E]'
                      : isCrit
                        ? 'bg-[#C26D3A]'
                        : 'bg-[#D99B26]';
                    return (
                      <tr key={alert.materialId} className="hover:bg-[#FAF7F2]/70">
                        <td className="px-5 py-3.5">
                          <p className="text-sm font-semibold text-[#1E2421]">
                            {alert.materialName}
                          </p>
                          <p className="font-mono text-[11px] text-[#7D786F]">
                            {alert.materialCode}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs font-semibold tabular-nums text-[#1E2421] whitespace-nowrap">
                          {formatQuantity(alert.onHandQty)}{' '}
                          <span className="font-sans font-normal text-[#66625B]">
                            {formatUnitSymbol(alert.unit)}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EFECE4]">
                              <div
                                className={`h-full rounded-full ${barColor}`}
                                style={{
                                  width: `${Math.max(alert.percentRemaining, isOut ? 0 : 4)}%`,
                                }}
                              />
                            </div>
                            <span className="w-10 text-right font-mono text-[11px] font-medium text-[#4B4740]">
                              {alert.percentRemaining}%
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          {isOut ? (
                            <Badge tone="rose">Out (0%)</Badge>
                          ) : isCrit ? (
                            <Badge tone="rose">≤10% Critical</Badge>
                          ) : (
                            <Badge tone="amber">Low Stock</Badge>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Link
                            to="/inventory/operations?tab=in"
                            className="inline-flex items-center rounded-lg border border-[#DCD5C7] bg-white px-3 py-1 text-xs font-medium text-[#1E2421] transition hover:border-[#C26D3A] hover:bg-[#C26D3A] hover:text-white"
                          >
                            Restock
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Recent Bills & POS Snapshot */}
        <div className="flex flex-col rounded-2xl border border-[#E6E0D4] bg-white shadow-2xs lg:col-span-4">
          <div className="flex items-center justify-between border-b border-[#E6E0D4] px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-[#1E2421]">Recent Bills</h2>
              <p className="text-xs text-[#66625B]">Latest POS &amp; site invoices</p>
            </div>
            <Link
              to="/billing?tab=bills"
              className="text-xs font-semibold text-[#C26D3A] hover:text-[#A85A2D]"
            >
              View all
            </Link>
          </div>

          <div className="flex-1 divide-y divide-[#F2EFE9]">
            {recentBills.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-[#7D786F]">
                No bills created yet. Launch POS Billing to start selling.
              </div>
            ) : (
              recentBills.map((bill) => (
                <div
                  key={bill.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-[#FAF7F2]/60"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold text-[#1E2421]">{bill.billNumber}</p>
                      <Badge
                        tone={
                          bill.status === 'PAID'
                            ? 'emerald'
                            : bill.status === 'VOID'
                              ? 'rose'
                              : bill.status === 'DRAFT'
                                ? 'slate'
                                : 'blue'
                        }
                      >
                        {bill.status}
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#5F5B53]">{bill.partyName}</p>
                    <p className="text-[10px] text-[#7D786F]">{formatDate(bill.billDate)}</p>
                  </div>
                  <div className="text-right whitespace-nowrap">
                    <p className="text-sm font-bold text-[#1E2421]">
                      {formatCurrency(bill.grandTotal, bill.currencyCode)}
                    </p>
                    <p className="text-[10px] text-[#7D786F]">
                      {bill.stockDeducted ? 'Stock synced' : bill.billType.replace('_', ' ')}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-[#EFECE4] bg-[#FAF7F2] px-5 py-3">
            <Link
              to="/billing"
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#C26D3A] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#A85A2D]"
            >
              <ReceiptIcon className="h-3.5 w-3.5" />
              Open POS Terminal
            </Link>
          </div>
        </div>
      </div>

      {/* Valuation & Stock Totals by Unit */}
      <div className="rounded-2xl border border-[#E6E0D4] bg-white p-5 shadow-2xs">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:items-center">
          <div className="lg:border-r lg:border-[#E6E0D4] lg:pr-5">
            <p className="text-xs font-medium text-[#66625B]">Total Inventory Valuation</p>
            {inventoryOverview.valuationComplete &&
            inventoryOverview.totalInventoryValue !== null ? (
              <div className="mt-1.5 flex items-baseline gap-2.5">
                <p className="text-2xl font-bold tracking-tight tabular-nums text-[#1E2421]">
                  {formatCurrency(inventoryOverview.totalInventoryValue)}
                </p>
                <Badge tone="emerald">Complete</Badge>
              </div>
            ) : (
              <div className="mt-1.5 flex items-baseline gap-2.5">
                <p className="text-xl font-semibold text-[#1E2421]">Unavailable</p>
                <Badge tone="amber">Incomplete cost</Badge>
              </div>
            )}
          </div>

          <div className="lg:col-span-2">
            <p className="text-xs font-medium text-[#66625B]">
              Stock Totals by Unit (never combined across units)
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {inventoryOverview.stockTotalsByUnit.map((entry) => (
                <div
                  key={entry.unit}
                  className="inline-flex items-baseline gap-1.5 rounded-full border border-[#E6E0D4] bg-[#FAF7F2] px-3.5 py-1"
                >
                  <span className="text-[11px] font-medium text-[#66625B]">
                    {formatUnitLabel(entry.unit)}
                  </span>
                  <span className="font-mono text-xs font-bold tabular-nums text-[#1E2421]">
                    {formatQuantity(entry.totalQuantity)}{' '}
                    <span className="font-sans font-normal text-[#7D786F]">
                      {formatUnitSymbol(entry.unit)}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
