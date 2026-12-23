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

async function seedWastageFixtures(app: Awaited<ReturnType<typeof buildApp>>, store: DataStore) {
  const category = store.materialCategories.create({ name: 'Civil', isActive: true });
  const cement = store.materials.create({
    materialCode: 'MAT-WAS-CEM',
    name: 'OPC 53 Cement',
    categoryId: category.id,
    unit: 'bag',
    isActive: true,
  });
  const tiles = store.materials.create({
    materialCode: 'MAT-WAS-TIL',
    name: 'Vitrified Tiles',
    categoryId: category.id,
    unit: 'sq_ft',
    isActive: true,
  });
  const site1 = store.sites.create({
    siteCode: 'SITE-WAS-1',
    name: 'Tower A',
    address: 'Sector 1',
    status: 'ACTIVE',
  });
  const site2 = store.sites.create({
    siteCode: 'SITE-WAS-2',
    name: 'Tower B',
    address: 'Sector 2',
    status: 'ACTIVE',
  });
  const onHoldSite = store.sites.create({
    siteCode: 'SITE-WAS-HOLD',
    name: 'Paused Site',
    address: 'Sector 3',
    status: 'ON_HOLD',
  });

  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/stock-in',
    headers: { 'idempotency-key': 'was-seed-cem' },
    payload: {
      materialId: cement.id,
      locationType: 'SITE',
      locationId: site1.id,
      quantity: '100',
      unitCost: '380',
      reason: 'Seed cement',
    },
  });
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/stock-in',
    headers: { 'idempotency-key': 'was-seed-til' },
    payload: {
      materialId: tiles.id,
      locationType: 'SITE',
      locationId: site1.id,
      quantity: '250.5',
      unitCost: '54',
      reason: 'Seed tiles',
    },
  });

  return { cement, tiles, site1, site2, onHoldSite };
}

