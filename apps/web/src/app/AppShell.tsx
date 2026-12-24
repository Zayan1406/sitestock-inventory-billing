import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { PERMISSIONS, type PermissionKey, type UserRole } from '@inventory/shared';
import {
  AlertIcon,
  ArrowRightIcon,
  BarChartIcon,
  BellIcon,
  BoxIcon,
  BuildingIcon,
  CartIcon,
  CloseIcon,
  DashboardIcon,
  FlameIcon,
  LedgerIcon,
  LogOutIcon,
  MenuIcon,
  PrinterIcon,
  ReceiptIcon,
  RefreshIcon,
  ShieldIcon,
  SlidersIcon,
  SwapIcon,
  UndoIcon,
  UsageIcon,
  UsersIcon,
  WarehouseIcon,
} from '../components/Icons.js';
import { DemoModeBanner, FeedbackBanner } from '../components/ui.js';
import { ROLE_LABELS, useAuth } from '../features/auth/AuthProvider.js';
import { dashboardKeys, useStoreStatus } from '../features/dashboard/api.js';
import { categoryKeys } from '../features/categories/api.js';
import { materialKeys } from '../features/materials/api.js';
import { supplierKeys } from '../features/suppliers/api.js';
import { warehouseKeys } from '../features/warehouses/api.js';
import { siteKeys } from '../features/sites/api.js';
import { purchaseOrderKeys } from '../features/purchase-orders/api.js';
import { goodsReceiptKeys } from '../features/goods-receipts/api.js';
import { inventoryKeys, useStockAlerts } from '../features/inventory/api.js';
import { consumptionKeys } from '../features/consumptions/api.js';
import { returnKeys } from '../features/returns/api.js';
import { wastageKeys } from '../features/wastages/api.js';
import { reportKeys } from '../features/reports/api.js';
import { userKeys } from '../features/users/api.js';
import { billingKeys } from '../features/billing/api.js';

interface NavItem {
  to: string;
  label: string;
  icon: (props: { className?: string }) => ReactNode;
  requiredPermissions: readonly PermissionKey[];
  allowSupervisorWithPermissions?: readonly PermissionKey[];
  supervisorOnly?: boolean;
  allowedRoles?: readonly UserRole[];
  badge?: string;
}

