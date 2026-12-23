import { describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { parseApiEnv } from '../../config/env.js';
import { createDataStore, type DataStore } from '../../store/index.js';
import { attachTestAuth } from '../../test/auth-test-helper.js';

async function createTestApp(loadDemoData = false) {
  const store = createDataStore();
  const app = await buildApp(
    parseApiEnv({ NODE_ENV: 'test', LOAD_DEMO_DATA: loadDemoData ? 'true' : 'false' }),
    { store },
  );
  attachTestAuth(app, store, 'ADMIN');
  return { app, store };
}

async function seedDashboardScenario(app: Awaited<ReturnType<typeof buildApp>>, store: DataStore) {
  const cat = store.materialCategories.create({ name: 'Civil', isActive: true });
  const cement = store.materials.create({
    materialCode: 'MAT-DB-CEM',
    name: 'OPC 53 Cement',
    categoryId: cat.id,
    unit: 'bag',
    reorderLevel: '100.0000',
    isActive: true,
  });
  const rebar = store.materials.create({
    materialCode: 'MAT-DB-STL',
    name: 'TMT Rebar 12mm',
    categoryId: cat.id,
    unit: 'metric_tonne',
    reorderLevel: '5.0000',
    isActive: true,
  });
  const inactiveMaterial = store.materials.create({
    materialCode: 'MAT-DB-OFF',
    name: 'Inactive Material',
    categoryId: cat.id,
    unit: 'bag',
    reorderLevel: '50.0000',
    isActive: false,
  });
  const supplier = store.suppliers.create({
    supplierCode: 'SUP-DB-1',
    name: 'Apex Supply',
    phone: '+91-98000-40001',
    isActive: true,
  });
  store.suppliers.create({
    supplierCode: 'SUP-DB-OFF',
    name: 'Inactive Vendor',
    phone: '+91-98000-40002',
    isActive: false,
  });
  const wh = store.warehouses.create({
    warehouseCode: 'WH-DB-1',
    name: 'Main Yard',
    address: 'Plot 1',
    city: 'Pune',
    isActive: true,
  });
  store.warehouses.create({
    warehouseCode: 'WH-DB-OFF',
    name: 'Closed Yard',
    address: 'Plot 2',
    isActive: false,
  });
  const site1 = store.sites.create({
    siteCode: 'SITE-DB-1',
    name: 'Tower A',
    address: 'Sector 1',
    city: 'Pune',
    status: 'ACTIVE',
  });
  store.sites.create({
    siteCode: 'SITE-DB-HOLD',
    name: 'Paused Site',
    address: 'Sector 2',
    status: 'ON_HOLD',
  });

  // Stock in: 60.5 bags @ 400.0000 (= 24200.00) -> low stock (<= 100.0000)
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/stock-in',
    headers: { 'idempotency-key': 'db-in-cem' },
    payload: {
      materialId: cement.id,
      locationType: 'WAREHOUSE',
      locationId: wh.id,
      quantity: '60.5',
      unitCost: '400',
      reason: 'Initial cement',
    },
  });
  // Stock in: 10.25 MT @ 58000.0000 (= 594500.00) -> healthy (> 5.0000)
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/stock-in',
    headers: { 'idempotency-key': 'db-in-stl' },
    payload: {
      materialId: rebar.id,
      locationType: 'WAREHOUSE',
      locationId: wh.id,
      quantity: '10.25',
      unitCost: '58000',
      reason: 'Initial rebar',
    },
  });

  // Transfer 30.25 bags WH -> Site1 (paired TRANSFER_OUT + TRANSFER_IN)
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/transfers',
    headers: { 'idempotency-key': 'db-trf-1' },
    payload: {
      materialId: cement.id,
      quantity: '30.25',
      sourceLocationType: 'WAREHOUSE',
      sourceLocationId: wh.id,
      destinationLocationType: 'SITE',
      destinationLocationId: site1.id,
      reason: 'Site dispatch',
    },
  });

  // Consumption: 10.25 bags at Site1
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/consumptions',
    headers: { 'idempotency-key': 'db-con-1' },
    payload: {
      siteId: site1.id,
      consumptionDate: '2026-12-22',
      items: [{ materialId: cement.id, consumedQuantity: '10.25' }],
    },
  });

  // Return: 5.00 bags Site1 -> WH (paired STOCK_OUT + STOCK_IN)
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/returns',
    headers: { 'idempotency-key': 'db-ret-1' },
    payload: {
      sourceSiteId: site1.id,
      destinationWarehouseId: wh.id,
      returnDate: '2026-12-22',
      reason: 'UNUSED_MATERIAL',
      items: [{ materialId: cement.id, returnedQuantity: '5' }],
    },
  });

  // Wastage: 2.50 bags at Site1
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/wastages',
    headers: { 'idempotency-key': 'db-was-1' },
    payload: {
      siteId: site1.id,
      wastageDate: '2026-12-22',
      reason: 'DAMAGED',
      items: [{ materialId: cement.id, wastedQuantity: '2.5' }],
    },
  });

  // Purchase orders across all 5 statuses:
  // 1) DRAFT
  await app.inject({
    method: 'POST',
    url: '/api/v1/purchase-orders',
    payload: {
      supplierId: supplier.id,
      destinationLocationType: 'WAREHOUSE',
      destinationLocationId: wh.id,
      orderDate: '2026-12-20',
      items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '50', unitCost: '400' }],
    },
  });
  // 2) ORDERED
  const poOrd = (
    await app.inject({
      method: 'POST',
      url: '/api/v1/purchase-orders',
      payload: {
        supplierId: supplier.id,
        destinationLocationType: 'WAREHOUSE',
        destinationLocationId: wh.id,
        orderDate: '2026-12-20',
        items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '20', unitCost: '400' }],
      },
    })
  ).json();
  await app.inject({ method: 'POST', url: `/api/v1/purchase-orders/${poOrd.id}/order` });

  // 3) PARTIALLY_RECEIVED
  const poPart = (
    await app.inject({
      method: 'POST',
      url: '/api/v1/purchase-orders',
      payload: {
        supplierId: supplier.id,
        destinationLocationType: 'WAREHOUSE',
        destinationLocationId: wh.id,
        orderDate: '2026-12-20',
        items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '40', unitCost: '400' }],
      },
    })
  ).json();
  await app.inject({ method: 'POST', url: `/api/v1/purchase-orders/${poPart.id}/order` });
  await app.inject({
    method: 'POST',
    url: '/api/v1/goods-receipts',
    headers: { 'idempotency-key': 'db-grn-1' },
    payload: {
      purchaseOrderId: poPart.id,
      receivedDate: '2026-12-22',
      items: [{ purchaseOrderItemId: poPart.items[0].id, receivedQuantity: '10' }],
    },
  });

  // 4) RECEIVED
  const poRec = (
    await app.inject({
      method: 'POST',
      url: '/api/v1/purchase-orders',
      payload: {
        supplierId: supplier.id,
        destinationLocationType: 'WAREHOUSE',
        destinationLocationId: wh.id,
        orderDate: '2026-12-20',
        items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '10', unitCost: '400' }],
      },
    })
  ).json();
  await app.inject({ method: 'POST', url: `/api/v1/purchase-orders/${poRec.id}/order` });
  await app.inject({
    method: 'POST',
    url: '/api/v1/goods-receipts',
    headers: { 'idempotency-key': 'db-grn-2' },
    payload: {
      purchaseOrderId: poRec.id,
      receivedDate: '2026-12-22',
      items: [{ purchaseOrderItemId: poRec.items[0].id, receivedQuantity: '10' }],
    },
  });

  // 5) CANCELLED
  const poCan = (
    await app.inject({
      method: 'POST',
      url: '/api/v1/purchase-orders',
      payload: {
        supplierId: supplier.id,
        destinationLocationType: 'WAREHOUSE',
        destinationLocationId: wh.id,
        orderDate: '2026-12-20',
        items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '5', unitCost: '400' }],
      },
    })
  ).json();
  await app.inject({ method: 'POST', url: `/api/v1/purchase-orders/${poCan.id}/cancel` });

  return { cement, rebar, inactiveMaterial, wh, site1 };
}

