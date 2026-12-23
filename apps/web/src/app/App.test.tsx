import { describe, expect, it, vi, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppRoutes } from './App.js';
import { buildMockAuthSession, jsonResponse, renderWithProviders } from '../test/render.js';

const mockStoreStatus = {
  storageMode: 'in-memory',
  persistent: false,
  demoDataLoaded: true,
  initializedAt: '2026-12-22T09:00:00.000Z',
  notice: 'Demo in-memory data store.',
  collections: {
    materialCategories: 0,
    materials: 0,
    suppliers: 0,
    warehouses: 0,
    sites: 0,
    stockBalances: 0,
    stockMovements: 0,
    stockTransfers: 0,
    purchaseOrders: 0,
    goodsReceipts: 0,
    materialConsumptions: 0,
    materialReturns: 0,
    materialWastages: 0,
    bills: 0,
    billingMachines: 0,
    printJobs: 0,
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App navigation, route rendering, and states', () => {
  it('renders sidebar navigation, demo banner, and navigates to Categories empty state', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) return jsonResponse(buildMockAuthSession('ADMIN'));
        if (url.includes('/system/store-status')) return jsonResponse(mockStoreStatus);
        if (url.includes('/dashboard/summary')) {
          return jsonResponse({
            inventoryOverview: {
              totalActiveMaterials: 0,
              totalActiveSuppliers: 0,
              totalActiveWarehouses: 0,
              totalActiveSites: 0,
              trackedStockBalances: 0,
              stockTotalsByUnit: [],
              totalInventoryValue: '0.00',
              valuationComplete: true,
            },
            lowStockSummary: { totalLowStockMaterials: 0, items: [] },
          });
        }
        return jsonResponse({
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
        });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { initialEntries: ['/'] });

    expect(await screen.findByText(/Demo Mode — In-memory data/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Materials' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Stock History' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sites' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Orders' })).toBeInTheDocument();

    await user.click(await screen.findByRole('link', { name: /Material Categories/i }));
    expect(await screen.findByText('No material categories created yet')).toBeInTheDocument();
  });

  it('shows error banner when backend API fails on Categories page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) return jsonResponse(buildMockAuthSession('ADMIN'));
        if (url.includes('/system/store-status')) return jsonResponse(mockStoreStatus);
        return jsonResponse(
          { error: { code: 'INTERNAL_ERROR', message: 'Database unavailable' } },
          500,
        );
      }),
    );

    renderWithProviders(<AppRoutes />, { initialEntries: ['/inventory/categories'] });

    await waitFor(() => {
      expect(screen.getByText('Unable to load material categories')).toBeInTheDocument();
    });
    expect(screen.getByText('Database unavailable')).toBeInTheDocument();
  });
});