interface NavSection {
  id: string;
  label: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    id: 'daily-tasks',
    label: 'Daily Tasks',
    items: [
      {
        to: '/',
        label: 'Home',
        icon: (p) => <DashboardIcon {...p} />,
        requiredPermissions: [PERMISSIONS.DASHBOARD_READ, PERMISSIONS.SCOPE_ALL_SITES],
      },
      {
        to: '/inventory/operations?tab=in',
        label: 'Stock In',
        icon: (p) => <SlidersIcon {...p} />,
        requiredPermissions: [PERMISSIONS.STOCK_READ, PERMISSIONS.WAREHOUSES_READ],
      },
      {
        to: '/inventory/operations?tab=out',
        label: 'Stock Out',
        icon: (p) => <SwapIcon {...p} />,
        requiredPermissions: [PERMISSIONS.STOCK_READ, PERMISSIONS.WAREHOUSES_READ],
      },
      {
        to: '/inventory/materials',
        label: 'Materials',
        icon: (p) => <BoxIcon {...p} />,
        requiredPermissions: [PERMISSIONS.MATERIALS_READ],
      },
      {
        to: '/inventory/movements',
        label: 'Stock History',
        icon: (p) => <LedgerIcon {...p} />,
        requiredPermissions: [PERMISSIONS.STOCK_READ, PERMISSIONS.WAREHOUSES_READ],
        allowSupervisorWithPermissions: [PERMISSIONS.STOCK_READ],
      },
    ],
  },
  {
    id: 'billing',
    label: 'Billing & POS',
    items: [
      {
        to: '/billing',
        label: 'POS Billing',
        icon: (p) => <ReceiptIcon {...p} />,
        requiredPermissions: [PERMISSIONS.BILLS_READ],
        allowSupervisorWithPermissions: [PERMISSIONS.BILLS_READ],
      },
      {
        to: '/billing/machines',
        label: 'Billing Machines',
        icon: (p) => <PrinterIcon {...p} />,
        requiredPermissions: [PERMISSIONS.BILLS_READ],
        allowSupervisorWithPermissions: [PERMISSIONS.BILLS_READ],
      },
    ],
  },
  {
    id: 'sites-orders',
    label: 'Sites & Orders',
    items: [
      {
        to: '/sites',
        label: 'Sites',
        icon: (p) => <BuildingIcon {...p} />,
        requiredPermissions: [PERMISSIONS.SITES_READ, PERMISSIONS.SCOPE_ALL_SITES],
        allowSupervisorWithPermissions: [PERMISSIONS.SITES_READ],
      },
      {
        to: '/purchases',
        label: 'Orders',
        icon: (p) => <CartIcon {...p} />,
        requiredPermissions: [PERMISSIONS.PO_READ, PERMISSIONS.WAREHOUSES_READ],
      },
      {
        to: '/suppliers',
        label: 'Suppliers',
        icon: (p) => <UsersIcon {...p} />,
        requiredPermissions: [PERMISSIONS.VENDORS_READ],
      },
      {
        to: '/warehouses',
        label: 'Warehouses',
        icon: (p) => <WarehouseIcon {...p} />,
        requiredPermissions: [PERMISSIONS.WAREHOUSES_READ],
      },
      {
        to: '/inventory/consumption',
        label: 'Material Consumption',
        icon: (p) => <UsageIcon {...p} />,
        requiredPermissions: [PERMISSIONS.STOCK_READ, PERMISSIONS.SCOPE_ALL_SITES],
        allowSupervisorWithPermissions: [PERMISSIONS.STOCK_READ],
        supervisorOnly: true,
      },
      {
        to: '/inventory/returns',
        label: 'Material Returns',
        icon: (p) => <UndoIcon {...p} />,
        requiredPermissions: [PERMISSIONS.STOCK_READ, PERMISSIONS.SCOPE_ALL_SITES],
        allowSupervisorWithPermissions: [PERMISSIONS.STOCK_READ],
        supervisorOnly: true,
      },
      {
        to: '/inventory/wastage',
        label: 'Material Wastage',
        icon: (p) => <FlameIcon {...p} />,
        requiredPermissions: [PERMISSIONS.STOCK_READ, PERMISSIONS.SCOPE_ALL_SITES],
        allowSupervisorWithPermissions: [PERMISSIONS.STOCK_READ],
        supervisorOnly: true,
      },
      {
        to: '/inventory/transfers',
        label: 'Stock Transfers',
        icon: (p) => <SwapIcon {...p} />,
        requiredPermissions: [PERMISSIONS.STOCK_READ, PERMISSIONS.WAREHOUSES_READ],
        allowSupervisorWithPermissions: [PERMISSIONS.STOCK_READ],
        supervisorOnly: true,
      },
    ],
  },
  {
    id: 'more',
    label: 'More',
    items: [
      {
        to: '/reports',
        label: 'Reports',
        icon: (p) => <BarChartIcon {...p} />,
        requiredPermissions: [PERMISSIONS.REPORTS_READ, PERMISSIONS.WAREHOUSES_READ],
      },
      {
        to: '/admin/users',
        label: 'Users',
        icon: (p) => <ShieldIcon {...p} />,
        requiredPermissions: [PERMISSIONS.USERS_READ],
        allowedRoles: ['ADMIN'],
      },
    ],
  },
];

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  '/': { title: 'Home', subtitle: 'Today’s inventory summary and quick stock actions' },
  '/inventory/materials': {
    title: 'Materials Catalog',
    subtitle: 'Manage construction materials, units, and reorder levels',
  },
  '/inventory/categories': {
    title: 'Material Categories',
    subtitle: 'Organize materials into clean inventory groups',
  },
  '/inventory/operations': {
    title: 'Stock Operations',
    subtitle: 'Record Stock In, Stock Out, and controlled adjustments',
  },
  '/inventory/transfers': {
    title: 'Stock Transfers',
    subtitle: 'Move materials between warehouses and construction sites',
  },
  '/inventory/consumption': {
    title: 'Material Consumption',
    subtitle: 'Track materials used on active construction sites',
  },
  '/inventory/returns': {
    title: 'Material Returns',
    subtitle: 'Return unused site materials back to warehouse stock',
  },
  '/inventory/wastage': {
    title: 'Material Wastage',
    subtitle: 'Log damaged, expired, or lost materials',
  },
  '/inventory/movements': {
    title: 'Stock History',
    subtitle: 'Read-only ledger of every inventory movement',
  },
  '/suppliers': {
    title: 'Suppliers',
    subtitle: 'Vendor contacts and material supply records',
  },
  '/warehouses': {
    title: 'Warehouses',
    subtitle: 'Storage locations and current warehouse status',
  },
  '/sites': {
    title: 'Construction Sites',
    subtitle: 'Active job sites and assigned supervisors',
  },
  '/purchases': {
    title: 'Orders',
    subtitle: 'Track purchase orders from draft to delivery',
  },
  '/goods-receipts': {
    title: 'Goods Receiving (GRN)',
    subtitle: 'Confirm supplier deliveries into warehouse stock',
  },
  '/usage': {
    title: 'Material Usage Summary',
    subtitle: 'Review consumption trends across sites and materials',
  },
  '/activity': {
    title: 'Inventory Activity History',
    subtitle: 'Recent operational events across your workspace',
  },
  '/reports': {
    title: 'Reports',
    subtitle: 'Exportable stock, movement, and valuation summaries',
  },
  '/billing': {
    title: 'Billing & POS',
    subtitle: 'Create GST invoices, accept payments, and sync inventory automatically',
  },
  '/billing/invoices': {
    title: 'Invoices & Bills',
    subtitle: 'Manage invoices, payments, imports, and CSV exports',
  },
  '/billing/machines': {
    title: 'Billing Machines',
    subtitle: 'Connect any thermal printer, POS terminal, barcode scanner, or webhook bridge',
  },
  '/admin/users': {
    title: 'Users',
    subtitle: 'Manage team access, roles, and site assignments',
  },
};

