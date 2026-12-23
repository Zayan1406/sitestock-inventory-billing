import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { PERMISSIONS } from '@inventory/shared';
import { createQueryClient } from '../lib/query-client.js';
import { LoadingBlock } from '../components/ui.js';
import { RouteErrorBoundary } from '../components/RouteErrorBoundary.js';
import { AuthProvider } from '../features/auth/AuthProvider.js';
import { LoginPage } from '../features/auth/LoginPage.js';
import { RequireAuth, RequirePermission } from '../features/auth/RouteGuards.js';
import { AppShell } from './AppShell.js';

const DashboardPage = lazy(() =>
  import('../features/dashboard/DashboardPage.js').then((m) => ({ default: m.DashboardPage })),
);
const CategoriesPage = lazy(() =>
  import('../features/categories/CategoriesPage.js').then((m) => ({ default: m.CategoriesPage })),
);
const MaterialsPage = lazy(() =>
  import('../features/materials/MaterialsPage.js').then((m) => ({ default: m.MaterialsPage })),
);
const SuppliersPage = lazy(() =>
  import('../features/suppliers/SuppliersPage.js').then((m) => ({ default: m.SuppliersPage })),
);
const WarehousesPage = lazy(() =>
  import('../features/warehouses/WarehousesPage.js').then((m) => ({ default: m.WarehousesPage })),
);
const SitesPage = lazy(() =>
  import('../features/sites/SitesPage.js').then((m) => ({ default: m.SitesPage })),
);
const PurchaseOrdersPage = lazy(() =>
  import('../features/purchase-orders/PurchaseOrdersPage.js').then((m) => ({
    default: m.PurchaseOrdersPage,
  })),
);
const PurchaseOrderDetailPage = lazy(() =>
  import('../features/purchase-orders/PurchaseOrderDetailPage.js').then((m) => ({
    default: m.PurchaseOrderDetailPage,
  })),
);
const GoodsReceiptsPage = lazy(() =>
  import('../features/goods-receipts/GoodsReceiptsPage.js').then((m) => ({
    default: m.GoodsReceiptsPage,
  })),
);
const StockOperationsPage = lazy(() =>
  import('../features/inventory/StockOperationsPage.js').then((m) => ({
    default: m.StockOperationsPage,
  })),
);
const StockTransfersPage = lazy(() =>
  import('../features/inventory/StockTransfersPage.js').then((m) => ({
    default: m.StockTransfersPage,
  })),
);
const StockMovementsPage = lazy(() =>
  import('../features/inventory/StockMovementsPage.js').then((m) => ({
    default: m.StockMovementsPage,
  })),
);
const ConsumptionsPage = lazy(() =>
  import('../features/consumptions/ConsumptionsPage.js').then((m) => ({
    default: m.ConsumptionsPage,
  })),
);
const ReturnsPage = lazy(() =>
  import('../features/returns/ReturnsPage.js').then((m) => ({ default: m.ReturnsPage })),
);
const WastagesPage = lazy(() =>
  import('../features/wastages/WastagesPage.js').then((m) => ({ default: m.WastagesPage })),
);
const UsageSummarySection = lazy(() =>
  import('../features/dashboard/components/UsageSummarySection.js').then((m) => ({
    default: m.UsageSummarySection,
  })),
);
const RecentActivitySection = lazy(() =>
  import('../features/dashboard/components/RecentActivitySection.js').then((m) => ({
    default: m.RecentActivitySection,
  })),
);
const ReportsPage = lazy(() =>
  import('../features/reports/ReportsPage.js').then((m) => ({ default: m.ReportsPage })),
);
const UsersPage = lazy(() =>
  import('../features/users/UsersPage.js').then((m) => ({ default: m.UsersPage })),
);
const BillingPage = lazy(() =>
  import('../features/billing/BillingPage.js').then((m) => ({ default: m.BillingPage })),
);

const queryClient = createQueryClient();

const SITE_SCOPE_DENIED_MESSAGE =
  'Construction site records are restricted because per-user site assignments are not yet configured for your role.';

