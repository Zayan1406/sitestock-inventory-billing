import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from '../../lib/api-client.js';
import { jsonResponse } from '../../test/render.js';
import {
  fetchMaterialConsumptionReport,
  fetchPurchasesGrnReport,
  fetchReturnsWastageReport,
  fetchSiteStockReport,
  fetchStockMovementsReport,
  fetchStockSummaryReport,
  fetchWarehouseStockReport,
} from './api.js';

const EMPTY_META = { page: 1, limit: 20, total: 0, totalPages: 0 };

describe('reports API client requests', () => {
  it('serializes query parameters cleanly for all 7 report endpoints', async () => {
    const calls: string[] = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      calls.push(url);
      if (url.includes('/reports/stock-summary')) {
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
          meta: EMPTY_META,
        });
      }
      if (url.includes('/reports/warehouse-stock')) {
        return jsonResponse({
          summary: {
            totalWarehouses: 0,
            totalRows: 0,
            totalsByUnit: [],
            totalInventoryValue: '0.00',
            valuationComplete: true,
            unavailableValuationBalanceCount: 0,
          },
          data: [],
          meta: EMPTY_META,
        });
      }
      if (url.includes('/reports/site-stock')) {
        return jsonResponse({
          summary: {
            totalSites: 0,
            totalRows: 0,
            totalsByUnit: [],
            totalInventoryValue: '0.00',
            valuationComplete: true,
            unavailableValuationBalanceCount: 0,
          },
          data: [],
          meta: EMPTY_META,
        });
      }
      if (url.includes('/reports/material-consumption')) {
        return jsonResponse({
          summary: {
            totalRecords: 0,
            totalLines: 0,
            totalsByUnit: [],
            byMaterial: [],
            bySite: [],
          },
          data: [],
          meta: EMPTY_META,
        });
      }
      if (url.includes('/reports/returns-wastage')) {
        return jsonResponse({
          summary: {
            totalReturnRecords: 0,
            totalWastageRecords: 0,
            returnedTotalsByUnit: [],
            wastedTotalsByUnit: [],
            byMaterial: [],
            bySite: [],
          },
          data: [],
          meta: EMPTY_META,
        });
      }
      if (url.includes('/reports/purchases-goods-receipts')) {
        return jsonResponse({
          summary: {
            totalPurchaseOrders: 0,
            totalGoodsReceipts: 0,
            statusCounts: {
              DRAFT: 0,
              ORDERED: 0,
              PARTIALLY_RECEIVED: 0,
              RECEIVED: 0,
              CANCELLED: 0,
            },
            orderedTotalsByUnit: [],
            receivedTotalsByUnit: [],
            remainingTotalsByUnit: [],
            totalsByCurrency: [],
            supplierSummary: [],
          },
          data: [],
          meta: EMPTY_META,
        });
      }
      return jsonResponse({
        summary: {
          totalEntries: 0,
          countsByType: [],
          totalsByTypeAndUnit: [],
          inflowTotalsByUnit: [],
          outflowTotalsByUnit: [],
          transferTotalsByUnit: [],
          returnTotalsByUnit: [],
        },
        data: [],
        meta: EMPTY_META,
      });
    });

    const client = createApiClient('/api/v1', mockFetch as typeof fetch);

    await fetchStockSummaryReport(client, {
      page: 2,
      limit: 15,
      q: '  cement ',
      unit: 'bag',
      includeZeroStock: true,
      sort: 'totalQuantity',
      order: 'desc',
    });
    await fetchWarehouseStockReport(client, {
      page: 1,
      limit: 15,
      warehouseId: '11111111-1111-4111-8111-111111111111',
      includeZeroStock: false,
    });
    await fetchSiteStockReport(client, {
      page: 1,
      limit: 15,
      siteId: '22222222-2222-4222-8222-222222222222',
    });
    await fetchMaterialConsumptionReport(client, {
      page: 1,
      limit: 15,
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
    });
    await fetchReturnsWastageReport(client, {
      page: 1,
      limit: 15,
      warehouseId: '11111111-1111-4111-8111-111111111111',
      fromDate: '2026-12-01',
    });
    await fetchPurchasesGrnReport(client, {
      page: 1,
      limit: 15,
      status: 'PARTIALLY_RECEIVED',
      supplierId: '33333333-3333-4333-8333-333333333333',
    });
    await fetchStockMovementsReport(client, {
      page: 1,
      limit: 20,
      activityType: 'TRANSFER',
      siteId: '22222222-2222-4222-8222-222222222222',
      order: 'asc',
    });

    expect(calls[0]).toContain('/api/v1/reports/stock-summary?');
    expect(calls[0]).toContain('q=cement');
    expect(calls[0]).toContain('unit=bag');
    expect(calls[0]).toContain('includeZeroStock=true');
    expect(calls[0]).toContain('sort=totalQuantity');
    expect(calls[0]).toContain('page=2');

    expect(calls[1]).toContain('warehouseId=11111111-1111-4111-8111-111111111111');
    expect(calls[1]).not.toContain('includeZeroStock=');

    expect(calls[2]).toContain('siteId=22222222-2222-4222-8222-222222222222');
    expect(calls[3]).toContain('fromDate=2026-12-01');
    expect(calls[3]).toContain('toDate=2026-12-31');
    expect(calls[4]).toContain('/api/v1/reports/returns-wastage?');
    expect(calls[5]).toContain('status=PARTIALLY_RECEIVED');
    expect(calls[6]).toContain('activityType=TRANSFER');
    expect(calls[6]).not.toContain('warehouseId=');
  });
});
