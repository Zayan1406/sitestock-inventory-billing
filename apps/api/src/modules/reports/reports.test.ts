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

async function seedReportScenario(app: Awaited<ReturnType<typeof buildApp>>, store: DataStore) {
  const civil = store.materialCategories.create({ name: 'Civil', isActive: true });
  const steelCat = store.materialCategories.create({ name: 'Steel', isActive: true });

  const cement = store.materials.create({
    materialCode: 'RPT-CEM',
    name: 'OPC 53 Cement',
    categoryId: civil.id,
    unit: 'bag',
    reorderLevel: '60.0000',
    isActive: true,
  });
  const rebar = store.materials.create({
    materialCode: 'RPT-STL',
    name: 'TMT Rebar 12mm',
    categoryId: steelCat.id,
    unit: 'metric_tonne',
    reorderLevel: '5.0000',
    isActive: true,
  });
  const zeroStockMat = store.materials.create({
    materialCode: 'RPT-ZERO',
    name: 'Admixture',
    categoryId: civil.id,
    unit: 'litre',
    isActive: true,
  });

  const sup1 = store.suppliers.create({
    supplierCode: 'SUP-RPT-1',
    name: 'Apex Cement',
    phone: '+91-90000-00001',
    isActive: true,
  });
  const sup2 = store.suppliers.create({
    supplierCode: 'SUP-RPT-2',
    name: 'Bharat Steel',
    phone: '+91-90000-00002',
    isActive: true,
  });

  const wh1 = store.warehouses.create({
    warehouseCode: 'WH-RPT-1',
    name: 'Central Yard',
    address: 'Plot 1',
    city: 'Pune',
    isActive: true,
  });
  const wh2 = store.warehouses.create({
    warehouseCode: 'WH-RPT-2',
    name: 'North Yard',
    address: 'Plot 2',
    city: 'Mumbai',
    isActive: true,
  });

  const site1 = store.sites.create({
    siteCode: 'SITE-RPT-1',
    name: 'Tower Alpha',
    address: 'Sector 1',
    city: 'Pune',
    status: 'ACTIVE',
  });
  const site2 = store.sites.create({
    siteCode: 'SITE-RPT-2',
    name: 'Bridge Beta',
    address: 'Sector 2',
    city: 'Mumbai',
    status: 'ACTIVE',
  });

  // Stock in: 100.5 bags @ 400 = 40200.00 at WH1
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/stock-in',
    headers: { 'idempotency-key': 'rpt-in-cem-1' },
    payload: {
      materialId: cement.id,
      locationType: 'WAREHOUSE',
      locationId: wh1.id,
      quantity: '100.5000',
      unitCost: '400.0000',
      reason: 'Opening cement',
    },
  });
  // Stock in: 10.25 MT @ 50000 = 512500.00 at WH1
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/stock-in',
    headers: { 'idempotency-key': 'rpt-in-stl-1' },
    payload: {
      materialId: rebar.id,
      locationType: 'WAREHOUSE',
      locationId: wh1.id,
      quantity: '10.2500',
      unitCost: '50000.0000',
      reason: 'Opening steel',
    },
  });
  // Transfer 40.5 bags WH1 -> SITE1
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/transfers',
    headers: { 'idempotency-key': 'rpt-trf-1' },
    payload: {
      materialId: cement.id,
      quantity: '40.5000',
      sourceLocationType: 'WAREHOUSE',
      sourceLocationId: wh1.id,
      destinationLocationType: 'SITE',
      destinationLocationId: site1.id,
      reason: 'Dispatch to Tower Alpha',
    },
  });
  // Transfer 2.25 MT WH1 -> SITE2
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/transfers',
    headers: { 'idempotency-key': 'rpt-trf-2' },
    payload: {
      materialId: rebar.id,
      quantity: '2.2500',
      sourceLocationType: 'WAREHOUSE',
      sourceLocationId: wh1.id,
      destinationLocationType: 'SITE',
      destinationLocationId: site2.id,
      reason: 'Dispatch to Bridge Beta',
    },
  });
  // Stock out: 5.5 bags from WH1
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/stock-out',
    headers: { 'idempotency-key': 'rpt-out-1' },
    payload: {
      materialId: cement.id,
      locationType: 'WAREHOUSE',
      locationId: wh1.id,
      quantity: '5.5000',
      reason: 'External issue',
    },
  });
  // Stock adjustment IN: 2.0 bags at WH2 (with cost 420)
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/adjustments',
    headers: { 'idempotency-key': 'rpt-adj-1' },
    payload: {
      materialId: cement.id,
      locationType: 'WAREHOUSE',
      locationId: wh2.id,
      direction: 'IN',
      quantity: '2.0000',
      unitCost: '420.0000',
      reason: 'Audit count surplus',
    },
  });
  // Consumptions on different dates
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/consumptions',
    headers: { 'idempotency-key': 'rpt-con-1' },
    payload: {
      siteId: site1.id,
      consumptionDate: '2026-11-10',
      items: [{ materialId: cement.id, consumedQuantity: '10.2500' }],
    },
  });
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/consumptions',
    headers: { 'idempotency-key': 'rpt-con-2' },
    payload: {
      siteId: site1.id,
      consumptionDate: '2026-12-05',
      items: [{ materialId: cement.id, consumedQuantity: '5.2500' }],
    },
  });
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/consumptions',
    headers: { 'idempotency-key': 'rpt-con-3' },
    payload: {
      siteId: site2.id,
      consumptionDate: '2026-12-06',
      items: [{ materialId: rebar.id, consumedQuantity: '0.7500' }],
    },
  });
  // Return from SITE1 -> WH2 (4.5 bags on 2026-12-07)
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/returns',
    headers: { 'idempotency-key': 'rpt-ret-1' },
    payload: {
      sourceSiteId: site1.id,
      destinationWarehouseId: wh2.id,
      returnDate: '2026-12-07',
      reason: 'EXCESS_MATERIAL',
      items: [{ materialId: cement.id, returnedQuantity: '4.5000' }],
    },
  });
  // Wastage at SITE1 (1.5 bags on 2026-12-08) and SITE2 (0.25 MT on 2026-11-20)
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/wastages',
    headers: { 'idempotency-key': 'rpt-was-1' },
    payload: {
      siteId: site1.id,
      wastageDate: '2026-12-08',
      reason: 'DAMAGED',
      items: [{ materialId: cement.id, wastedQuantity: '1.5000' }],
    },
  });
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/wastages',
    headers: { 'idempotency-key': 'rpt-was-2' },
    payload: {
      siteId: site2.id,
      wastageDate: '2026-11-20',
      reason: 'LOST',
      items: [{ materialId: rebar.id, wastedQuantity: '0.2500' }],
    },
  });

  // Purchase Orders & GRN
  const po1Res = await app.inject({
    method: 'POST',
    url: '/api/v1/purchase-orders',
    payload: {
      supplierId: sup1.id,
      destinationLocationType: 'WAREHOUSE',
      destinationLocationId: wh1.id,
      orderDate: '2026-12-01',
      currencyCode: 'INR',
      items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '50.0000', unitCost: '400' }],
    },
  });
  const po1 = po1Res.json();
  const orderRes = await app.inject({
    method: 'POST',
    url: `/api/v1/purchase-orders/${po1.id}/order`,
  });
  expect(orderRes.statusCode).toBe(200);
  const grnRes = await app.inject({
    method: 'POST',
    url: '/api/v1/goods-receipts',
    headers: { 'idempotency-key': 'rpt-grn-1' },
    payload: {
      purchaseOrderId: po1.id,
      receivedDate: '2026-12-03',
      items: [{ purchaseOrderItemId: po1.items[0].id, receivedQuantity: '20.0000' }],
    },
  });
  expect(grnRes.statusCode).toBe(201);

  const po2Res = await app.inject({
    method: 'POST',
    url: '/api/v1/purchase-orders',
    payload: {
      supplierId: sup2.id,
      destinationLocationType: 'WAREHOUSE',
      destinationLocationId: wh1.id,
      orderDate: '2026-11-15',
      currencyCode: 'USD',
      items: [
        { materialId: rebar.id, unit: 'metric_tonne', orderedQuantity: '4.0000', unitCost: '600' },
      ],
    },
  });
  const po2 = po2Res.json();

  return {
    civil,
    steelCat,
    cement,
    rebar,
    zeroStockMat,
    sup1,
    sup2,
    wh1,
    wh2,
    site1,
    site2,
    po1,
    po2,
  };
}

