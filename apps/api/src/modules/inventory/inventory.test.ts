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
  getTrackedBalanceCount,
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

function seedMinimalMasterData(store: DataStore) {
  const category = store.materialCategories.create({
    name: 'Cement',
    isActive: true,
  });
  const material = store.materials.create({
    materialCode: 'MAT-C1',
    name: 'OPC 53 Cement',
    categoryId: category.id,
    unit: 'bag',
    reorderLevel: '50.0000',
    isActive: true,
  });
  const inactiveMaterial = store.materials.create({
    materialCode: 'MAT-INACT',
    name: 'Discontinued Tile',
    categoryId: category.id,
    unit: 'sq_ft',
    isActive: false,
  });
  const warehouse = store.warehouses.create({
    warehouseCode: 'WH-1',
    name: 'Yard 1',
    address: 'Plot 1',
    isActive: true,
  });
  const site = store.sites.create({
    siteCode: 'SITE-1',
    name: 'Tower 1',
    address: 'Sector 1',
    status: 'ACTIVE',
  });
  const onHoldSite = store.sites.create({
    siteCode: 'SITE-HOLD',
    name: 'Paused Site',
    address: 'Sector 2',
    status: 'ON_HOLD',
  });
  return { category, material, inactiveMaterial, warehouse, site, onHoldSite };
}

