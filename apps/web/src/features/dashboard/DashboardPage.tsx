import { Link } from 'react-router';
import {
  BarChartIcon,
  ClipboardCheckIcon,
  FlameIcon,
  PrinterIcon,
  ReceiptIcon,
  SwapIcon,
  TagIcon,
  UndoIcon,
  UsageIcon,
  WarehouseIcon,
} from '../../components/Icons.js';
import { OverviewSection } from './components/OverviewSection.js';

const QUICK_LINKS = [
  { label: 'POS Billing', to: '/billing', icon: ReceiptIcon },
  { label: 'Invoices & Bills', to: '/billing?tab=bills', icon: ReceiptIcon },
  { label: 'Billing Machines', to: '/billing/machines', icon: PrinterIcon },
  { label: 'Warehouses', to: '/warehouses', icon: WarehouseIcon },
  { label: 'Stock Transfers', to: '/inventory/transfers', icon: SwapIcon },
  { label: 'Goods Receiving', to: '/goods-receipts', icon: ClipboardCheckIcon },
  { label: 'Material Categories', to: '/inventory/categories', icon: TagIcon },
  { label: 'Consumption', to: '/inventory/consumption', icon: UsageIcon },
  { label: 'Returns', to: '/inventory/returns', icon: UndoIcon },
  { label: 'Wastage', to: '/inventory/wastage', icon: FlameIcon },
  { label: 'Reports', to: '/reports', icon: BarChartIcon },
] as const;

export function DashboardPage() {
  return (
    <div className="space-y-8">
      <OverviewSection />

      <section aria-labelledby="quick-links-heading" className="pt-2">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h2 id="quick-links-heading" className="text-sm font-semibold text-[#1E2421]">
            Quick Links
          </h2>
          <p className="text-xs text-[#66625B]">Jump straight to other workspaces</p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {QUICK_LINKS.map(({ label, to, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="inline-flex items-center gap-2 rounded-2xl border border-[#E6E0D4] bg-[#FFFFFF] px-3.5 py-2 text-sm font-medium text-[#1E2421] shadow-2xs transition hover:border-[#C26D3A]/40 hover:bg-[#FAF7F2] hover:text-[#A85A2D]"
            >
              <Icon className="h-4 w-4 shrink-0 text-[#66625B]" />
              <span>{label}</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
