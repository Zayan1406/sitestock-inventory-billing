import type { ReactNode } from 'react';
import { Link } from 'react-router';
import {
  AlertIcon,
  ArrowRightIcon,
  BoxIcon,
  BuildingIcon,
  CheckCircleIcon,
  PlusIcon,
  UsageIcon,
} from '../../../components/Icons.js';
import { ErrorBanner, LoadingBlock } from '../../../components/ui.js';
import {
  formatCurrency,
  formatQuantity,
  formatUnitLabel,
  formatUnitSymbol,
} from '../../../lib/format.js';
import { useDashboardSummary } from '../api.js';

function isZeroQuantity(qty: string): boolean {
  return qty === '0.0000' || /^0+(\.0+)?$/.test(qty.trim());
}

type KpiTone = 'default' | 'amber' | 'rose';

function KpiCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
}: {
  label: string;
  value: number;
  hint: string;
  icon: ReactNode;
  tone?: KpiTone;
}) {
  const cardTone =
    tone === 'amber'
      ? 'border-[#E6E0D4] bg-[#FFFFFF]'
      : tone === 'rose'
        ? 'border-[#E6E0D4] bg-[#FFFFFF]'
        : 'border-[#E6E0D4] bg-[#FFFFFF]';

  const iconTone =
    tone === 'amber'
      ? 'bg-[#FBF0DC] text-[#945614]'
      : tone === 'rose'
        ? 'bg-[#F9E6E2] text-[#A33927]'
        : 'bg-[#F4F0E8] text-[#66625B]';

  const valueTone =
    tone === 'amber'
      ? value > 0
        ? 'text-[#945614]'
        : 'text-[#1E2421]'
      : tone === 'rose'
        ? value > 0
          ? 'text-[#A33927]'
          : 'text-[#1E2421]'
        : 'text-[#1E2421]';

  return (
    <div className={`rounded-2xl border p-5 shadow-2xs ${cardTone}`}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-[#66625B]">{label}</p>
        <span
          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconTone}`}
        >
          {icon}
        </span>
      </div>
      <p className={`mt-3 text-3xl font-semibold tracking-tight tabular-nums ${valueTone}`}>
        {value}
      </p>
      <p className="mt-1.5 text-xs text-[#66625B]">{hint}</p>
    </div>
  );
}

const QUICK_ACTIONS = [
  {
    title: 'Add New Material',
    description: 'Save a new item in your catalog',
    to: '/inventory/materials',
    icon: PlusIcon,
    iconBg: 'bg-[#C26D3A] text-white',
    accentBorder: 'hover:border-[#C26D3A]/60 border-l-[#C26D3A]',
  },
  {
    title: 'Stock In',
    description: 'Record new stock received',
    to: '/inventory/operations?tab=in',
    icon: BoxIcon,
    iconBg: 'bg-[#E7F2EB] text-[#256341]',
    accentBorder: 'hover:border-[#256341]/40 border-l-[#256341]',
  },
  {
    title: 'Stock Out',
    description: 'Record stock issued or used',
    to: '/inventory/operations?tab=out',
    icon: UsageIcon,
    iconBg: 'bg-[#FBF0DC] text-[#945614]',
    accentBorder: 'hover:border-[#945614]/40 border-l-[#C26D3A]/70',
  },
] as const;

export function OverviewSection() {
  const query = useDashboardSummary();

  if (query.isPending) {
    return <LoadingBlock label="Loading inventory overview…" />;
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

  let lowStockCount = 0;
  let outOfStockCount = 0;
  for (const item of lowStockSummary.items) {
    if (isZeroQuantity(item.availableQty)) {
      outOfStockCount += 1;
    } else {
      lowStockCount += 1;
    }
  }

  return (
    <section aria-labelledby="overview-heading" className="space-y-6">
      <div>
        <h1 id="overview-heading" className="text-2xl font-semibold tracking-tight text-[#1E2421]">
          Dashboard
        </h1>
        <p className="mt-1 text-sm text-[#66625B]">
          Everything you need to track your materials and restock on time.
        </p>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {QUICK_ACTIONS.map(({ title, description, to, icon: Icon, iconBg, accentBorder }) => (
          <Link
            key={title}
            to={to}
            className={`group flex items-center gap-4 rounded-2xl border border-[#E6E0D4] border-l-4 bg-[#FFFFFF] p-5 shadow-2xs transition hover:bg-[#FAF7F2] ${accentBorder}`}
          >
            <span
              className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl transition group-hover:scale-[1.03] ${iconBg}`}
            >
              <Icon className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-base font-semibold text-[#1E2421]">{title}</p>
              <p className="mt-0.5 text-sm text-[#66625B]">{description}</p>
            </div>
            <ArrowRightIcon className="h-4 w-4 shrink-0 text-[#66625B] transition group-hover:translate-x-0.5 group-hover:text-[#A85A2D]" />
          </Link>
        ))}
      </div>

      {/* 4 KPI StatCards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Total Materials"
          value={inventoryOverview.totalActiveMaterials}
          hint="Active items in your catalog"
          icon={<BoxIcon className="h-4 w-4" />}
        />
        <KpiCard
          label="Locations"
          value={totalLocations}
          hint={`${inventoryOverview.totalActiveWarehouses} warehouses · ${inventoryOverview.totalActiveSites} sites`}
          icon={<BuildingIcon className="h-4 w-4" />}
        />
        <KpiCard
          label="Low Stock"
          value={lowStockCount}
          tone="amber"
          hint="Items running low"
          icon={<AlertIcon className="h-4 w-4" />}
        />
        <KpiCard
          label="Out of Stock"
          value={outOfStockCount}
          tone="rose"
          hint="Items that need restocking"
          icon={<AlertIcon className="h-4 w-4" />}
        />
      </div>

      {/* Main Focal Card: Materials Running Low */}
      <div className="overflow-hidden rounded-2xl border border-[#E6E0D4] bg-[#FFFFFF] shadow-2xs">
        <div className="flex flex-col gap-3 border-b border-[#E6E0D4] px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-[#1E2421]">Materials Running Low</h2>
            <p className="mt-0.5 text-sm text-[#66625B]">
              Items at or below their minimum stock level.
            </p>
          </div>
          <Link
            to="/inventory/materials"
            className="inline-flex items-center gap-1.5 self-start rounded-xl border border-[#E6E0D4] bg-[#FAF7F2] px-4 py-2 text-sm font-medium text-[#1E2421] transition hover:border-[#C26D3A]/40 hover:bg-[#F3EDE3] hover:text-[#A85A2D] sm:self-auto"
          >
            <span>View All Materials</span>
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>

        {lowStockSummary.items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#E7F2EB] text-[#256341]">
              <CheckCircleIcon className="h-6 w-6" />
            </span>
            <p className="mt-3 text-base font-semibold text-[#1E2421]">All materials are healthy</p>
            <p className="mt-1 text-sm text-[#66625B]">
              Every active material is currently above its minimum stock level.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-[#E6E0D4] text-left text-sm">
              <thead className="bg-[#FAF7F2] text-sm font-medium text-[#66625B]">
                <tr>
                  <th className="px-6 py-3.5">Material Name</th>
                  <th className="px-6 py-3.5">Available</th>
                  <th className="px-6 py-3.5">Minimum</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E0D4] bg-[#FFFFFF]">
                {lowStockSummary.items.map((item) => {
                  const isOut = isZeroQuantity(item.availableQty);
                  return (
                    <tr key={item.materialId} className="transition hover:bg-[#FAF7F2]/70">
                      <td className="px-6 py-4">
                        <p className="font-medium text-[#1E2421]">{item.materialName}</p>
                        <p className="mt-0.5 font-mono text-xs text-[#66625B]">
                          {item.materialCode}
                        </p>
                      </td>
                      <td className="px-6 py-4 font-mono text-sm font-medium tabular-nums text-[#1E2421]">
                        {formatQuantity(item.availableQty)}{' '}
                        <span className="font-sans font-normal text-[#66625B]">
                          {formatUnitSymbol(item.unit)}
                        </span>
                      </td>
                      <td className="px-6 py-4 font-mono text-sm tabular-nums text-[#66625B]">
                        {formatQuantity(item.reorderLevel)}{' '}
                        <span className="font-sans">{formatUnitSymbol(item.unit)}</span>
                      </td>
                      <td className="px-6 py-4">
                        {isOut ? (
                          <span className="inline-flex items-center rounded-full bg-[#F9E6E2] px-3 py-1 text-xs font-medium text-[#A33927]">
                            Out of Stock
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-[#FBF0DC] px-3 py-1 text-xs font-medium text-[#945614]">
                            Low Stock
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <Link
                          to="/inventory/operations?tab=in"
                          className="inline-flex items-center justify-center rounded-xl border border-[#E6E0D4] bg-[#FFFFFF] px-3.5 py-1.5 text-xs font-medium text-[#1E2421] transition hover:border-[#C26D3A] hover:bg-[#C26D3A] hover:text-white"
                        >
                          Stock In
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

      {/* Compact Secondary Card: Stock Value & Unit Totals */}
      <div className="rounded-2xl border border-[#E6E0D4] bg-[#FFFFFF] p-6 shadow-2xs">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-center">
          <div className="lg:border-r lg:border-[#E6E0D4] lg:pr-6">
            <p className="text-sm font-medium text-[#66625B]">Total Inventory Valuation</p>
            {inventoryOverview.valuationComplete &&
            inventoryOverview.totalInventoryValue !== null ? (
              <>
                <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-[#1E2421]">
                  {formatCurrency(inventoryOverview.totalInventoryValue)}
                </p>
                <span className="mt-2 inline-flex items-center rounded-full bg-[#E7F2EB] px-2.5 py-0.5 text-xs font-medium text-[#256341]">
                  Complete cost data
                </span>
              </>
            ) : (
              <>
                <p className="mt-2 text-xl font-semibold text-[#1E2421]">Unavailable</p>
                <span className="mt-2 inline-flex items-center rounded-full bg-[#FBF0DC] px-2.5 py-0.5 text-xs font-medium text-[#945614]">
                  Incomplete cost data
                </span>
                <p className="mt-1.5 text-xs text-[#66625B]">
                  Some positive stock balances are missing unit cost data.
                </p>
              </>
            )}
          </div>

          <div className="lg:col-span-2">
            <p className="text-sm font-medium text-[#66625B]">Stock Totals by Unit</p>
            <p className="mt-0.5 text-xs text-[#66625B]">
              Grouped separately by measurement unit and never combined across units.
            </p>

            {inventoryOverview.stockTotalsByUnit.length === 0 ? (
              <p className="mt-3 text-sm text-[#66625B]">No stock balances recorded yet.</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2.5">
                {inventoryOverview.stockTotalsByUnit.map((entry) => (
                  <div
                    key={entry.unit}
                    className="inline-flex items-baseline gap-2 rounded-full border border-[#E6E0D4] bg-[#FAF7F2] px-4 py-1.5"
                  >
                    <span className="text-xs font-medium text-[#66625B]">
                      {formatUnitLabel(entry.unit)}
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-[#1E2421]">
                      {formatQuantity(entry.totalQuantity)}{' '}
                      <span className="font-sans text-xs font-normal text-[#66625B]">
                        {formatUnitSymbol(entry.unit)}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
