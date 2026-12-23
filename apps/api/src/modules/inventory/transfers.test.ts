import { describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { parseApiEnv } from '../../config/env.js';
import { addQuantities } from '../../lib/quantity.js';
import { createDataStore, type DataStore } from '../../store/index.js';
import { attachTestAuth } from '../../test/auth-test-helper.js';
import {
  getLowStockCandidates,
  getMaterialStockSummary,
  getSiteStock,
  getWarehouseStock,
} from './inventory-summary.service.js';

async function createTestApp(loadDemoData = false) {
  const store = createDataStore();
  const app = await buildApp(
    parseApiEnv({ NODE_ENV: 'test', LOAD_DEMO_DATA: loadDemoData ? 'true' : 'false' }),
    { store },
  );
  attachTestAuth(app, store, 'ADMIN');
  return { app, store };
}

function seedTransferFixtures(store: DataStore) {
  const category = store.materialCategories.create({ name: 'Cement', isActive: true });
  const material = store.materials.create({
    materialCode: 'MAT-TRF-1',
    name: 'OPC 53 Cement',
    categoryId: category.id,
    unit: 'bag',
    reorderLevel: '100.0000',
    isActive: true,
  });
  const inactiveMaterial = store.materials.create({
    materialCode: 'MAT-TRF-OFF',
    name: 'Inactive Item',
    categoryId: category.id,
    unit: 'bag',
    isActive: false,
  });
  const wh1 = store.warehouses.create({
    warehouseCode: 'WH-A',
    name: 'Warehouse A',
    address: 'Plot A',
    isActive: true,
  });
  const wh2 = store.warehouses.create({
    warehouseCode: 'WH-B',
    name: 'Warehouse B',
    address: 'Plot B',
    isActive: true,
  });
  const inactiveWh = store.warehouses.create({
    warehouseCode: 'WH-OFF',
    name: 'Closed Warehouse',
    address: 'Plot X',
    isActive: false,
  });
  const site1 = store.sites.create({
    siteCode: 'SITE-A',
    name: 'Site A',
    address: 'Sector A',
    status: 'ACTIVE',
  });
  const site2 = store.sites.create({
    siteCode: 'SITE-B',
    name: 'Site B',
    address: 'Sector B',
    status: 'ACTIVE',
  });
  const onHoldSite = store.sites.create({
    siteCode: 'SITE-HOLD',
    name: 'On Hold Site',
    address: 'Sector H',
    status: 'ON_HOLD',
  });

  return { material, inactiveMaterial, wh1, wh2, inactiveWh, site1, site2, onHoldSite };
}

describe('Stock Transfers API (/api/v1/inventory/transfers)', () => {
  it('supports WH->WH, WH->Site, Site->WH, and Site->Site transfers preserving total stock', async () => {
    const { app, store } = await createTestApp(false);
    const { material, wh1, wh2, site1, site2 } = seedTransferFixtures(store);
    try {
      // Seed 100.5000 bags at WH-A
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'trf-seed-1' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: wh1.id,
          quantity: '100.5',
          unitCost: '380',
          reason: 'Initial yard stock',
        },
      });

      // 1. WH-A -> WH-B (creates new destination balance)
      const t1 = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/transfers',
        headers: { 'idempotency-key': 't-wh-wh' },
        payload: {
          materialId: material.id,
          quantity: '30.2',
          sourceLocationType: 'WAREHOUSE',
          sourceLocationId: wh1.id,
          destinationLocationType: 'WAREHOUSE',
          destinationLocationId: wh2.id,
          reason: 'Rebalance between warehouses',
          actorId: 'storekeeper-1',
        },
      });
      expect(t1.statusCode).toBe(201);
      expect(t1.json().idempotentReplay).toBe(false);
      expect(t1.json().transfer).toMatchObject({
        transferNumber: 'TRF-000001',
        materialId: material.id,
        quantity: '30.2000',
        unit: 'bag',
        sourceLocationType: 'WAREHOUSE',
        sourceWarehouseId: wh1.id,
        destinationLocationType: 'WAREHOUSE',
        destinationWarehouseId: wh2.id,
        status: 'COMPLETED',
        actorId: 'storekeeper-1',
      });
      expect(t1.json().transfer.sourceSiteId).toBeUndefined();
      expect(t1.json().sourceBalance.onHandQty).toBe('70.3000');
      expect(t1.json().destinationBalance.onHandQty).toBe('30.2000');

      // 2. WH-B -> Site-A (creates new site balance)
      const t2 = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/transfers',
        headers: { 'idempotency-key': 't-wh-site' },
        payload: {
          materialId: material.id,
          quantity: '20.1',
          sourceLocationType: 'WAREHOUSE',
          sourceLocationId: wh2.id,
          destinationLocationType: 'SITE',
          destinationLocationId: site1.id,
          reason: 'Dispatch to Site A',
        },
      });
      expect(t2.statusCode).toBe(201);
      expect(t2.json().transfer.transferNumber).toBe('TRF-000002');
      expect(t2.json().sourceBalance.onHandQty).toBe('10.1000');
      expect(t2.json().destinationBalance.onHandQty).toBe('20.1000');

      // 3. Site-A -> Site-B (creates new balance at Site-B)
      const t3 = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/transfers',
        headers: { 'idempotency-key': 't-site-site' },
        payload: {
          materialId: material.id,
          quantity: '5.1',
          sourceLocationType: 'SITE',
          sourceLocationId: site1.id,
          destinationLocationType: 'SITE',
          destinationLocationId: site2.id,
          reason: 'Urgent site share',
        },
      });
      expect(t3.statusCode).toBe(201);
      expect(t3.json().sourceBalance.onHandQty).toBe('15.0000');
      expect(t3.json().destinationBalance.onHandQty).toBe('5.1000');

      // 4. Site-B -> WH-A (increases EXISTING destination balance)
      const t4 = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/transfers',
        headers: { 'idempotency-key': 't-site-wh' },
        payload: {
          materialId: material.id,
          quantity: '2.1',
          sourceLocationType: 'SITE',
          sourceLocationId: site2.id,
          destinationLocationType: 'WAREHOUSE',
          destinationLocationId: wh1.id,
          reason: 'Return surplus to yard',
        },
      });
      expect(t4.statusCode).toBe(201);
      expect(t4.json().sourceBalance.onHandQty).toBe('3.0000');
      expect(t4.json().destinationBalance.onHandQty).toBe('72.4000');

      // Total stock across all locations remains exact: 100.5000 bags
      const summary = getMaterialStockSummary(store, material.id);
      expect(summary.totalQty).toBe('100.5000');
      expect(summary.unit).toBe('bag');
      expect(getWarehouseStock(store, wh1.id)[0]?.onHandQty).toBe('72.4000');
      expect(getWarehouseStock(store, wh2.id)[0]?.onHandQty).toBe('10.1000');
      expect(getSiteStock(store, site1.id)[0]?.onHandQty).toBe('15.0000');
      expect(getSiteStock(store, site2.id)[0]?.onHandQty).toBe('3.0000');
      // 100.5000 > 100.0000 reorderLevel -> not low stock
      expect(getLowStockCandidates(store)).toHaveLength(0);
    } finally {
      await app.close();
    }
  });

  it('creates paired immutable TRANSFER_OUT and TRANSFER_IN ledger movements', async () => {
    const { app, store } = await createTestApp(false);
    const { material, wh1, site1 } = seedTransferFixtures(store);
    try {
      expect('create' in store.stockTransfers).toBe(false);
      expect('update' in store.stockTransfers).toBe(false);
      expect('delete' in store.stockTransfers).toBe(false);

      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'pair-seed' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: wh1.id,
          quantity: '50',
          unitCost: '400',
          reason: 'Initial stock',
        },
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/transfers',
        headers: { 'idempotency-key': 'pair-trf' },
        payload: {
          materialId: material.id,
          quantity: '15.25',
          sourceLocationType: 'WAREHOUSE',
          sourceLocationId: wh1.id,
          destinationLocationType: 'SITE',
          destinationLocationId: site1.id,
          reason: 'Site dispatch',
          notes: 'Truck MH-12-AB-1234',
        },
      });
      expect(res.statusCode).toBe(201);
      const { transfer, transferOutMovement, transferInMovement } = res.json();

      expect(transferOutMovement).toMatchObject({
        movementType: 'TRANSFER_OUT',
        direction: 'OUT',
        materialId: material.id,
        locationType: 'WAREHOUSE',
        locationId: wh1.id,
        quantity: '15.2500',
        quantityDelta: '-15.2500',
        referenceType: 'TRANSFER',
        referenceId: transfer.id,
        referenceNumber: transfer.transferNumber,
      });
      expect(transferInMovement).toMatchObject({
        movementType: 'TRANSFER_IN',
        direction: 'IN',
        materialId: material.id,
        locationType: 'SITE',
        locationId: site1.id,
        quantity: '15.2500',
        quantityDelta: '15.2500',
        referenceType: 'TRANSFER',
        referenceId: transfer.id,
        referenceNumber: transfer.transferNumber,
      });

      // Verify movements API exposes TRANSFER_OUT and TRANSFER_IN
      const outMovs = await app.inject({
        method: 'GET',
        url: '/api/v1/inventory/movements?movementType=TRANSFER_OUT',
      });
      expect(outMovs.statusCode).toBe(200);
      expect(outMovs.json().meta.total).toBe(1);

      const inMovs = await app.inject({
        method: 'GET',
        url: '/api/v1/inventory/movements?movementType=TRANSFER_IN',
      });
      expect(inMovs.statusCode).toBe(200);
      expect(inMovs.json().meta.total).toBe(1);

      // Verify immutable transfer routes (no PATCH/DELETE)
      const patchRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/inventory/transfers/${transfer.id}`,
        payload: { reason: 'tamper' },
      });
      expect(patchRes.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('rejects invalid transfers and leaves balances, movements, and transfers unchanged', async () => {
    const { app, store } = await createTestApp(false);
    const { material, inactiveMaterial, wh1, wh2, inactiveWh, onHoldSite } =
      seedTransferFixtures(store);
    const missingId = '00000000-0000-4000-8000-000000000999';
    try {
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'val-seed' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: wh1.id,
          quantity: '10',
          reason: 'Initial',
        },
      });

      const cases: Array<{ name: string; payload: Record<string, unknown>; status: number }> = [
        {
          name: 'invalid material',
          payload: {
            materialId: missingId,
            quantity: '1',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh2.id,
            reason: 'test',
          },
          status: 400,
        },
        {
          name: 'inactive material',
          payload: {
            materialId: inactiveMaterial.id,
            quantity: '1',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh2.id,
            reason: 'test',
          },
          status: 409,
        },
        {
          name: 'invalid source location',
          payload: {
            materialId: material.id,
            quantity: '1',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: missingId,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh2.id,
            reason: 'test',
          },
          status: 400,
        },
        {
          name: 'invalid destination location',
          payload: {
            materialId: material.id,
            quantity: '1',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: missingId,
            reason: 'test',
          },
          status: 400,
        },
        {
          name: 'inactive warehouse',
          payload: {
            materialId: material.id,
            quantity: '1',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: inactiveWh.id,
            reason: 'test',
          },
          status: 409,
        },
        {
          name: 'on-hold site',
          payload: {
            materialId: material.id,
            quantity: '1',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'SITE',
            destinationLocationId: onHoldSite.id,
            reason: 'test',
          },
          status: 409,
        },
        {
          name: 'same source and destination',
          payload: {
            materialId: material.id,
            quantity: '1',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh1.id,
            reason: 'test',
          },
          status: 400,
        },
        {
          name: 'zero quantity',
          payload: {
            materialId: material.id,
            quantity: '0',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh2.id,
            reason: 'test',
          },
          status: 400,
        },
        {
          name: 'negative quantity',
          payload: {
            materialId: material.id,
            quantity: '-5',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh2.id,
            reason: 'test',
          },
          status: 400,
        },
        {
          name: 'insufficient stock',
          payload: {
            materialId: material.id,
            quantity: '11',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh2.id,
            reason: 'test',
          },
          status: 409,
        },
      ];

      for (const testCase of cases) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/inventory/transfers',
          headers: { 'idempotency-key': `fail-${testCase.name}` },
          payload: testCase.payload,
        });
        expect(res.statusCode, testCase.name).toBe(testCase.status);
      }

      // Source untouched, destination not created, zero transfers, only initial seed movement
      expect(
        store.stockBalances.getByLocationAndMaterial('WAREHOUSE', wh1.id, material.id)?.onHandQty,
      ).toBe('10.0000');
      expect(
        store.stockBalances.getByLocationAndMaterial('WAREHOUSE', wh2.id, material.id),
      ).toBeNull();
      expect(store.stockTransfers.count()).toBe(0);
      expect(store.stockMovements.count()).toBe(1);
    } finally {
      await app.close();
    }
  });

  it('enforces idempotency for sequential, conflicting, and concurrent duplicate transfers', async () => {
    const { app, store } = await createTestApp(false);
    const { material, wh1, wh2 } = seedTransferFixtures(store);
    try {
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'idem-trf-seed' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: wh1.id,
          quantity: '100',
          reason: 'Initial',
        },
      });

      const payload = {
        materialId: material.id,
        quantity: '25',
        sourceLocationType: 'WAREHOUSE',
        sourceLocationId: wh1.id,
        destinationLocationType: 'WAREHOUSE',
        destinationLocationId: wh2.id,
        reason: 'Idempotent transfer',
      };

      // Concurrent duplicate submissions with same key
      const [r1, r2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/transfers',
          headers: { 'idempotency-key': 'dup-trf-key' },
          payload,
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/transfers',
          headers: { 'idempotency-key': 'dup-trf-key' },
          payload,
        }),
      ]);
      expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 201]);
      expect(r1.json().transfer.id).toBe(r2.json().transfer.id);
      expect(store.stockTransfers.count()).toBe(1);
      expect(
        store.stockBalances.getByLocationAndMaterial('WAREHOUSE', wh1.id, material.id)?.onHandQty,
      ).toBe('75.0000');

      // Reusing same key with different payload fails with 409
      const conflict = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/transfers',
        headers: { 'idempotency-key': 'dup-trf-key' },
        payload: { ...payload, quantity: '10' },
      });
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json().error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

      // Reusing stock-in idempotency key for a transfer also conflicts
      const crossKindConflict = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/transfers',
        headers: { 'idempotency-key': 'idem-trf-seed' },
        payload,
      });
      expect(crossKindConflict.statusCode).toBe(409);
      expect(crossKindConflict.json().error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
    } finally {
      await app.close();
    }
  });

  it('prevents negative stock, deadlocks on opposite-direction transfers, and coordinates with stock-in/out', async () => {
    const { app, store } = await createTestApp(false);
    const { material, wh1, wh2 } = seedTransferFixtures(store);
    try {
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'conc-t-seed-1' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: wh1.id,
          quantity: '100',
          reason: 'Initial WH1',
        },
      });
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'conc-t-seed-2' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: wh2.id,
          quantity: '100',
          reason: 'Initial WH2',
        },
      });

      // Opposite-direction concurrent transfers + concurrent stock-in & stock-out
      const ops = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/transfers',
          headers: { 'idempotency-key': 'opp-1' },
          payload: {
            materialId: material.id,
            quantity: '60',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh2.id,
            reason: 'WH1 -> WH2',
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/transfers',
          headers: { 'idempotency-key': 'opp-2' },
          payload: {
            materialId: material.id,
            quantity: '60',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh2.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh1.id,
            reason: 'WH2 -> WH1',
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/stock-in',
          headers: { 'idempotency-key': 'coord-in' },
          payload: {
            materialId: material.id,
            locationType: 'WAREHOUSE',
            locationId: wh1.id,
            quantity: '10',
            reason: 'Concurrent receipt',
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/stock-out',
          headers: { 'idempotency-key': 'coord-out' },
          payload: {
            materialId: material.id,
            locationType: 'WAREHOUSE',
            locationId: wh1.id,
            quantity: '15',
            reason: 'Concurrent draw',
          },
        }),
      ]);

      // All 4 operations completed without deadlock (total = 100 + 100 + 10 - 15 = 195.0000)
      for (const op of ops) {
        expect([201, 409]).toContain(op.statusCode);
      }
      const ledgerSum = store.stockMovements
        .listByMaterial(material.id)
        .reduce((acc, m) => addQuantities(acc, m.quantityDelta), '0.0000');
      const balanceSum = store.stockBalances
        .listByMaterial(material.id)
        .reduce((acc, b) => addQuantities(acc, b.onHandQty), '0.0000');
      expect(balanceSum).toBe(ledgerSum);

      // Concurrent overdraw transfers from a single location cannot go negative
      const overdraws = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/transfers',
          headers: { 'idempotency-key': 'over-1' },
          payload: {
            materialId: material.id,
            quantity: '80',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh2.id,
            reason: 'Overdraw 1',
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/transfers',
          headers: { 'idempotency-key': 'over-2' },
          payload: {
            materialId: material.id,
            quantity: '80',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: wh1.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: wh2.id,
            reason: 'Overdraw 2',
          },
        }),
      ]);
      expect(overdraws.map((r) => r.statusCode).sort()).toEqual([201, 409]);
      const finalWh1 = Number(
        store.stockBalances.getByLocationAndMaterial('WAREHOUSE', wh1.id, material.id)?.onHandQty,
      );
      expect(finalWh1).toBeGreaterThanOrEqual(0);
    } finally {
      await app.close();
    }
  });

  it('supports filtering, date range, pagination, sorting, and getById on transfers', async () => {
    const { app, store } = await createTestApp(false);
    const { material, wh1, wh2, site1 } = seedTransferFixtures(store);
    try {
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'list-seed' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: wh1.id,
          quantity: '100',
          reason: 'Initial',
        },
      });

      const t1 = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/transfers',
        headers: { 'idempotency-key': 'list-t1' },
        payload: {
          materialId: material.id,
          quantity: '10',
          sourceLocationType: 'WAREHOUSE',
          sourceLocationId: wh1.id,
          destinationLocationType: 'WAREHOUSE',
          destinationLocationId: wh2.id,
          reason: 'T1',
        },
      });
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/transfers',
        headers: { 'idempotency-key': 'list-t2' },
        payload: {
          materialId: material.id,
          quantity: '25',
          sourceLocationType: 'WAREHOUSE',
          sourceLocationId: wh1.id,
          destinationLocationType: 'SITE',
          destinationLocationId: site1.id,
          reason: 'T2',
        },
      });

      const today = new Date().toISOString().slice(0, 10);
      const byDestSite = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/transfers?destinationSiteId=${site1.id}&fromDate=${today}&toDate=${today}`,
      });
      expect(byDestSite.statusCode).toBe(200);
      expect(byDestSite.json().meta.total).toBe(1);
      expect(byDestSite.json().data[0].quantity).toBe('25.0000');

      const paged = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/transfers?materialId=${material.id}&sourceWarehouseId=${wh1.id}&sort=transferNumber&order=asc&page=1&limit=1`,
      });
      expect(paged.statusCode).toBe(200);
      expect(paged.json().data).toHaveLength(1);
      expect(paged.json().meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

      const getRes = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/transfers/${t1.json().transfer.id}`,
      });
      expect(getRes.statusCode).toBe(200);
      expect(getRes.json().transferNumber).toBe('TRF-000001');
    } finally {
      await app.close();
    }
  });
});
