import { describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { parseApiEnv } from '../../config/env.js';
import { addQuantities } from '../../lib/quantity.js';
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

async function seedReturnFixtures(app: Awaited<ReturnType<typeof buildApp>>, store: DataStore) {
  const category = store.materialCategories.create({ name: 'Civil', isActive: true });
  const cement = store.materials.create({
    materialCode: 'MAT-RET-CEM',
    name: 'OPC 53 Cement',
    categoryId: category.id,
    unit: 'bag',
    isActive: true,
  });
  const sand = store.materials.create({
    materialCode: 'MAT-RET-SND',
    name: 'M-Sand',
    categoryId: category.id,
    unit: 'cft',
    isActive: true,
  });
  const inactiveMaterial = store.materials.create({
    materialCode: 'MAT-RET-OFF',
    name: 'Inactive Item',
    categoryId: category.id,
    unit: 'bag',
    isActive: false,
  });
  const warehouse = store.warehouses.create({
    warehouseCode: 'WH-RET-1',
    name: 'Central Yard',
    address: 'Plot 1',
    isActive: true,
  });
  const inactiveWarehouse = store.warehouses.create({
    warehouseCode: 'WH-RET-OFF',
    name: 'Closed Yard',
    address: 'Plot 9',
    isActive: false,
  });
  const site1 = store.sites.create({
    siteCode: 'SITE-RET-1',
    name: 'Tower A',
    address: 'Sector 1',
    status: 'ACTIVE',
  });
  const site2 = store.sites.create({
    siteCode: 'SITE-RET-2',
    name: 'Tower B',
    address: 'Sector 2',
    status: 'ACTIVE',
  });
  const onHoldSite = store.sites.create({
    siteCode: 'SITE-RET-HOLD',
    name: 'Paused Site',
    address: 'Sector 3',
    status: 'ON_HOLD',
  });

  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/stock-in',
    headers: { 'idempotency-key': 'ret-seed-cem' },
    payload: {
      materialId: cement.id,
      locationType: 'SITE',
      locationId: site1.id,
      quantity: '100.5',
      unitCost: '385',
      reason: 'Seed site cement',
    },
  });
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/stock-in',
    headers: { 'idempotency-key': 'ret-seed-snd' },
    payload: {
      materialId: sand.id,
      locationType: 'SITE',
      locationId: site1.id,
      quantity: '300.25',
      unitCost: '50',
      reason: 'Seed site sand',
    },
  });

  return { cement, sand, inactiveMaterial, warehouse, inactiveWarehouse, site1, site2, onHoldSite };
}