function isNavItemActive(to: string, pathname: string, search: string): boolean {
  const [targetPath, targetQuery] = to.split('?');
  if (targetQuery) {
    if (pathname !== targetPath) {
      return false;
    }
    const targetParams = new URLSearchParams(targetQuery);
    const currentParams = new URLSearchParams(search);
    const currentTab = currentParams.get('tab');
    const targetTab = targetParams.get('tab');
    if (targetPath === '/inventory/operations' && targetTab) {
      if (!currentTab) {
        return targetTab === 'in';
      }
      return currentTab === targetTab;
    }
    for (const [key, value] of targetParams.entries()) {
      if (currentParams.get(key) !== value) {
        return false;
      }
    }
    return true;
  }

  if (to === '/' || to === '/billing') {
    return pathname === to;
  }
  return pathname === to || pathname.startsWith(`${to}/`);
}

export function AppShell({ children }: { children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, logout, hasAllPermissions, hasRole } = useAuth();
  const alertsQuery = useStockAlerts(Boolean(user));
  const alertList = alertsQuery.data?.alerts ?? [];
  const criticalAlertCount =
    (alertsQuery.data?.counts.outOfStock ?? 0) + (alertsQuery.data?.counts.criticalTenPercent ?? 0);

  const isFetchingDashboard = useIsFetching({ queryKey: dashboardKeys.all }) > 0;
  const isFetchingCategories = useIsFetching({ queryKey: categoryKeys.all }) > 0;
  const isFetchingMaterials = useIsFetching({ queryKey: materialKeys.all }) > 0;
  const isFetchingSuppliers = useIsFetching({ queryKey: supplierKeys.all }) > 0;
  const isFetchingWarehouses = useIsFetching({ queryKey: warehouseKeys.all }) > 0;
  const isFetchingSites = useIsFetching({ queryKey: siteKeys.all }) > 0;
  const isFetchingPos = useIsFetching({ queryKey: purchaseOrderKeys.all }) > 0;
  const isFetchingGrns = useIsFetching({ queryKey: goodsReceiptKeys.all }) > 0;
  const isFetchingInventory = useIsFetching({ queryKey: inventoryKeys.all }) > 0;
  const isFetchingConsumptions = useIsFetching({ queryKey: consumptionKeys.all }) > 0;
  const isFetchingReturns = useIsFetching({ queryKey: returnKeys.all }) > 0;
  const isFetchingWastages = useIsFetching({ queryKey: wastageKeys.all }) > 0;
  const isFetchingReports = useIsFetching({ queryKey: reportKeys.all }) > 0;
  const isFetchingUsers = useIsFetching({ queryKey: userKeys.all }) > 0;
  const isFetchingBilling = useIsFetching({ queryKey: billingKeys.all }) > 0;
  const isFetching =
    isFetchingDashboard ||
    isFetchingCategories ||
    isFetchingMaterials ||
    isFetchingSuppliers ||
    isFetchingWarehouses ||
    isFetchingSites ||
    isFetchingPos ||
    isFetchingGrns ||
    isFetchingInventory ||
    isFetchingConsumptions ||
    isFetchingReturns ||
    isFetchingWastages ||
    isFetchingReports ||
    isFetchingUsers ||
    isFetchingBilling;
  const storeStatus = useStoreStatus();

  const visibleSections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => {
      if (item.supervisorOnly && user?.role !== 'SITE_SUPERVISOR') {
        return false;
      }
      const passesSupervisorScope = Boolean(
        item.allowSupervisorWithPermissions &&
        hasRole(['SITE_SUPERVISOR']) &&
        hasAllPermissions(item.allowSupervisorWithPermissions),
      );
      if (passesSupervisorScope) {
        return true;
      }
      return (
        hasAllPermissions(item.requiredPermissions) &&
        (!item.allowedRoles || hasRole(item.allowedRoles))
      );
    }),
  })).filter((section) => section.items.length > 0);

  const meta =
    PAGE_TITLES[location.pathname] ??
    (location.pathname.startsWith('/purchases/')
      ? {
          title: 'Order Details',
          subtitle: 'Line items, delivery status, and receiving progress',
        }
      : {
          title: 'Home',
          subtitle: 'Today’s inventory summary and quick stock actions',
        });

  function handleRefresh() {
    void queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
    void queryClient.invalidateQueries({ queryKey: dashboardKeys.storeStatus() });
    void queryClient.invalidateQueries({ queryKey: categoryKeys.all });
    void queryClient.invalidateQueries({ queryKey: materialKeys.all });
    void queryClient.invalidateQueries({ queryKey: supplierKeys.all });
    void queryClient.invalidateQueries({ queryKey: warehouseKeys.all });
    void queryClient.invalidateQueries({ queryKey: siteKeys.all });
    void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all });
    void queryClient.invalidateQueries({ queryKey: goodsReceiptKeys.all });
    void queryClient.invalidateQueries({ queryKey: inventoryKeys.all });
    void queryClient.invalidateQueries({ queryKey: consumptionKeys.all });
    void queryClient.invalidateQueries({ queryKey: returnKeys.all });
    void queryClient.invalidateQueries({ queryKey: wastageKeys.all });
    void queryClient.invalidateQueries({ queryKey: reportKeys.all });
    void queryClient.invalidateQueries({ queryKey: userKeys.all });
    void queryClient.invalidateQueries({ queryKey: billingKeys.all });
  }

  async function handleLogout() {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    setLogoutError(null);
    const result = await logout();
    if (result.serverError) {
      setLogoutError(result.serverError);
    }
    setIsLoggingOut(false);
    navigate('/login', { replace: true });
  }

  return (
    <div className="flex min-h-screen bg-[#F5F2EC] text-[#1F2D2B]">
      {/* Mobile overlay */}
      {sidebarOpen ? (
        <div
          className="fixed inset-0 z-30 bg-[#1F2D2B]/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[#1F2D2B] text-[#F7F4EE] transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Primary navigation"
      >
        <div className="flex h-16 items-center justify-between border-b border-[#2E423F] px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2E524B] ring-1 ring-[#D98245]/60">
              <span className="text-xs font-bold tracking-tight text-[#F7F4EE]">SS</span>
            </div>
            <div className="leading-tight">
              <p className="text-sm font-semibold text-[#F7F4EE]">SiteStock</p>
              <p className="text-[11px] text-[#8FA19D]">Inventory Manager</p>
            </div>
          </div>
          <button
            type="button"
            className="rounded-lg p-1 text-[#8FA19D] hover:bg-[#283B38] hover:text-[#F7F4EE] lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {visibleSections.map((section) => (
            <div key={section.id} className="space-y-1">
              <p className="px-3 pb-1 text-xs font-medium text-[#8FA19D]">{section.label}</p>
              {section.items.map((item) => {
                const active = isNavItemActive(item.to, location.pathname, location.search);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setSidebarOpen(false)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center justify-between rounded-lg border-l-2 px-3 py-2 text-sm font-medium transition ${
                      active
                        ? 'border-[#D98245] bg-[#2E524B] text-[#F7F4EE]'
                        : 'border-transparent text-[#C4CBC8] hover:bg-[#283B38] hover:text-[#F7F4EE]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      {item.icon({
                        className: `h-4 w-4 shrink-0 ${active ? 'text-[#F2C39A]' : 'text-[#8FA19D]'}`,
                      })}
                      <span>{item.label}</span>
                    </span>
                    {item.badge ? (
                      <span className="rounded bg-[#283B38] px-1.5 py-0.5 text-[10px] font-medium text-[#C4CBC8]">
                        {item.badge}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="space-y-3 border-t border-[#2E423F] px-4 py-4 text-xs">
          {user ? (
            <div className="rounded-lg bg-[#283B38] p-3">
              <p className="truncate font-semibold text-[#F7F4EE]">{user.name}</p>
              <p className="truncate text-[11px] text-[#8FA19D]">{user.email}</p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center rounded bg-[#2E524B] px-2 py-0.5 text-[10px] font-medium text-[#F2C39A]">
                  {ROLE_LABELS[user.role]}
                </span>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  disabled={isLoggingOut}
                  className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[#C4CBC8] transition hover:bg-[#1F2D2B] hover:text-[#F7F4EE] disabled:opacity-60"
                >
                  <LogOutIcon className="h-3.5 w-3.5" />
                  <span>{isLoggingOut ? 'Signing out…' : 'Sign out'}</span>
                </button>
              </div>
              {user.role === 'SITE_SUPERVISOR' ? (
                <p className="mt-2 border-t border-[#2E423F] pt-2 text-[11px] text-[#C4CBC8]">
                  {user.assignedSiteIds.length === 0
                    ? 'No construction sites assigned'
                    : user.assignedSiteIds.length === 1
                      ? '1 assigned construction site'
                      : `${user.assignedSiteIds.length} assigned construction sites`}
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="px-1 text-[#8FA19D]">
            <p className="font-medium text-[#C4CBC8]">Demo Environment</p>
            <p className="mt-0.5">Backend in-memory data store. Resets on API restart.</p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#E6E0D4] bg-[#FBF9F5]/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="rounded-lg p-1.5 text-[#5C6B67] hover:bg-[#ECE7DC] lg:hidden"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <MenuIcon className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold text-[#1F2D2B] sm:text-lg">
                {meta.title}
              </h1>
              <p className="hidden truncate text-xs text-[#6B7572] sm:block">{meta.subtitle}</p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {storeStatus.data ? (
              <span className="hidden items-center rounded-full border border-[#E2DBCE] bg-[#F3EFE6] px-2.5 py-1 text-xs font-medium text-[#5C5346] sm:inline-flex">
                Demo Mode — In-memory data
              </span>
            ) : null}

            {/* Live ≤10% Low-Stock Alert Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setAlertsOpen((prev) => !prev)}
                aria-label="Stock alerts"
                aria-expanded={alertsOpen}
                className="relative inline-flex items-center justify-center rounded-lg border border-[#E2DBCE] bg-white p-1.5 text-[#34423F] shadow-xs transition hover:bg-[#F5F2EC]"
              >
                <BellIcon className="h-4 w-4" />
                {alertList.length > 0 ? (
                  <span
                    className={`absolute -right-1.5 -top-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${
                      criticalAlertCount > 0 ? 'bg-[#B3402E]' : 'bg-[#945614]'
                    }`}
                  >
                    {alertList.length}
                  </span>
                ) : null}
              </button>

              {alertsOpen ? (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setAlertsOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="fixed right-4 top-16 z-40 w-[340px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#E6E0D4] bg-white shadow-[0_16px_40px_-12px_rgba(30,36,33,0.22)] sm:absolute sm:right-0 sm:top-11">
                    <div className="flex items-center justify-between border-b border-[#EFECE4] bg-[#FAF7F2] px-4 py-3">
                      <div>
                        <p className="text-xs font-bold text-[#1E2421]">
                          Stock Alerts (≤10% Trigger)
                        </p>
                        <p className="text-[10px] text-[#66625B]">
                          {criticalAlertCount} critical/out · {alertList.length} total alerts
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAlertsOpen(false)}
                        aria-label="Close alerts"
                        className="rounded p-0.5 text-[#7D786F] hover:bg-[#EFECE4] hover:text-[#1E2421]"
                      >
                        <CloseIcon className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="max-h-80 divide-y divide-[#F2EFE9] overflow-y-auto">
                      {alertList.length === 0 ? (
                        <p className="px-4 py-6 text-center text-xs text-[#66625B]">
                          No low-stock or ≤10% critical alerts right now.
                        </p>
                      ) : (
                        alertList.map((alert) => {
                          const isOut = alert.severity === 'OUT_OF_STOCK';
                          const isCrit = alert.severity === 'CRITICAL_10_PERCENT';
                          return (
                            <div key={alert.materialId} className="px-4 py-3 text-xs">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2">
                                  <AlertIcon
                                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                      isOut || isCrit ? 'text-[#B3402E]' : 'text-[#945614]'
                                    }`}
                                  />
                                  <div>
                                    <p className="font-semibold text-[#1E2421]">
                                      {alert.materialName}
                                    </p>
                                    <p className="mt-0.5 text-[11px] text-[#5F5B53]">
                                      {alert.percentRemaining}% left · {alert.materialCode}
                                    </p>
                                  </div>
                                </div>
                                <Link
                                  to="/inventory/operations?tab=in"
                                  onClick={() => setAlertsOpen(false)}
                                  className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-[#FDF6F1] px-2 py-1 text-[10px] font-semibold text-[#A85A2D] hover:bg-[#C26D3A] hover:text-white"
                                >
                                  Restock
                                  <ArrowRightIcon className="h-2.5 w-2.5" />
                                </Link>
                              </div>
                              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                                <div
                                  className={`h-full rounded-full ${
                                    isOut || isCrit ? 'bg-[#B3402E]' : 'bg-[#D99B26]'
                                  }`}
                                  style={{
                                    width: `${Math.max(alert.percentRemaining, isOut ? 0 : 4)}%`,
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </>
              ) : null}
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DBCE] bg-white px-3 py-1.5 text-xs font-medium text-[#34423F] shadow-xs transition hover:bg-[#F5F2EC] disabled:opacity-60"
            >
              <RefreshIcon className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              <span>{isFetching ? 'Refreshing…' : 'Refresh'}</span>
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => void handleLogout()}
                disabled={isLoggingOut}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2DBCE] bg-white px-3 py-1.5 text-xs font-medium text-[#34423F] shadow-xs transition hover:bg-[#F5F2EC] disabled:opacity-60 sm:hidden"
                aria-label="Sign out"
              >
                <LogOutIcon className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {logoutError ? (
            <div className="mb-4">
              <FeedbackBanner
                tone="error"
                message={logoutError}
                onDismiss={() => setLogoutError(null)}
              />
            </div>
          ) : null}
          {storeStatus.data && !storeStatus.data.persistent ? (
            <DemoModeBanner notice={storeStatus.data.notice} />
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
