import { describe, expect, it, vi, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppRoutes } from '../../app/App.js';
import { buildMockAuthSession, jsonResponse, renderWithProviders } from '../../test/render.js';
import { ReportsPage } from './ReportsPage.js';

const IDS = {
  cat: '11111111-1111-4111-8111-111111111111',
  mat1: '22222222-2222-4222-8222-222222222221',
  mat2: '22222222-2222-4222-8222-222222222222',
  wh1: '33333333-3333-4333-8333-333333333331',
  site1: '44444444-4444-4444-8444-444444444441',
  sup1: '55555555-5555-4555-8555-555555555551',
  po1: '66666666-6666-4666-8666-666666666661',
  poItem1: '77777777-7777-4777-8777-777777777771',
};

const EMPTY_PAGE = { page: 1, limit: 100, total: 0, totalPages: 0 };

function createLookupMock(handler: (url: string) => Response | undefined) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('/auth/me')) {
      return jsonResponse(buildMockAuthSession('ADMIN'));
    }
    const custom = handler(url);
    if (custom) return custom;

    if (url.includes('/system/store-status')) {
      return jsonResponse({
        storageMode: 'in-memory',
        persistent: false,
        demoDataLoaded: true,
        initializedAt: '2026-12-22T00:00:00.000Z',
        notice: 'Demo in-memory data store.',
        collections: {
          materialCategories: 1,
          materials: 2,
          suppliers: 1,
          warehouses: 1,
          sites: 1,
          stockBalances: 2,
          stockMovements: 2,
          stockTransfers: 1,
          purchaseOrders: 1,
          goodsReceipts: 1,
          materialConsumptions: 1,
          materialReturns: 1,
          materialWastages: 1,
          bills: 0,
          billingMachines: 0,
          printJobs: 0,
        },
      });
    }
    if (url.includes('/categories')) {
      return jsonResponse({
        data: [
          {
            id: IDS.cat,
            name: 'Civil Materials',
            isActive: true,
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        meta: { ...EMPTY_PAGE, total: 1, totalPages: 1 },
      });
    }
    if (url.includes('/materials')) {
      return jsonResponse({
        data: [
          {
            id: IDS.mat1,
            materialCode: 'MAT-CEM-001',
            name: 'OPC 53 Cement',
            categoryId: IDS.cat,
            unit: 'bag',
            isActive: true,
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        meta: { ...EMPTY_PAGE, total: 1, totalPages: 1 },
      });
    }
    if (url.includes('/warehouses')) {
      return jsonResponse({
        data: [
          {
            id: IDS.wh1,
            warehouseCode: 'WH-CTR',
            name: 'Central Yard',
            address: 'Plot 1',
            isActive: true,
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        meta: { ...EMPTY_PAGE, total: 1, totalPages: 1 },
      });
    }
    if (url.includes('/sites')) {
      return jsonResponse({
        data: [
          {
            id: IDS.site1,
            siteCode: 'SITE-MTR',
            name: 'Metro Tower',
            address: 'Plot 2',
            status: 'ACTIVE',
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        meta: { ...EMPTY_PAGE, total: 1, totalPages: 1 },
      });
    }
    if (url.includes('/suppliers')) {
      return jsonResponse({
        data: [
          {
            id: IDS.sup1,
            supplierCode: 'SUP-01',
            name: 'Apex Supply',
            phone: '+91-90000-00001',
            isActive: true,
            createdAt: '2026-12-01T00:00:00.000Z',
            updatedAt: '2026-12-01T00:00:00.000Z',
          },
        ],
        meta: { ...EMPTY_PAGE, total: 1, totalPages: 1 },
      });
    }
    return jsonResponse({ data: [], meta: EMPTY_PAGE });
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Reports navigation, rendering, filters, pagination, and states', () => {
  it('navigates from sidebar to Reports and renders all 7 report tabs with exact formatting', async () => {
    const user = userEvent.setup();
    const mockFetch = createLookupMock((url) => {
      if (url.includes('/reports/stock-summary')) {
        return jsonResponse({
          summary: {
            totalMaterials: 2,
            trackedStockBalances: 2,
            totalsByUnit: [{ unit: 'bag', totalQuantity: '1250.2500' }],
            totalInventoryValue: null,
            valuationComplete: false,
            unavailableValuationBalanceCount: 1,
          },
          data: [
            {
              materialId: IDS.mat1,
              materialCode: 'MAT-CEM-001',
              materialName: 'OPC 53 Cement',
              categoryId: IDS.cat,
              categoryName: 'Civil Materials',
              unit: 'bag',
              isActive: true,
              totalQuantity: '1250.2500',
              locationCount: 2,
              weightedAvgUnitCost: null,
              inventoryValue: null,
              valuationComplete: false,
              isLowStock: true,
            },
          ],
          meta: { page: 1, limit: 15, total: 1, totalPages: 1 },
        });
      }
      if (url.includes('/reports/warehouse-stock')) {
        return jsonResponse({
          summary: {
            totalWarehouses: 1,
            totalRows: 1,
            totalsByUnit: [{ unit: 'bag', totalQuantity: '850.0000' }],
            totalInventoryValue: '340000.00',
            valuationComplete: true,
            unavailableValuationBalanceCount: 0,
          },
          data: [
            {
              warehouseId: IDS.wh1,
              warehouseCode: 'WH-CTR',
              warehouseName: 'Central Yard',
              isActive: true,
              materialId: IDS.mat1,
              materialCode: 'MAT-CEM-001',
              materialName: 'OPC 53 Cement',
              categoryName: 'Civil Materials',
              unit: 'bag',
              onHandQty: '850.0000',
              avgUnitCost: '385.9510',
              inventoryValue: '340000.00',
              valuationAvailable: true,
              updatedAt: '2026-12-22T10:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 15, total: 1, totalPages: 1 },
        });
      }
      if (url.includes('/reports/site-stock')) {
        return jsonResponse({
          summary: {
            totalSites: 1,
            totalRows: 1,
            totalsByUnit: [{ unit: 'bag', totalQuantity: '400.2500' }],
            totalInventoryValue: null,
            valuationComplete: false,
            unavailableValuationBalanceCount: 1,
          },
          data: [
            {
              siteId: IDS.site1,
              siteCode: 'SITE-MTR',
              siteName: 'Metro Tower',
              status: 'ACTIVE',
              materialId: IDS.mat1,
              materialCode: 'MAT-CEM-001',
              materialName: 'OPC 53 Cement',
              categoryName: 'Civil Materials',
              unit: 'bag',
              onHandQty: '400.2500',
              avgUnitCost: '0.0000',
              inventoryValue: null,
              valuationAvailable: false,
              updatedAt: '2026-12-22T10:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 15, total: 1, totalPages: 1 },
        });
      }
      if (url.includes('/reports/material-consumption')) {
        return jsonResponse({
          summary: {
            totalRecords: 1,
            totalLines: 1,
            totalsByUnit: [{ unit: 'bag', totalQuantity: '45.5000' }],
            byMaterial: [],
            bySite: [],
          },
          data: [
            {
              siteId: IDS.site1,
              siteCode: 'SITE-MTR',
              siteName: 'Metro Tower',
              materialId: IDS.mat1,
              materialCode: 'MAT-CEM-001',
              materialName: 'OPC 53 Cement',
              unit: 'bag',
              totalConsumedQuantity: '45.5000',
              recordCount: 1,
              firstConsumptionDate: '2026-12-10',
              lastConsumptionDate: '2026-12-10',
            },
          ],
          meta: { page: 1, limit: 15, total: 1, totalPages: 1 },
        });
      }
      if (url.includes('/reports/returns-wastage')) {
        return jsonResponse({
          summary: {
            totalReturnRecords: 1,
            totalWastageRecords: 1,
            returnedTotalsByUnit: [{ unit: 'bag', totalQuantity: '6.2500' }],
            wastedTotalsByUnit: [{ unit: 'bag', totalQuantity: '2.5000' }],
            byMaterial: [],
            bySite: [],
          },
          data: [
            {
              siteId: IDS.site1,
              siteCode: 'SITE-MTR',
              siteName: 'Metro Tower',
              materialId: IDS.mat1,
              materialCode: 'MAT-CEM-001',
              materialName: 'OPC 53 Cement',
              unit: 'bag',
              returnedQuantity: '6.2500',
              wastedQuantity: '2.5000',
              totalQuantity: '8.7500',
              returnRecordCount: 1,
              wastageRecordCount: 1,
            },
          ],
          meta: { page: 1, limit: 15, total: 1, totalPages: 1 },
        });
      }
      if (url.includes('/reports/purchases-goods-receipts')) {
        return jsonResponse({
          summary: {
            totalPurchaseOrders: 1,
            totalGoodsReceipts: 1,
            statusCounts: {
              DRAFT: 0,
              ORDERED: 0,
              PARTIALLY_RECEIVED: 1,
              RECEIVED: 0,
              CANCELLED: 0,
            },
            orderedTotalsByUnit: [{ unit: 'bag', totalQuantity: '100.0000' }],
            receivedTotalsByUnit: [{ unit: 'bag', totalQuantity: '40.0000' }],
            remainingTotalsByUnit: [{ unit: 'bag', totalQuantity: '60.0000' }],
            totalsByCurrency: [
              {
                currencyCode: 'INR',
                totalOrderedValue: '40000.00',
                totalReceivedValue: '16000.00',
              },
            ],
            supplierSummary: [
              {
                supplierId: IDS.sup1,
                supplierCode: 'SUP-01',
                supplierName: 'Apex Supply',
                purchaseOrderCount: 1,
                goodsReceiptCount: 1,
                orderedTotalsByUnit: [{ unit: 'bag', totalQuantity: '100.0000' }],
                receivedTotalsByUnit: [{ unit: 'bag', totalQuantity: '40.0000' }],
                remainingTotalsByUnit: [{ unit: 'bag', totalQuantity: '60.0000' }],
                totalsByCurrency: [
                  {
                    currencyCode: 'INR',
                    totalOrderedValue: '40000.00',
                    totalReceivedValue: '16000.00',
                  },
                ],
              },
            ],
          },
          data: [
            {
              purchaseOrderId: IDS.po1,
              poNumber: 'PO-000001',
              supplierId: IDS.sup1,
              supplierCode: 'SUP-01',
              supplierName: 'Apex Supply',
              destinationLocationType: 'WAREHOUSE',
              destinationLocationId: IDS.wh1,
              destinationCode: 'WH-CTR',
              destinationName: 'Central Yard',
              orderDate: '2026-12-01',
              status: 'PARTIALLY_RECEIVED',
              currencyCode: 'INR',
              subtotal: '40000.00',
              receivedValue: '16000.00',
              goodsReceiptCount: 1,
              orderedTotalsByUnit: [{ unit: 'bag', totalQuantity: '100.0000' }],
              receivedTotalsByUnit: [{ unit: 'bag', totalQuantity: '40.0000' }],
              remainingTotalsByUnit: [{ unit: 'bag', totalQuantity: '60.0000' }],
              items: [
                {
                  purchaseOrderItemId: IDS.poItem1,
                  materialId: IDS.mat1,
                  materialCode: 'MAT-CEM-001',
                  materialName: 'OPC 53 Cement',
                  unit: 'bag',
                  orderedQuantity: '100.0000',
                  receivedQuantity: '40.0000',
                  remainingQuantity: '60.0000',
                  unitCost: '400.0000',
                  lineTotal: '40000.00',
                },
              ],
            },
          ],
          meta: { page: 1, limit: 15, total: 1, totalPages: 1 },
        });
      }
      if (url.includes('/reports/stock-movements')) {
        return jsonResponse({
          summary: {
            totalEntries: 1,
            countsByType: [{ activityType: 'TRANSFER', count: 1 }],
            totalsByTypeAndUnit: [
              {
                activityType: 'TRANSFER',
                unit: 'bag',
                totalQuantity: '25.5000',
                entryCount: 1,
              },
            ],
            inflowTotalsByUnit: [],
            outflowTotalsByUnit: [],
            transferTotalsByUnit: [{ unit: 'bag', totalQuantity: '25.5000' }],
            returnTotalsByUnit: [],
          },
          data: [
            {
              id: 'TRF:1',
              timestamp: '2026-12-12T08:30:00.000Z',
              activityDate: '2026-12-12',
              activityType: 'TRANSFER',
              referenceType: 'TRANSFER',
              referenceId: 'trf-1',
              referenceNumber: 'TRF-000001',
              materialId: IDS.mat1,
              materialCode: 'MAT-CEM-001',
              materialName: 'OPC 53 Cement',
              unit: 'bag',
              quantity: '25.5000',
              sourceLocation: {
                locationType: 'WAREHOUSE',
                locationId: IDS.wh1,
                locationCode: 'WH-CTR',
                locationName: 'Central Yard',
              },
              destinationLocation: {
                locationType: 'SITE',
                locationId: IDS.site1,
                locationCode: 'SITE-MTR',
                locationName: 'Metro Tower',
              },
              reason: 'Site dispatch',
              note: '',
            },
          ],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        });
      }
      return undefined;
    });
    vi.stubGlobal('fetch', mockFetch);

    renderWithProviders(<AppRoutes />, { initialEntries: ['/'] });

    await user.click(await screen.findByRole('link', { name: 'Reports' }));

    // 1. Stock Summary: exact decimal formatting & explicit Unavailable valuation
    expect(await screen.findByText('MAT-CEM-001')).toBeInTheDocument();
    expect(screen.getAllByText('1,250.25 bag').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('1 balance missing unit cost')).toBeInTheDocument();
    expect(screen.getByText('Low Stock')).toBeInTheDocument();

    // 2. Warehouse Stock (also regression-checks exact scale-4 unit cost without truncation)
    await user.click(screen.getByRole('tab', { name: 'Warehouse Stock' }));
    expect((await screen.findAllByText('₹340,000.00')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('₹385.951')).toBeInTheDocument();

    // 3. Site Stock (missing valuation)
    await user.click(screen.getByRole('tab', { name: 'Site Stock' }));
    expect((await screen.findAllByText('400.25 bag')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Unavailable').length).toBeGreaterThanOrEqual(1);

    // 4. Material Consumption
    await user.click(screen.getByRole('tab', { name: 'Material Consumption' }));
    expect((await screen.findAllByText('45.5 bag')).length).toBeGreaterThanOrEqual(1);

    // 5. Returns & Wastage
    await user.click(screen.getByRole('tab', { name: 'Returns & Wastage' }));
    expect((await screen.findAllByText('6.25 bag')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('2.5 bag').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('8.75 bag')).toBeInTheDocument();

    // 6. Purchase & Goods Receipts
    await user.click(screen.getByRole('tab', { name: 'Purchase & Goods Receipts' }));
    expect(await screen.findByText('PO-000001')).toBeInTheDocument();
    expect(screen.getByText('1 GRN')).toBeInTheDocument();
    expect(screen.getByText('Supplier-wise Summary')).toBeInTheDocument();

    // 7. Stock Movements (deduplicated transfer shown once)
    await user.click(screen.getByRole('tab', { name: 'Stock Movements' }));
    expect(await screen.findByText('TRF-000001')).toBeInTheDocument();
    expect(screen.getAllByText('TRF-000001')).toHaveLength(1);
    expect(screen.getByText(/combined into single business entries/i)).toBeInTheDocument();
  });

  it('preserves active filters across pagination and resets cleanly', async () => {
    const user = userEvent.setup();
    const movementUrls: string[] = [];

    const mockFetch = createLookupMock((url) => {
      if (url.includes('/reports/stock-movements')) {
        movementUrls.push(url);
        const page = url.includes('page=2') ? 2 : 1;
        return jsonResponse({
          summary: {
            totalEntries: 25,
            countsByType: [{ activityType: 'STOCK_IN', count: 25 }],
            totalsByTypeAndUnit: [
              { activityType: 'STOCK_IN', unit: 'bag', totalQuantity: '100.0000', entryCount: 25 },
            ],
            inflowTotalsByUnit: [{ unit: 'bag', totalQuantity: '100.0000' }],
            outflowTotalsByUnit: [],
            transferTotalsByUnit: [],
            returnTotalsByUnit: [],
          },
          data: [
            {
              id: `MOV:${page}`,
              timestamp: '2026-12-10T08:00:00.000Z',
              activityDate: '2026-12-10',
              activityType: 'STOCK_IN',
              referenceType: 'MANUAL',
              referenceId: `ref-${page}`,
              referenceNumber: `REF-${page}`,
              materialId: IDS.mat1,
              materialCode: 'MAT-CEM-001',
              materialName: 'OPC 53 Cement',
              unit: 'bag',
              quantity: '4.0000',
              sourceLocation: null,
              destinationLocation: {
                locationType: 'WAREHOUSE',
                locationId: IDS.wh1,
                locationCode: 'WH-CTR',
                locationName: 'Central Yard',
              },
              reason: 'Receipt',
              note: '',
            },
          ],
          meta: { page, limit: 20, total: 25, totalPages: 2 },
        });
      }
      return undefined;
    });
    vi.stubGlobal('fetch', mockFetch);

    renderWithProviders(<ReportsPage />, {
      initialEntries: ['/reports?tab=stock-movements'],
      withAuth: true,
    });
    expect(await screen.findByText('REF-1')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Movement Type'), 'STOCK_IN');
    await user.click(screen.getByRole('button', { name: 'Next' }));

    expect(await screen.findByText('REF-2')).toBeInTheDocument();
    const lastUrl = movementUrls[movementUrls.length - 1] ?? '';
    expect(lastUrl).toContain('activityType=STOCK_IN');
    expect(lastUrl).toContain('page=2');

    await user.click(screen.getByRole('button', { name: 'Reset Filters' }));
    await waitFor(() => {
      const resetUrl = movementUrls[movementUrls.length - 1] ?? '';
      expect(resetUrl).toContain('page=1');
      expect(resetUrl).not.toContain('activityType=');
    });
  });

  it('handles error state with retry and empty state cleanly', async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    const mockFetch = createLookupMock((url) => {
      if (url.includes('/reports/stock-summary')) {
        if (shouldFail) {
          shouldFail = false;
          return jsonResponse(
            { error: { code: 'INTERNAL_ERROR', message: 'Report service temporarily failed' } },
            500,
          );
        }
        return jsonResponse({
          summary: {
            totalMaterials: 0,
            trackedStockBalances: 0,
            totalsByUnit: [],
            totalInventoryValue: '0.00',
            valuationComplete: true,
            unavailableValuationBalanceCount: 0,
          },
          data: [],
          meta: { page: 1, limit: 15, total: 0, totalPages: 0 },
        });
      }
      return undefined;
    });
    vi.stubGlobal('fetch', mockFetch);

    renderWithProviders(<ReportsPage />, { initialEntries: ['/reports'], withAuth: true });

    expect(await screen.findByRole('alert')).toHaveTextContent('Report service temporarily failed');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No matching stock records')).toBeInTheDocument();
  });
});