describe('Material Wastage API (/api/v1/inventory/wastages)', () => {
  it('supports single & multi-item wastage, reduces total stock, and appends WASTAGE STOCK_OUT movements', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, tiles, site1 } = await seedWastageFixtures(app, store);

      const w1Res = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/wastages',
        headers: { 'idempotency-key': 'was-1' },
        payload: {
          siteId: site1.id,
          wastageDate: '2026-12-22',
          reason: 'SPOILED',
          description: 'Rainwater seepage damaged cement bags',
          actorId: 'site-eng-1',
          items: [{ materialId: cement.id, wastedQuantity: '8.25', reason: 'Water damaged' }],
        },
      });
      expect(w1Res.statusCode).toBe(201);
      const w1 = w1Res.json();
      expect(w1.wastage).toMatchObject({
        wastageNumber: 'WAS-000001',
        siteId: site1.id,
        reason: 'SPOILED',
        status: 'COMPLETED',
        actorId: 'site-eng-1',
      });
      expect(w1.movements[0]).toMatchObject({
        movementType: 'STOCK_OUT',
        direction: 'OUT',
        referenceType: 'WASTAGE',
        referenceId: w1.wastage.id,
        referenceNumber: 'WAS-000001',
        quantity: '8.2500',
        quantityDelta: '-8.2500',
      });

      const w2Res = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/wastages',
        headers: { 'idempotency-key': 'was-2' },
        payload: {
          siteId: site1.id,
          wastageDate: '2026-12-23',
          reason: 'BROKEN',
          items: [
            { materialId: cement.id, unit: 'bag', wastedQuantity: '1.75' },
            { materialId: tiles.id, unit: 'sq_ft', wastedQuantity: '20.5' },
          ],
        },
      });
      expect(w2Res.statusCode).toBe(201);
      expect(w2Res.json().wastage.wastageNumber).toBe('WAS-000002');
      expect(w2Res.json().movements).toHaveLength(2);

      // Total tracked stock reduced accurately
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, cement.id)?.onHandQty,
      ).toBe('90.0000');
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, tiles.id)?.onHandQty,
      ).toBe('230.0000');

      const detail = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/wastages/${w2Res.json().wastage.id}`,
      });
      expect(detail.statusCode).toBe(200);
      expect(detail.json().movements).toHaveLength(2);

      expect('create' in store.materialWastages).toBe(false);
      expect('update' in store.materialWastages).toBe(false);
      expect('delete' in store.materialWastages).toBe(false);
      expect(
        (
          await app.inject({
            method: 'DELETE',
            url: `/api/v1/inventory/wastages/${w1.wastage.id}`,
          })
        ).statusCode,
      ).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('rejects invalid wastage requests and fails atomically across multiple items', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, tiles, site1, onHoldSite } = await seedWastageFixtures(app, store);
      const missingId = '00000000-0000-4000-8000-000000000999';

      const cases: Array<{ name: string; payload: Record<string, unknown>; status: number }> = [
        {
          name: 'empty items',
          payload: { siteId: site1.id, wastageDate: '2026-12-22', reason: 'DAMAGED', items: [] },
          status: 400,
        },
        {
          name: 'duplicate materialId',
          payload: {
            siteId: site1.id,
            wastageDate: '2026-12-22',
            reason: 'DAMAGED',
            items: [
              { materialId: cement.id, wastedQuantity: '2' },
              { materialId: cement.id, wastedQuantity: '3' },
            ],
          },
          status: 400,
        },
        {
          name: 'invalid site',
          payload: {
            siteId: missingId,
            wastageDate: '2026-12-22',
            reason: 'DAMAGED',
            items: [{ materialId: cement.id, wastedQuantity: '2' }],
          },
          status: 400,
        },
        {
          name: 'on-hold site',
          payload: {
            siteId: onHoldSite.id,
            wastageDate: '2026-12-22',
            reason: 'DAMAGED',
            items: [{ materialId: cement.id, wastedQuantity: '2' }],
          },
          status: 409,
        },
        {
          name: 'invalid material',
          payload: {
            siteId: site1.id,
            wastageDate: '2026-12-22',
            reason: 'LOST',
            items: [{ materialId: missingId, wastedQuantity: '2' }],
          },
          status: 400,
        },
        {
          name: 'zero quantity',
          payload: {
            siteId: site1.id,
            wastageDate: '2026-12-22',
            reason: 'LOST',
            items: [{ materialId: cement.id, wastedQuantity: '0' }],
          },
          status: 400,
        },
        {
          name: 'negative quantity',
          payload: {
            siteId: site1.id,
            wastageDate: '2026-12-22',
            reason: 'LOST',
            items: [{ materialId: cement.id, wastedQuantity: '-5' }],
          },
          status: 400,
        },
        {
          name: 'atomic insufficient stock',
          payload: {
            siteId: site1.id,
            wastageDate: '2026-12-22',
            reason: 'HANDLING_ERROR',
            items: [
              { materialId: cement.id, wastedQuantity: '10' },
              { materialId: tiles.id, wastedQuantity: '9999' },
            ],
          },
          status: 409,
        },
      ];

      for (const tc of cases) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/inventory/wastages',
          headers: { 'idempotency-key': `was-fail-${tc.name}` },
          payload: tc.payload,
        });
        expect(res.statusCode, tc.name).toBe(tc.status);
      }

      expect(store.materialWastages.count()).toBe(0);
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, cement.id)?.onHandQty,
      ).toBe('100.0000');
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, tiles.id)?.onHandQty,
      ).toBe('250.5000');
    } finally {
      await app.close();
    }
  });

  it('enforces idempotency, coordinates with consumption/transfers, and supports filters & pagination', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, tiles, site1, site2 } = await seedWastageFixtures(app, store);
      const payload = {
        siteId: site1.id,
        wastageDate: '2026-12-22',
        reason: 'DAMAGED',
        items: [{ materialId: cement.id, wastedQuantity: '15' }],
      };

      const [w1, w2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/wastages',
          headers: { 'idempotency-key': 'was-idem-1' },
          payload,
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/wastages',
          headers: { 'idempotency-key': 'was-idem-1' },
          payload,
        }),
      ]);
      expect([w1.statusCode, w2.statusCode].sort()).toEqual([200, 201]);
      expect(w1.json().wastage.id).toBe(w2.json().wastage.id);

      const conflict = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/wastages',
        headers: { 'idempotency-key': 'was-idem-1' },
        payload: { ...payload, reason: 'LOST' },
      });
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json().error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

      // Concurrent wastage (40) + consumption (40) + transfer (30) from 85 remaining
      const coord = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/wastages',
          headers: { 'idempotency-key': 'was-coord-1' },
          payload: {
            siteId: site1.id,
            wastageDate: '2026-12-22',
            reason: 'LOST',
            items: [{ materialId: cement.id, wastedQuantity: '40' }],
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/consumptions',
          headers: { 'idempotency-key': 'was-coord-con' },
          payload: {
            siteId: site1.id,
            consumptionDate: '2026-12-22',
            items: [{ materialId: cement.id, consumedQuantity: '40' }],
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/transfers',
          headers: { 'idempotency-key': 'was-coord-trf' },
          payload: {
            materialId: cement.id,
            quantity: '30',
            sourceLocationType: 'SITE',
            sourceLocationId: site1.id,
            destinationLocationType: 'SITE',
            destinationLocationId: site2.id,
            reason: 'Share',
          },
        }),
      ]);
      expect(coord.some((r) => r.statusCode === 409)).toBe(true);
      const balanceSum = store.stockBalances
        .listByMaterial(cement.id)
        .reduce((acc, b) => addQuantities(acc, b.onHandQty), '0.0000');
      const ledgerSum = store.stockMovements
        .listByMaterial(cement.id)
        .reduce((acc, m) => addQuantities(acc, m.quantityDelta), '0.0000');
      expect(balanceSum).toBe(ledgerSum);

      // List filters & pagination
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/wastages',
        headers: { 'idempotency-key': 'was-list-2' },
        payload: {
          siteId: site1.id,
          wastageDate: '2026-12-25',
          reason: 'BROKEN',
          items: [{ materialId: tiles.id, wastedQuantity: '10' }],
        },
      });
      expect(
        (
          await app.inject({
            method: 'GET',
            url: `/api/v1/inventory/wastages?siteId=${site1.id}&reason=BROKEN&materialId=${tiles.id}&fromDate=2026-12-24&toDate=2026-12-26`,
          })
        ).json().meta.total,
      ).toBe(1);
      expect(
        (await app.inject({ method: 'GET', url: '/api/v1/inventory/wastages?q=was-000001' })).json()
          .meta.total,
      ).toBe(1);
    } finally {
      await app.close();
    }
  });
});