describe('Inventory Transaction Engine & Ledger (/api/v1/inventory)', () => {
  it('handles stock-in for new and existing balances with exact decimal weighted average cost', async () => {
    const { app, store } = await createTestApp(false);
    const { material, warehouse } = seedMinimalMasterData(store);
    try {
      const first = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'in-1' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: warehouse.id,
          quantity: '100.1',
          unitCost: '400',
          referenceNumber: 'REC-001',
          reason: 'Initial receipt',
          actorId: 'demo-user-1',
        },
      });
      expect(first.statusCode).toBe(201);
      expect(first.json().idempotentReplay).toBe(false);
      expect(first.json().balance).toMatchObject({
        materialId: material.id,
        locationType: 'WAREHOUSE',
        locationId: warehouse.id,
        unit: 'bag',
        onHandQty: '100.1000',
        avgUnitCost: '400.0000',
        version: 1,
      });
      expect(first.json().movement).toMatchObject({
        movementType: 'STOCK_IN',
        direction: 'IN',
        quantity: '100.1000',
        quantityDelta: '100.1000',
        unitCost: '400.0000',
        actorId: 'demo-user-1',
        idempotencyKey: 'in-1',
      });

      const second = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'in-2' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: warehouse.id,
          quantity: '100.2',
          unitCost: '420',
          reason: 'Second receipt',
        },
      });
      expect(second.statusCode).toBe(201);
      expect(second.json().balance.onHandQty).toBe('200.3000');
      expect(second.json().balance.version).toBe(2);
      expect(second.json().balance.avgUnitCost).toBe('410.0050');
    } finally {
      await app.close();
    }
  });

  it('rejects stock-in with invalid/inactive material, invalid/on-hold location, and invalid/zero quantities', async () => {
    const { app, store } = await createTestApp(false);
    const { material, inactiveMaterial, warehouse, onHoldSite } = seedMinimalMasterData(store);
    const missingId = '00000000-0000-4000-8000-000000000999';
    try {
      const badMat = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'bad-1' },
        payload: {
          materialId: missingId,
          locationType: 'WAREHOUSE',
          locationId: warehouse.id,
          quantity: '10',
          reason: 'Test',
        },
      });
      expect(badMat.statusCode).toBe(400);
      expect(badMat.json().error.code).toBe('INVALID_MATERIAL_ID');

      const inactMat = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'bad-2' },
        payload: {
          materialId: inactiveMaterial.id,
          locationType: 'WAREHOUSE',
          locationId: warehouse.id,
          quantity: '10',
          reason: 'Test',
        },
      });
      expect(inactMat.statusCode).toBe(409);
      expect(inactMat.json().error.code).toBe('INACTIVE_MATERIAL');

      const badLoc = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'bad-3' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: missingId,
          quantity: '10',
          reason: 'Test',
        },
      });
      expect(badLoc.statusCode).toBe(400);
      expect(badLoc.json().error.code).toBe('INVALID_LOCATION_ID');

      const holdSite = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'bad-4' },
        payload: {
          materialId: material.id,
          locationType: 'SITE',
          locationId: onHoldSite.id,
          quantity: '10',
          reason: 'Test',
        },
      });
      expect(holdSite.statusCode).toBe(409);
      expect(holdSite.json().error.code).toBe('INACTIVE_LOCATION');

      for (const badQty of ['0', '0.0000', '-5', '1.12345']) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/inventory/stock-in',
          headers: { 'idempotency-key': `bad-qty-${badQty}` },
          payload: {
            materialId: material.id,
            locationType: 'WAREHOUSE',
            locationId: warehouse.id,
            quantity: badQty,
            reason: 'Test',
          },
        });
        expect(res.statusCode).toBe(400);
      }

      expect(store.stockBalances.count()).toBe(0);
      expect(store.stockMovements.count()).toBe(0);
    } finally {
      await app.close();
    }
  });

  it('handles stock-out and rejects insufficient stock without mutating ledger', async () => {
    const { app, store } = await createTestApp(false);
    const { material, site } = seedMinimalMasterData(store);
    try {
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'seed-site-1' },
        payload: {
          materialId: material.id,
          locationType: 'SITE',
          locationId: site.id,
          quantity: '50',
          unitCost: '390',
          reason: 'Site receipt',
        },
      });

      const okOut = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-out',
        headers: { 'idempotency-key': 'out-1' },
        payload: {
          materialId: material.id,
          locationType: 'SITE',
          locationId: site.id,
          quantity: '20.5',
          reason: 'Column casting',
        },
      });
      expect(okOut.statusCode).toBe(201);
      expect(okOut.json().balance.onHandQty).toBe('29.5000');
      expect(okOut.json().movement).toMatchObject({
        movementType: 'STOCK_OUT',
        direction: 'OUT',
        quantity: '20.5000',
        quantityDelta: '-20.5000',
      });

      const insufficient = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-out',
        headers: { 'idempotency-key': 'out-too-much' },
        payload: {
          materialId: material.id,
          locationType: 'SITE',
          locationId: site.id,
          quantity: '30',
          reason: 'Overdraw attempt',
        },
      });
      expect(insufficient.statusCode).toBe(409);
      expect(insufficient.json().error.code).toBe('INSUFFICIENT_STOCK');

      // Failed transaction left balance and movement history untouched
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site.id, material.id)?.onHandQty,
      ).toBe('29.5000');
      expect(store.stockMovements.count()).toBe(2);
    } finally {
      await app.close();
    }
  });

  it('handles positive and negative adjustments, rejects negative result and missing reason', async () => {
    const { app, store } = await createTestApp(false);
    const { material, warehouse } = seedMinimalMasterData(store);
    try {
      const noReason = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/adjustments',
        headers: { 'idempotency-key': 'adj-no-reason' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: warehouse.id,
          direction: 'IN',
          quantity: '10',
        },
      });
      expect(noReason.statusCode).toBe(400);

      const adjIn = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/adjustments',
        headers: { 'idempotency-key': 'adj-in-1' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: warehouse.id,
          direction: 'IN',
          quantity: '25',
          reason: 'Physical recount surplus',
        },
      });
      expect(adjIn.statusCode).toBe(201);
      expect(adjIn.json().movement.movementType).toBe('ADJUSTMENT_IN');
      expect(adjIn.json().balance.onHandQty).toBe('25.0000');

      const adjOut = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/adjustments',
        headers: { 'idempotency-key': 'adj-out-1' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: warehouse.id,
          direction: 'OUT',
          quantity: '5.25',
          reason: 'Damaged bags written off',
        },
      });
      expect(adjOut.statusCode).toBe(201);
      expect(adjOut.json().movement.movementType).toBe('ADJUSTMENT_OUT');
      expect(adjOut.json().balance.onHandQty).toBe('19.7500');

      const adjNeg = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/adjustments',
        headers: { 'idempotency-key': 'adj-out-too-much' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: warehouse.id,
          direction: 'OUT',
          quantity: '20',
          reason: 'Should fail',
        },
      });
      expect(adjNeg.statusCode).toBe(409);
      expect(adjNeg.json().error.code).toBe('INSUFFICIENT_STOCK');
      expect(store.stockMovements.count()).toBe(2);
    } finally {
      await app.close();
    }
  });

  it('enforces idempotency replays and rejects key reuse with a different payload', async () => {
    const { app, store } = await createTestApp(false);
    const { material, warehouse } = seedMinimalMasterData(store);
    try {
      const payload = {
        materialId: material.id,
        locationType: 'WAREHOUSE',
        locationId: warehouse.id,
        quantity: '40',
        reason: 'Retry test receipt',
      };

      const first = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'idem-key-1' },
        payload,
      });
      expect(first.statusCode).toBe(201);
      expect(first.json().idempotentReplay).toBe(false);

      const replay = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'idem-key-1' },
        payload,
      });
      expect(replay.statusCode).toBe(200);
      expect(replay.json().idempotentReplay).toBe(true);
      expect(replay.json().movement.id).toBe(first.json().movement.id);
      expect(replay.json().balance.onHandQty).toBe('40.0000');
      expect(store.stockMovements.count()).toBe(1);

      const conflict = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'idem-key-1' },
        payload: { ...payload, quantity: '99' },
      });
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json().error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
      expect(store.stockMovements.count()).toBe(1);

      const mismatch = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'header-key' },
        payload: { ...payload, idempotencyKey: 'different-body-key' },
      });
      expect(mismatch.statusCode).toBe(400);
      expect(mismatch.json().error.code).toBe('IDEMPOTENCY_KEY_MISMATCH');
    } finally {
      await app.close();
    }
  });

  it('serializes concurrent stock-out requests so balances never go negative', async () => {
    const { app, store } = await createTestApp(false);
    const { material, warehouse } = seedMinimalMasterData(store);
    try {
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'conc-init' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: warehouse.id,
          quantity: '100',
          reason: 'Concurrency test stock',
        },
      });

      const results = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/stock-out',
          headers: { 'idempotency-key': 'conc-out-1' },
          payload: {
            materialId: material.id,
            locationType: 'WAREHOUSE',
            locationId: warehouse.id,
            quantity: '60',
            reason: 'Concurrent draw 1',
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/stock-out',
          headers: { 'idempotency-key': 'conc-out-2' },
          payload: {
            materialId: material.id,
            locationType: 'WAREHOUSE',
            locationId: warehouse.id,
            quantity: '60',
            reason: 'Concurrent draw 2',
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/stock-out',
          headers: { 'idempotency-key': 'conc-out-3' },
          payload: {
            materialId: material.id,
            locationType: 'WAREHOUSE',
            locationId: warehouse.id,
            quantity: '60',
            reason: 'Concurrent draw 3',
          },
        }),
      ]);

      const statuses = results.map((r) => r.statusCode).sort();
      expect(statuses).toEqual([201, 409, 409]);

      const balance = store.stockBalances.getByLocationAndMaterial(
        'WAREHOUSE',
        warehouse.id,
        material.id,
      );
      expect(balance?.onHandQty).toBe('40.0000');

      const ledgerSum = store.stockMovements
        .listByMaterial(material.id)
        .reduce((acc, m) => addQuantities(acc, m.quantityDelta), '0.0000');
      expect(ledgerSum).toBe('40.0000');
      expect(store.stockMovements.count()).toBe(2);
    } finally {
      await app.close();
    }
  });

  it('supports balance/movement filtering, date-range filtering, pagination, and read-only repos', async () => {
    const { app, store } = await createTestApp(true);
    try {
      expect('create' in store.stockBalances).toBe(false);
      expect('update' in store.stockBalances).toBe(false);
      expect('delete' in store.stockBalances).toBe(false);
      expect('update' in store.stockMovements).toBe(false);
      expect('delete' in store.stockMovements).toBe(false);

      const warehouse = store.warehouses.findOne((w) => w.warehouseCode === 'WH-CTR')!;
      const site = store.sites.findOne((s) => s.siteCode === 'SITE-SKY')!;
      const material = store.materials.findOne((m) => m.materialCode === 'MAT-CEM-001')!;

      const byWh = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/balances?warehouseId=${warehouse.id}&page=1&limit=2`,
      });
      expect(byWh.statusCode).toBe(200);
      expect(byWh.json().data).toHaveLength(2);
      expect(byWh.json().meta.total).toBe(5);

      const byId = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/balances/${byWh.json().data[0].id}`,
      });
      expect(byId.statusCode).toBe(200);
      expect(byId.json().id).toBe(byWh.json().data[0].id);

      const invalidLocFilter = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/balances?warehouseId=${warehouse.id}&siteId=${site.id}`,
      });
      expect(invalidLocFilter.statusCode).toBe(400);
      expect(invalidLocFilter.json().error.code).toBe('INVALID_LOCATION_FILTER');

      const today = new Date().toISOString().slice(0, 10);
      const movs = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/movements?materialId=${material.id}&movementType=OPENING&fromDate=${today}&toDate=${today}`,
      });
      expect(movs.statusCode).toBe(200);
      expect(movs.json().meta.total).toBe(1);

      const movById = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/movements/${movs.json().data[0].id}`,
      });
      expect(movById.statusCode).toBe(200);

      const emptyFuture = await app.inject({
        method: 'GET',
        url: '/api/v1/inventory/movements?fromDate=2099-01-01&toDate=2099-12-31',
      });
      expect(emptyFuture.statusCode).toBe(200);
      expect(emptyFuture.json().meta.total).toBe(0);

      // Direct edit endpoints must not exist
      const patchBalance = await app.inject({
        method: 'PATCH',
        url: `/api/v1/inventory/balances/${byWh.json().data[0].id}`,
        payload: { onHandQty: '9999' },
      });
      expect(patchBalance.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('provides dashboard-ready stock summaries without summing across different units', async () => {
    const { app, store } = await createTestApp(false);
    const { material, warehouse, site } = seedMinimalMasterData(store);
    try {
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'sum-1' },
        payload: {
          materialId: material.id,
          locationType: 'WAREHOUSE',
          locationId: warehouse.id,
          quantity: '20',
          reason: 'Summary test WH',
        },
      });
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/stock-in',
        headers: { 'idempotency-key': 'sum-2' },
        payload: {
          materialId: material.id,
          locationType: 'SITE',
          locationId: site.id,
          quantity: '15',
          reason: 'Summary test Site',
        },
      });

      const summary = getMaterialStockSummary(store, material.id);
      expect(summary.unit).toBe('bag');
      expect(summary.totalQty).toBe('35.0000');
      expect(summary.balances).toHaveLength(2);
      expect(getWarehouseStock(store, warehouse.id)).toHaveLength(1);
      expect(getSiteStock(store, site.id)).toHaveLength(1);
      expect(getTrackedBalanceCount(store)).toBe(2);

      // 35.0000 <= 50.0000 reorderLevel
      const lowStock = getLowStockCandidates(store);
      expect(lowStock).toHaveLength(1);
      expect(lowStock[0]).toMatchObject({
        materialId: material.id,
        unit: 'bag',
        totalQty: '35.0000',
        reorderLevel: '50.0000',
      });
    } finally {
      await app.close();
    }
  });
});