describe('Inventory Reports API (/api/v1/reports/*)', () => {
  it('returns empty datasets cleanly across all 7 report endpoints', async () => {
    const { app } = await createTestApp(false);
    try {
      const endpoints = [
        '/api/v1/reports/stock-summary',
        '/api/v1/reports/warehouse-stock',
        '/api/v1/reports/site-stock',
        '/api/v1/reports/material-consumption',
        '/api/v1/reports/returns-wastage',
        '/api/v1/reports/purchases-goods-receipts',
        '/api/v1/reports/stock-movements',
      ];
      for (const url of endpoints) {
        const res = await app.inject({ method: 'GET', url });
        expect(res.statusCode).toBe(200);
        const body = res.json();
        expect(body.data).toEqual([]);
        expect(body.meta).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });
      }

      const spec = (await app.inject({ method: 'GET', url: '/api/v1/docs/json' })).json();
      for (const url of endpoints) {
        expect(spec.paths).toHaveProperty(url);
      }
    } finally {
      await app.close();
    }
  });

  it('computes exact Stock Summary, unit separation, low stock, zero-stock toggle, and pagination', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { civil, zeroStockMat } = await seedReportScenario(app, store);

      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/reports/stock-summary?sort=materialCode&order=asc',
      });
      expect(res.statusCode).toBe(200);
      const body = res.json();

      // Cement: 100.5000 + 2.0000 (adj) + 20.0000 (GRN) - 5.5000 (out) - 10.2500 - 5.2500 (con) - 1.5000 (was) = 100.0000
      // Steel: 10.2500 - 0.7500 (con) - 0.2500 (was) = 9.2500
      expect(body.summary.totalMaterials).toBe(2);
      expect(body.summary.valuationComplete).toBe(true);
      expect(body.summary.unavailableValuationBalanceCount).toBe(0);
      expect(body.summary.totalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '100.0000' },
        { unit: 'metric_tonne', totalQuantity: '9.2500' },
      ]);
      // WH1 cement: 100.5 - 40.5 - 5.5 + 20 = 74.5 @ 400 = 29800.00
      // WH2 cement: 2 @ 420 + 4.5 @ 400 = 2640.00 (avg = 406.1538)
      // SITE1 cement: 40.5 - 10.25 - 5.25 - 4.5 - 1.5 = 19 @ 400 = 7600.00
      // Total cement value = 40040.00; Steel: 9.25 @ 50000 = 462500.00 -> Total = 502540.00
      expect(body.summary.totalInventoryValue).toBe('502540.00');
      expect(body.data).toHaveLength(2);
      expect(body.data[0]).toMatchObject({
        materialCode: 'RPT-CEM',
        unit: 'bag',
        totalQuantity: '100.0000',
        locationCount: 3,
        valuationComplete: true,
        inventoryValue: '40040.00',
        isLowStock: false,
      });

      const withZero = (
        await app.inject({
          method: 'GET',
          url: `/api/v1/reports/stock-summary?categoryId=${civil.id}&includeZeroStock=true&sort=materialCode&order=asc&page=1&limit=1`,
        })
      ).json();
      expect(withZero.meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });
      const page2 = (
        await app.inject({
          method: 'GET',
          url: `/api/v1/reports/stock-summary?categoryId=${civil.id}&includeZeroStock=true&sort=materialCode&order=asc&page=2&limit=1`,
        })
      ).json();
      expect(page2.data[0].materialId).toBe(zeroStockMat.id);
      expect(page2.data[0].totalQuantity).toBe('0.0000');
    } finally {
      await app.close();
    }
  });

  it('clearly flags unavailable valuation when cost data is zero/missing', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const cat = store.materialCategories.create({ name: 'Aggregates', isActive: true });
      const sand = store.materials.create({
        materialCode: 'MAT-NOCOST',
        name: 'River Sand',
        categoryId: cat.id,
        unit: 'cft',
        isActive: true,
      });
      const wh = store.warehouses.create({
        warehouseCode: 'WH-NC',
        name: 'Sand Yard',
        address: 'Plot 9',
        isActive: true,
      });
      const site = store.sites.create({
        siteCode: 'SITE-NC',
        name: 'Site NC',
        address: 'Plot 10',
        status: 'ACTIVE',
      });

      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'nc-in-1' },
        payload: {
          materialId: sand.id,
          locationType: 'WAREHOUSE',
          locationId: wh.id,
          quantity: '150.0000',
          reason: 'No cost supplied',
        },
      });
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/transfers',
        headers: { 'idempotency-key': 'nc-trf-1' },
        payload: {
          materialId: sand.id,
          quantity: '50.0000',
          sourceLocationType: 'WAREHOUSE',
          sourceLocationId: wh.id,
          destinationLocationType: 'SITE',
          destinationLocationId: site.id,
          reason: 'Move uncosted sand',
        },
      });

      const summary = (
        await app.inject({ method: 'GET', url: '/api/v1/reports/stock-summary' })
      ).json();
      expect(summary.summary.valuationComplete).toBe(false);
      expect(summary.summary.totalInventoryValue).toBeNull();
      expect(summary.summary.unavailableValuationBalanceCount).toBe(2);
      expect(summary.data[0].weightedAvgUnitCost).toBeNull();
      expect(summary.data[0].inventoryValue).toBeNull();

      const whReport = (
        await app.inject({ method: 'GET', url: '/api/v1/reports/warehouse-stock' })
      ).json();
      expect(whReport.summary.valuationComplete).toBe(false);
      expect(whReport.summary.totalInventoryValue).toBeNull();
      expect(whReport.data[0]).toMatchObject({
        onHandQty: '100.0000',
        inventoryValue: null,
        valuationAvailable: false,
      });

      const siteReport = (
        await app.inject({ method: 'GET', url: '/api/v1/reports/site-stock' })
      ).json();
      expect(siteReport.summary.valuationComplete).toBe(false);
      expect(siteReport.data[0]).toMatchObject({
        onHandQty: '50.0000',
        inventoryValue: null,
        valuationAvailable: false,
      });
    } finally {
      await app.close();
    }
  });

  it('filters Warehouse Stock and Site Stock reports by id, search, unit, and rejects unknown IDs', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { wh1, site1 } = await seedReportScenario(app, store);

      const whRes = await app.inject({
        method: 'GET',
        url: `/api/v1/reports/warehouse-stock?warehouseId=${wh1.id}&q=REBAR`,
      });
      expect(whRes.statusCode).toBe(200);
      expect(whRes.json().data).toHaveLength(1);
      expect(whRes.json().data[0]).toMatchObject({
        warehouseCode: 'WH-RPT-1',
        materialCode: 'RPT-STL',
        onHandQty: '8.0000',
        inventoryValue: '400000.00',
      });

      const siteRes = await app.inject({
        method: 'GET',
        url: `/api/v1/reports/site-stock?siteId=${site1.id}`,
      });
      expect(siteRes.statusCode).toBe(200);
      expect(siteRes.json().data).toHaveLength(1);
      expect(siteRes.json().data[0]).toMatchObject({
        siteCode: 'SITE-RPT-1',
        materialCode: 'RPT-CEM',
        onHandQty: '19.0000',
        inventoryValue: '7600.00',
      });

      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/warehouse-stock?warehouseId=00000000-0000-4000-8000-000000000999',
          })
        ).statusCode,
      ).toBe(404);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/reports/site-stock?siteId=00000000-0000-4000-8000-000000000999',
          })
        ).statusCode,
      ).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('aggregates Material Consumption and Returns/Wastage with date-range filtering', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { site1, wh2, cement } = await seedReportScenario(app, store);

      const allCon = (
        await app.inject({ method: 'GET', url: '/api/v1/reports/material-consumption' })
      ).json();
      expect(allCon.summary.totalRecords).toBe(3);
      expect(allCon.summary.totalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '15.5000' },
        { unit: 'metric_tonne', totalQuantity: '0.7500' },
      ]);

      const decCon = (
        await app.inject({
          method: 'GET',
          url: `/api/v1/reports/material-consumption?siteId=${site1.id}&materialId=${cement.id}&fromDate=2026-12-01&toDate=2026-12-31`,
        })
      ).json();
      expect(decCon.summary.totalRecords).toBe(1);
      expect(decCon.data[0].totalConsumedQuantity).toBe('5.2500');

      const badRange = await app.inject({
        method: 'GET',
        url: '/api/v1/reports/material-consumption?fromDate=2026-12-10&toDate=2026-12-01',
      });
      expect(badRange.statusCode).toBe(400);
      expect(badRange.json().error.code).toBe('INVALID_DATE_RANGE');

      const rwAll = (
        await app.inject({ method: 'GET', url: '/api/v1/reports/returns-wastage' })
      ).json();
      expect(rwAll.summary.totalReturnRecords).toBe(1);
      expect(rwAll.summary.totalWastageRecords).toBe(2);
      expect(rwAll.summary.returnedTotalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '4.5000' },
      ]);
      expect(rwAll.summary.wastedTotalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '1.5000' },
        { unit: 'metric_tonne', totalQuantity: '0.2500' },
      ]);
      const cementRow = rwAll.data.find(
        (r: { materialCode: string }) => r.materialCode === 'RPT-CEM',
      );
      expect(cementRow).toMatchObject({
        returnedQuantity: '4.5000',
        wastedQuantity: '1.5000',
        totalQuantity: '6.0000',
      });

      const rwWh = (
        await app.inject({
          method: 'GET',
          url: `/api/v1/reports/returns-wastage?warehouseId=${wh2.id}`,
        })
      ).json();
      expect(rwWh.summary.totalReturnRecords).toBe(1);
      expect(rwWh.summary.totalWastageRecords).toBe(0);
    } finally {
      await app.close();
    }
  });

  it('computes Purchase & GRN report with ordered/received/remaining, currency separation, and supplier summary', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { sup1 } = await seedReportScenario(app, store);

      const allPo = (
        await app.inject({ method: 'GET', url: '/api/v1/reports/purchases-goods-receipts' })
      ).json();
      expect(allPo.summary.totalPurchaseOrders).toBe(2);
      expect(allPo.summary.totalGoodsReceipts).toBe(1);
      expect(allPo.summary.statusCounts).toEqual({
        DRAFT: 1,
        ORDERED: 0,
        PARTIALLY_RECEIVED: 1,
        RECEIVED: 0,
        CANCELLED: 0,
      });
      expect(allPo.summary.totalsByCurrency).toEqual([
        { currencyCode: 'INR', totalOrderedValue: '20000.00', totalReceivedValue: '8000.00' },
        { currencyCode: 'USD', totalOrderedValue: '2400.00', totalReceivedValue: '0.00' },
      ]);
      expect(allPo.summary.supplierSummary).toHaveLength(2);

      const filtered = (
        await app.inject({
          method: 'GET',
          url: `/api/v1/reports/purchases-goods-receipts?supplierId=${sup1.id}&fromDate=2026-12-01&toDate=2026-12-31`,
        })
      ).json();
      expect(filtered.data).toHaveLength(1);
      expect(filtered.data[0].orderedTotalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '50.0000' },
      ]);
      expect(filtered.data[0].receivedTotalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '20.0000' },
      ]);
      expect(filtered.data[0].remainingTotalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '30.0000' },
      ]);
    } finally {
      await app.close();
    }
  });

  it('deduplicates paired transfers & returns in Stock Movement Report and validates location filters', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { wh1, wh2, site1 } = await seedReportScenario(app, store);

      // Raw movements count:
      // 2 stock-in + 4 transfer legs (2 transfers) + 1 stock-out + 1 adj-in + 3 consumption + 2 return legs (1 return) + 2 wastage + 1 GRN = 16 raw
      // Deduplicated business entries: 16 - 2 (transfers) - 1 (return) = 13 entries!
      expect(store.stockMovements.list()).toHaveLength(16);

      const full = (
        await app.inject({ method: 'GET', url: '/api/v1/reports/stock-movements?page=1&limit=5' })
      ).json();
      expect(full.summary.totalEntries).toBe(13);
      expect(full.meta).toEqual({ page: 1, limit: 5, total: 13, totalPages: 3 });
      expect(full.data).toHaveLength(5);
      expect(full.summary.transferTotalsByUnit).toEqual([
        { unit: 'bag', totalQuantity: '40.5000' },
        { unit: 'metric_tonne', totalQuantity: '2.2500' },
      ]);
      expect(full.summary.returnTotalsByUnit).toEqual([{ unit: 'bag', totalQuantity: '4.5000' }]);

      // Filter by activityType=TRANSFER
      const trfOnly = (
        await app.inject({
          method: 'GET',
          url: '/api/v1/reports/stock-movements?activityType=TRANSFER',
        })
      ).json();
      expect(trfOnly.summary.totalEntries).toBe(2);
      expect(
        trfOnly.data.every((row: { activityType: string }) => row.activityType === 'TRANSFER'),
      ).toBe(true);

      // Filter by warehouseId matching destination of return (WH2)
      const wh2Only = (
        await app.inject({
          method: 'GET',
          url: `/api/v1/reports/stock-movements?warehouseId=${wh2.id}`,
        })
      ).json();
      expect(wh2Only.summary.totalEntries).toBe(2); // 1 adjustment IN + 1 deduplicated RETURN

      // Conflicting warehouseId + siteId
      const badLoc = await app.inject({
        method: 'GET',
        url: `/api/v1/reports/stock-movements?warehouseId=${wh1.id}&siteId=${site1.id}`,
      });
      expect(badLoc.statusCode).toBe(400);
      expect(badLoc.json().error.code).toBe('INVALID_LOCATION_FILTER');
    } finally {
      await app.close();
    }
  });
});