describe('Material Returns API (/api/v1/inventory/returns)', () => {
  it('supports single & multi-item returns with paired movements and unchanged total stock', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, sand, warehouse, site1 } = await seedReturnFixtures(app, store);

      // Single-item return
      const r1Res = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/returns',
        headers: { 'idempotency-key': 'ret-1' },
        payload: {
          sourceSiteId: site1.id,
          destinationWarehouseId: warehouse.id,
          returnDate: '2026-12-22',
          reason: 'UNUSED_MATERIAL',
          notes: 'Leftover after slab casting',
          actorId: 'storekeeper-1',
          items: [{ materialId: cement.id, returnedQuantity: '25.25' }],
        },
      });
      expect(r1Res.statusCode).toBe(201);
      const r1 = r1Res.json();
      expect(r1.idempotentReplay).toBe(false);
      expect(r1.materialReturn).toMatchObject({
        returnNumber: 'RET-000001',
        sourceSiteId: site1.id,
        destinationWarehouseId: warehouse.id,
        reason: 'UNUSED_MATERIAL',
        status: 'COMPLETED',
        actorId: 'storekeeper-1',
      });
      expect(r1.movements).toHaveLength(2);
      const outMov = r1.movements.find((m: { direction: string }) => m.direction === 'OUT');
      const inMov = r1.movements.find((m: { direction: string }) => m.direction === 'IN');
      expect(outMov).toMatchObject({
        movementType: 'STOCK_OUT',
        locationType: 'SITE',
        locationId: site1.id,
        quantity: '25.2500',
        quantityDelta: '-25.2500',
        referenceType: 'RETURN',
        referenceId: r1.materialReturn.id,
        referenceNumber: 'RET-000001',
      });
      expect(inMov).toMatchObject({
        movementType: 'STOCK_IN',
        locationType: 'WAREHOUSE',
        locationId: warehouse.id,
        quantity: '25.2500',
        quantityDelta: '25.2500',
        referenceType: 'RETURN',
        referenceId: r1.materialReturn.id,
        referenceNumber: 'RET-000001',
      });

      // Multi-item return
      const r2Res = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/returns',
        headers: { 'idempotency-key': 'ret-2' },
        payload: {
          sourceSiteId: site1.id,
          destinationWarehouseId: warehouse.id,
          returnDate: '2026-12-23',
          reason: 'PROJECT_COMPLETED',
          items: [
            { materialId: cement.id, unit: 'bag', returnedQuantity: '10.25' },
            { materialId: sand.id, unit: 'cft', returnedQuantity: '100.25' },
          ],
        },
      });
      expect(r2Res.statusCode).toBe(201);
      expect(r2Res.json().materialReturn.returnNumber).toBe('RET-000002');
      expect(r2Res.json().movements).toHaveLength(4);

      // Balances updated accurately & total unchanged
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, cement.id)?.onHandQty,
      ).toBe('65.0000');
      expect(
        store.stockBalances.getByLocationAndMaterial('WAREHOUSE', warehouse.id, cement.id)
          ?.onHandQty,
      ).toBe('35.5000');
      expect(
        store.stockBalances.getByLocationAndMaterial('WAREHOUSE', warehouse.id, cement.id)
          ?.avgUnitCost,
      ).toBe('385.0000');
      const cementTotal = store.stockBalances
        .listByMaterial(cement.id)
        .reduce((acc, b) => addQuantities(acc, b.onHandQty), '0.0000');
      expect(cementTotal).toBe('100.5000');
      const sandTotal = store.stockBalances
        .listByMaterial(sand.id)
        .reduce((acc, b) => addQuantities(acc, b.onHandQty), '0.0000');
      expect(sandTotal).toBe('300.2500');

      // Detail endpoint & immutability
      const detail = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/returns/${r2Res.json().materialReturn.id}`,
      });
      expect(detail.statusCode).toBe(200);
      expect(detail.json().movements).toHaveLength(4);

      expect('create' in store.materialReturns).toBe(false);
      expect('update' in store.materialReturns).toBe(false);
      expect('delete' in store.materialReturns).toBe(false);
      expect(
        (
          await app.inject({
            method: 'DELETE',
            url: `/api/v1/inventory/returns/${r1.materialReturn.id}`,
          })
        ).statusCode,
      ).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('rejects invalid returns and fails atomically across multiple items', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, sand, inactiveMaterial, warehouse, inactiveWarehouse, site1, onHoldSite } =
        await seedReturnFixtures(app, store);
      const missingId = '00000000-0000-4000-8000-000000000999';

      const cases: Array<{ name: string; payload: Record<string, unknown>; status: number }> = [
        {
          name: 'empty items',
          payload: {
            sourceSiteId: site1.id,
            destinationWarehouseId: warehouse.id,
            returnDate: '2026-12-22',
            reason: 'OTHER',
            items: [],
          },
          status: 400,
        },
        {
          name: 'duplicate materialId',
          payload: {
            sourceSiteId: site1.id,
            destinationWarehouseId: warehouse.id,
            returnDate: '2026-12-22',
            reason: 'OTHER',
            items: [
              { materialId: cement.id, returnedQuantity: '5' },
              { materialId: cement.id, returnedQuantity: '5' },
            ],
          },
          status: 400,
        },
        {
          name: 'invalid site',
          payload: {
            sourceSiteId: missingId,
            destinationWarehouseId: warehouse.id,
            returnDate: '2026-12-22',
            reason: 'OTHER',
            items: [{ materialId: cement.id, returnedQuantity: '5' }],
          },
          status: 400,
        },
        {
          name: 'on-hold site',
          payload: {
            sourceSiteId: onHoldSite.id,
            destinationWarehouseId: warehouse.id,
            returnDate: '2026-12-22',
            reason: 'OTHER',
            items: [{ materialId: cement.id, returnedQuantity: '5' }],
          },
          status: 409,
        },
        {
          name: 'invalid warehouse',
          payload: {
            sourceSiteId: site1.id,
            destinationWarehouseId: missingId,
            returnDate: '2026-12-22',
            reason: 'OTHER',
            items: [{ materialId: cement.id, returnedQuantity: '5' }],
          },
          status: 400,
        },
        {
          name: 'inactive warehouse',
          payload: {
            sourceSiteId: site1.id,
            destinationWarehouseId: inactiveWarehouse.id,
            returnDate: '2026-12-22',
            reason: 'OTHER',
            items: [{ materialId: cement.id, returnedQuantity: '5' }],
          },
          status: 409,
        },
        {
          name: 'inactive material',
          payload: {
            sourceSiteId: site1.id,
            destinationWarehouseId: warehouse.id,
            returnDate: '2026-12-22',
            reason: 'OTHER',
            items: [{ materialId: inactiveMaterial.id, returnedQuantity: '5' }],
          },
          status: 409,
        },
        {
          name: 'unit mismatch',
          payload: {
            sourceSiteId: site1.id,
            destinationWarehouseId: warehouse.id,
            returnDate: '2026-12-22',
            reason: 'OTHER',
            items: [{ materialId: cement.id, unit: 'kg', returnedQuantity: '5' }],
          },
          status: 400,
        },
        {
          name: 'atomic insufficient stock',
          payload: {
            sourceSiteId: site1.id,
            destinationWarehouseId: warehouse.id,
            returnDate: '2026-12-22',
            reason: 'EXCESS_MATERIAL',
            items: [
              { materialId: cement.id, returnedQuantity: '10' },
              { materialId: sand.id, returnedQuantity: '9999' },
            ],
          },
          status: 409,
        },
      ];

      for (const tc of cases) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/inventory/returns',
          headers: { 'idempotency-key': `ret-fail-${tc.name}` },
          payload: tc.payload,
        });
        expect(res.statusCode, tc.name).toBe(tc.status);
      }

      expect(store.materialReturns.count()).toBe(0);
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, cement.id)?.onHandQty,
      ).toBe('100.5000');
      expect(
        store.stockBalances.getByLocationAndMaterial('WAREHOUSE', warehouse.id, cement.id),
      ).toBeNull();
    } finally {
      await app.close();
    }
  });

  it('enforces idempotency, coordinates with stock-out/transfers, and supports filters & pagination', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, sand, warehouse, site1, site2 } = await seedReturnFixtures(app, store);
      const payload = {
        sourceSiteId: site1.id,
        destinationWarehouseId: warehouse.id,
        returnDate: '2026-12-22',
        reason: 'UNUSED_MATERIAL',
        items: [{ materialId: cement.id, returnedQuantity: '20' }],
      };

      // Concurrent duplicate retry
      const [r1, r2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/returns',
          headers: { 'idempotency-key': 'ret-idem-1' },
          payload,
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/returns',
          headers: { 'idempotency-key': 'ret-idem-1' },
          payload,
        }),
      ]);
      expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 201]);
      expect(r1.json().materialReturn.id).toBe(r2.json().materialReturn.id);

      // Reused key with different payload -> 409
      const conflict = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/returns',
        headers: { 'idempotency-key': 'ret-idem-1' },
        payload: { ...payload, reason: 'WRONG_DELIVERY' },
      });
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json().error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

      // Concurrent return (50) + stock-out (50) + transfer (10) from remaining 80.5 -> never negative
      const race = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/returns',
          headers: { 'idempotency-key': 'ret-race-1' },
          payload: {
            sourceSiteId: site1.id,
            destinationWarehouseId: warehouse.id,
            returnDate: '2026-12-22',
            reason: 'EXCESS_MATERIAL',
            items: [{ materialId: cement.id, returnedQuantity: '50' }],
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/stock-out',
          headers: { 'idempotency-key': 'ret-race-out' },
          payload: {
            materialId: cement.id,
            locationType: 'SITE',
            locationId: site1.id,
            quantity: '50',
            reason: 'Concurrent draw',
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/transfers',
          headers: { 'idempotency-key': 'ret-race-trf' },
          payload: {
            materialId: cement.id,
            quantity: '10',
            sourceLocationType: 'SITE',
            sourceLocationId: site1.id,
            destinationLocationType: 'SITE',
            destinationLocationId: site2.id,
            reason: 'Concurrent share',
          },
        }),
      ]);
      expect(race.some((r) => r.statusCode === 409)).toBe(true);
      const site1Qty = Number(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, cement.id)?.onHandQty,
      );
      expect(site1Qty).toBeGreaterThanOrEqual(0);

      // List filtering, search & pagination
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/returns',
        headers: { 'idempotency-key': 'ret-list-2' },
        payload: {
          sourceSiteId: site1.id,
          destinationWarehouseId: warehouse.id,
          returnDate: '2026-12-24',
          reason: 'WRONG_DELIVERY',
          items: [{ materialId: sand.id, returnedQuantity: '10' }],
        },
      });
      const byReason = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/returns?siteId=${site1.id}&warehouseId=${warehouse.id}&reason=WRONG_DELIVERY`,
      });
      expect(byReason.statusCode).toBe(200);
      expect(byReason.json().meta.total).toBe(1);

      expect(
        (
          await app.inject({
            method: 'GET',
            url: `/api/v1/inventory/returns?materialId=${sand.id}`,
          })
        ).json().meta.total,
      ).toBe(1);
      expect(
        (
          await app.inject({
            method: 'GET',
            url: '/api/v1/inventory/returns?fromDate=2026-12-23&toDate=2026-12-25',
          })
        ).json().meta.total,
      ).toBe(1);
      expect(
        (await app.inject({ method: 'GET', url: '/api/v1/inventory/returns?q=ret-000001' })).json()
          .meta.total,
      ).toBe(1);
    } finally {
      await app.close();
    }
  });
});