describe('Dashboard Summary APIs (/api/v1/dashboard)', () => {
  it('handles empty datasets cleanly without fake counts or cross-unit sums', async () => {
    const { app } = await createTestApp(false);
    try {
      const summary = await app.inject({ method: 'GET', url: '/api/v1/dashboard/summary' });
      expect(summary.statusCode).toBe(200);
      expect(summary.json()).toEqual({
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
        lowStockSummary: {
          totalLowStockMaterials: 0,
          items: [],
        },
      });

      const wh = await app.inject({ method: 'GET', url: '/api/v1/dashboard/warehouse-stock' });
      expect(wh.json().data).toEqual([]);

      const site = await app.inject({ method: 'GET', url: '/api/v1/dashboard/site-stock' });
      expect(site.json().data).toEqual([]);

      const po = await app.inject({ method: 'GET', url: '/api/v1/dashboard/purchase-summary' });
      expect(po.json().totalPurchaseOrders).toBe(0);
      expect(po.json().totalGoodsReceipts).toBe(0);

      const usage = await app.inject({ method: 'GET', url: '/api/v1/dashboard/usage-summary' });
      expect(usage.json().totalConsumptions).toBe(0);
      expect(usage.json().totalReturns).toBe(0);
      expect(usage.json().totalWastages).toBe(0);

      const activity = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/recent-activity',
      });
      expect(activity.json().meta).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });
    } finally {
      await app.close();
    }
  });

  it('computes seeded demo dashboard counts accurately with distinct units', async () => {
    const { app } = await createTestApp(true);
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/dashboard/summary' });
      expect(res.statusCode).toBe(200);
      const data = res.json();
      expect(data.inventoryOverview.totalActiveMaterials).toBe(13);
      expect(data.inventoryOverview.totalActiveSuppliers).toBe(4);
      expect(data.inventoryOverview.totalActiveWarehouses).toBe(2);
      expect(data.inventoryOverview.totalActiveSites).toBe(2); // Skyline & Metro (Riverside is ON_HOLD)
      expect(data.inventoryOverview.trackedStockBalances).toBe(12);
      // All 9 distinct measurement units remain strictly separated
      expect(data.inventoryOverview.stockTotalsByUnit).toHaveLength(9);
      expect(data.inventoryOverview.valuationComplete).toBe(true);
      expect(data.inventoryOverview.totalInventoryValue).not.toBeNull();
      // Sample seed includes realistic low-stock alerts (bricks, UPVC pipe, zero-stock CPVC pipe)
      expect(data.lowStockSummary.totalLowStockMaterials).toBe(3);
    } finally {
      await app.close();
    }
  });

  it('aggregates full lifecycle summaries, excludes inactive masters, avoids double-counting, and reports incomplete valuation', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, rebar, wh, site1 } = await seedDashboardScenario(app, store);

      // Final cement: 60.5 - 10.25 - 2.5 + 10 + 10 = 67.7500 bags (<= 100 reorderLevel -> LOW STOCK)
      // Final rebar: 10.2500 MT (> 5 reorderLevel -> NOT low stock)
      const summary = (
        await app.inject({ method: 'GET', url: '/api/v1/dashboard/summary' })
      ).json();
      expect(summary.inventoryOverview.totalActiveMaterials).toBe(2);
      expect(summary.inventoryOverview.totalActiveSuppliers).toBe(1);
      expect(summary.inventoryOverview.totalActiveWarehouses).toBe(1);
      expect(summary.inventoryOverview.totalActiveSites).toBe(1);
      expect(summary.inventoryOverview.stockTotalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '67.7500' },
        { unit: 'metric_tonne', totalQuantity: '10.2500' },
      ]);
      // Value = (67.75 * 400) + (10.25 * 58000) = 27100.00 + 594500.00 = 621600.00
      expect(summary.inventoryOverview.totalInventoryValue).toBe('621600.00');
      expect(summary.lowStockSummary.totalLowStockMaterials).toBe(1);
      expect(summary.lowStockSummary.items[0]).toMatchObject({
        materialId: cement.id,
        unit: 'bag',
        availableQty: '67.7500',
        reorderLevel: '100.0000',
      });
      expect(summary.lowStockSummary.items[0].locations).toHaveLength(2);

      // Warehouse & site stock summaries with filter
      const whRes = (
        await app.inject({
          method: 'GET',
          url: `/api/v1/dashboard/warehouse-stock?warehouseId=${wh.id}`,
        })
      ).json();
      expect(whRes.data).toHaveLength(1);
      expect(whRes.data[0].distinctMaterialCount).toBe(2);
      expect(whRes.data[0].totalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '55.2500' }, // 60.5 - 30.25 + 5 + 10 + 10
        { unit: 'metric_tonne', totalQuantity: '10.2500' },
      ]);

      const siteRes = (
        await app.inject({
          method: 'GET',
          url: `/api/v1/dashboard/site-stock?siteId=${site1.id}`,
        })
      ).json();
      expect(siteRes.data).toHaveLength(1);
      expect(siteRes.data[0].distinctMaterialCount).toBe(1);
      expect(siteRes.data[0].totalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '12.5000' }, // 30.25 - 10.25 - 5 - 2.5
      ]);

      // Purchase & receiving summary counts
      const purchaseRes = (
        await app.inject({ method: 'GET', url: '/api/v1/dashboard/purchase-summary?limit=2' })
      ).json();
      expect(purchaseRes).toMatchObject({
        totalPurchaseOrders: 5,
        draftPurchaseOrders: 1,
        orderedPurchaseOrders: 1,
        partiallyReceivedPurchaseOrders: 1,
        receivedPurchaseOrders: 1,
        cancelledPurchaseOrders: 1,
        totalGoodsReceipts: 2,
      });
      expect(purchaseRes.recentPurchaseOrders).toHaveLength(2);
      expect(purchaseRes.recentGoodsReceipts).toHaveLength(2);

      // Usage summary (consumption, return, wastage)
      const usageRes = (
        await app.inject({
          method: 'GET',
          url: `/api/v1/dashboard/usage-summary?siteId=${site1.id}&limit=5`,
        })
      ).json();
      expect(usageRes).toMatchObject({
        totalConsumptions: 1,
        totalReturns: 1,
        totalWastages: 1,
      });
      expect(usageRes.consumedByMaterial[0].totalQuantity).toBe('10.2500');
      expect(usageRes.returnedByMaterial[0].totalQuantity).toBe('5.0000');
      expect(usageRes.wastedByMaterial[0].totalQuantity).toBe('2.5000');
      expect(usageRes.siteUsage[0].consumedTotalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '10.2500' },
      ]);

      // Recent activity combines paired transfer & return legs into single entries!
      // Standalone: 2 stock-in + 1 consumption + 1 wastage + 2 GRN = 6
      // Combined: 1 transfer + 1 return = 2
      // Total = 8 (NOT 10!)
      const activity = (
        await app.inject({ method: 'GET', url: '/api/v1/dashboard/recent-activity?page=1&limit=4' })
      ).json();
      expect(activity.meta).toEqual({ page: 1, limit: 4, total: 8, totalPages: 2 });
      expect(activity.data).toHaveLength(4);

      const allActivity = (
        await app.inject({
          method: 'GET',
          url: '/api/v1/dashboard/recent-activity?page=1&limit=20',
        })
      ).json();
      expect(
        allActivity.data.filter((a: { activityType: string }) => a.activityType === 'TRANSFER'),
      ).toHaveLength(1);
      expect(
        allActivity.data.filter((a: { activityType: string }) => a.activityType === 'RETURN'),
      ).toHaveLength(1);

      // Adding positive stock with no unitCost marks valuation incomplete (returns null, never invents value)
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'db-no-cost' },
        payload: {
          materialId: rebar.id,
          locationType: 'SITE',
          locationId: site1.id,
          quantity: '1',
          reason: 'Unpriced transfer-in',
        },
      });
      const incompleteSummary = (
        await app.inject({ method: 'GET', url: '/api/v1/dashboard/summary' })
      ).json();
      expect(incompleteSummary.inventoryOverview.valuationComplete).toBe(false);
      expect(incompleteSummary.inventoryOverview.totalInventoryValue).toBeNull();
    } finally {
      await app.close();
    }
  });
});