function ProtectedLayout() {
  const location = useLocation();
  return (
    <RequireAuth>
      <AppShell>
        <RouteErrorBoundary resetKey={location.pathname}>
          <Suspense fallback={<LoadingBlock label="Loading page…" />}>
            <Routes>
              <Route
                path="/"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.DASHBOARD_READ, PERMISSIONS.SCOPE_ALL_SITES]}
                    deniedMessage="The full overview dashboard requires cross-site access. Use the sidebar to open your permitted workspace."
                  >
                    <DashboardPage />
                  </RequirePermission>
                }
              />
              <Route path="/inventory" element={<Navigate to="/inventory/materials" replace />} />
              <Route
                path="/inventory/materials"
                element={
                  <RequirePermission permissions={[PERMISSIONS.MATERIALS_READ]}>
                    <MaterialsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/inventory/categories"
                element={
                  <RequirePermission permissions={[PERMISSIONS.MATERIALS_READ]}>
                    <CategoriesPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/inventory/operations"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.STOCK_READ, PERMISSIONS.WAREHOUSES_READ]}
                  >
                    <StockOperationsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/inventory/transfers"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.STOCK_READ, PERMISSIONS.WAREHOUSES_READ]}
                    allowSupervisorWithPermissions={[PERMISSIONS.STOCK_READ]}
                  >
                    <StockTransfersPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/inventory/consumption"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.STOCK_READ, PERMISSIONS.SCOPE_ALL_SITES]}
                    allowSupervisorWithPermissions={[PERMISSIONS.STOCK_READ]}
                    deniedMessage={SITE_SCOPE_DENIED_MESSAGE}
                  >
                    <ConsumptionsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/inventory/returns"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.STOCK_READ, PERMISSIONS.SCOPE_ALL_SITES]}
                    allowSupervisorWithPermissions={[PERMISSIONS.STOCK_READ]}
                    deniedMessage={SITE_SCOPE_DENIED_MESSAGE}
                  >
                    <ReturnsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/inventory/wastage"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.STOCK_READ, PERMISSIONS.SCOPE_ALL_SITES]}
                    allowSupervisorWithPermissions={[PERMISSIONS.STOCK_READ]}
                    deniedMessage={SITE_SCOPE_DENIED_MESSAGE}
                  >
                    <WastagesPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/inventory/movements"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.STOCK_READ, PERMISSIONS.WAREHOUSES_READ]}
                    allowSupervisorWithPermissions={[PERMISSIONS.STOCK_READ]}
                  >
                    <StockMovementsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/suppliers"
                element={
                  <RequirePermission permissions={[PERMISSIONS.VENDORS_READ]}>
                    <SuppliersPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/warehouses"
                element={
                  <RequirePermission permissions={[PERMISSIONS.WAREHOUSES_READ]}>
                    <WarehousesPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/sites"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.SITES_READ, PERMISSIONS.SCOPE_ALL_SITES]}
                    allowSupervisorWithPermissions={[PERMISSIONS.SITES_READ]}
                    deniedMessage={SITE_SCOPE_DENIED_MESSAGE}
                  >
                    <SitesPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/purchases"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.PO_READ, PERMISSIONS.WAREHOUSES_READ]}
                  >
                    <PurchaseOrdersPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/purchases/:id"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.PO_READ, PERMISSIONS.WAREHOUSES_READ]}
                  >
                    <PurchaseOrderDetailPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/goods-receipts"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.GRN_READ, PERMISSIONS.WAREHOUSES_READ]}
                  >
                    <GoodsReceiptsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/usage"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.DASHBOARD_READ, PERMISSIONS.SCOPE_ALL_SITES]}
                    deniedMessage={SITE_SCOPE_DENIED_MESSAGE}
                  >
                    <UsageSummarySection limit={10} />
                  </RequirePermission>
                }
              />
              <Route
                path="/activity"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.DASHBOARD_READ, PERMISSIONS.WAREHOUSES_READ]}
                  >
                    <RecentActivitySection defaultLimit={20} />
                  </RequirePermission>
                }
              />
              <Route
                path="/reports"
                element={
                  <RequirePermission
                    permissions={[PERMISSIONS.REPORTS_READ, PERMISSIONS.WAREHOUSES_READ]}
                  >
                    <ReportsPage />
                  </RequirePermission>
                }
              />
              <Route
                path="/billing"
                element={
                  <RequirePermission permissions={[PERMISSIONS.BILLS_READ]}>
                    <BillingPage defaultTab="pos" />
                  </RequirePermission>
                }
              />
              <Route
                path="/billing/invoices"
                element={
                  <RequirePermission permissions={[PERMISSIONS.BILLS_READ]}>
                    <BillingPage defaultTab="bills" />
                  </RequirePermission>
                }
              />
              <Route
                path="/billing/machines"
                element={
                  <RequirePermission permissions={[PERMISSIONS.BILLS_READ]}>
                    <BillingPage defaultTab="machines" />
                  </RequirePermission>
                }
              />
              <Route
                path="/admin/users"
                element={
                  <RequirePermission
                    allowedRoles={['ADMIN']}
                    permissions={[PERMISSIONS.USERS_READ]}
                    deniedMessage="User management is restricted to system administrators."
                  >
                    <UsersPage />
                  </RequirePermission>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </RouteErrorBoundary>
      </AppShell>
    </RequireAuth>
  );
}

export function AppRoutes() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/*" element={<ProtectedLayout />} />
      </Routes>
    </AuthProvider>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
