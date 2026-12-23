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

async function seedConsumptionFixtures(
  app: Awaited<ReturnType<typeof buildApp>>,
  store: DataStore,
) {
  const category = store.materialCategories.create({ name: 'Civil', isActive: true });
  const cement = store.materials.create({
    materialCode: 'MAT-CON-CEM',
    name: 'OPC 53 Cement',
    categoryId: category.id,
    unit: 'bag',
    isActive: true,
  });
  const sand = store.materials.create({
    materialCode: 'MAT-CON-SND',
    name: 'M-Sand',
    categoryId: category.id,
    unit: 'cft',
    isActive: true,
  });
  const inactiveMaterial = store.materials.create({
    materialCode: 'MAT-CON-OFF',
    name: 'Inactive Item',
    categoryId: category.id,
    unit: 'bag',
    isActive: false,
  });
  const supplier = store.suppliers.create({
    supplierCode: 'SUP-CON-1',
    name: 'Apex Supply',
    phone: '+91-98000-30001',
    isActive: true,
  });
  const warehouse = store.warehouses.create({
    warehouseCode: 'WH-CON-1',
    name: 'Main Yard',
    address: 'Plot 1',
    isActive: true,
  });
  const site1 = store.sites.create({
    siteCode: 'SITE-CON-1',
    name: 'Tower Alpha',
    address: 'Sector 1',
    status: 'ACTIVE',
  });
  const site2 = store.sites.create({
    siteCode: 'SITE-CON-2',
    name: 'Tower Beta',
    address: 'Sector 2',
    status: 'ACTIVE',
  });
  const onHoldSite = store.sites.create({
    siteCode: 'SITE-CON-HOLD',
    name: 'Paused Site',
    address: 'Sector 3',
    status: 'ON_HOLD',
  });

  // Put stock at site1 via stock-in (cement: 100.5000, sand: 500.2500)
  await app.inject({
    method: 'POST',
    url: '/api/v1/inventory/stock-in',
    headers: { 'idempotency-key': 'con-seed-cem' },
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
    headers: { 'idempotency-key': 'con-seed-snd' },
    payload: {
      materialId: sand.id,
      locationType: 'SITE',
      locationId: site1.id,
      quantity: '500.25',
      unitCost: '48',
      reason: 'Seed site sand',
    },
  });

  return { cement, sand, inactiveMaterial, supplier, warehouse, site1, site2, onHoldSite };
}

describe('Material Consumptions API (/api/v1/inventory/consumptions)', () => {
  it('supports single and multi-item consumption with exact decimals, STOCK_OUT ledger, and details', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, sand, site1 } = await seedConsumptionFixtures(app, store);

      // Single-material consumption
      const c1Res = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/consumptions',
        headers: { 'idempotency-key': 'con-1' },
        payload: {
          siteId: site1.id,
          consumptionDate: '2026-12-22',
          workDescription: 'Ground floor column casting',
          referenceNumber: 'LOG-001',
          notes: 'Shift A',
          actorId: 'site-eng-1',
          items: [{ materialId: cement.id, consumedQuantity: '20.2', reason: 'Concrete mix' }],
        },
      });
      expect(c1Res.statusCode).toBe(201);
      const c1 = c1Res.json();
      expect(c1.idempotentReplay).toBe(false);
      expect(c1.consumption).toMatchObject({
        consumptionNumber: 'CON-000001',
        siteId: site1.id,
        status: 'COMPLETED',
        referenceNumber: 'LOG-001',
        actorId: 'site-eng-1',
      });
      expect(c1.consumption.items[0]).toMatchObject({
        materialId: cement.id,
        materialCodeSnapshot: 'MAT-CON-CEM',
        materialNameSnapshot: 'OPC 53 Cement',
        unit: 'bag',
        consumedQuantity: '20.2000',
        movementId: c1.movements[0].id,
      });
      expect(c1.movements[0]).toMatchObject({
        movementType: 'STOCK_OUT',
        direction: 'OUT',
        locationType: 'SITE',
        locationId: site1.id,
        quantity: '20.2000',
        quantityDelta: '-20.2000',
        referenceType: 'CONSUMPTION',
        referenceId: c1.consumption.id,
        referenceNumber: 'CON-000001',
      });

      // Multi-material consumption
      const c2Res = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/consumptions',
        headers: { 'idempotency-key': 'con-2' },
        payload: {
          siteId: site1.id,
          consumptionDate: '2026-12-22',
          workDescription: 'Plastering Wing A',
          items: [
            { materialId: cement.id, unit: 'bag', consumedQuantity: '10.1' },
            { materialId: sand.id, unit: 'cft', consumedQuantity: '100.25' },
          ],
        },
      });
      expect(c2Res.statusCode).toBe(201);
      expect(c2Res.json().consumption.consumptionNumber).toBe('CON-000002');
      expect(c2Res.json().movements).toHaveLength(2);

      // Exact site balances
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, cement.id)?.onHandQty,
      ).toBe('70.2000'); // 100.5 - 20.2 - 10.1
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, sand.id)?.onHandQty,
      ).toBe('400.0000'); // 500.25 - 100.25

      // Detail endpoint returns linked movements & snapshots
      const detail = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/consumptions/${c2Res.json().consumption.id}`,
      });
      expect(detail.statusCode).toBe(200);
      expect(detail.json().movements).toHaveLength(2);

      // Read-only repository & no DELETE route
      expect('create' in store.materialConsumptions).toBe(false);
      expect('update' in store.materialConsumptions).toBe(false);
      expect('delete' in store.materialConsumptions).toBe(false);
      expect(
        (
          await app.inject({
            method: 'DELETE',
            url: `/api/v1/inventory/consumptions/${c1.consumption.id}`,
          })
        ).statusCode,
      ).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('rejects invalid requests and rolls back atomically when any item fails', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, sand, inactiveMaterial, site1, onHoldSite } = await seedConsumptionFixtures(
        app,
        store,
      );
      const missingId = '00000000-0000-4000-8000-000000000999';

      const cases: Array<{ name: string; payload: Record<string, unknown>; status: number }> = [
        {
          name: 'empty items',
          payload: { siteId: site1.id, consumptionDate: '2026-12-22', items: [] },
          status: 400,
        },
        {
          name: 'duplicate materialId',
          payload: {
            siteId: site1.id,
            consumptionDate: '2026-12-22',
            items: [
              { materialId: cement.id, consumedQuantity: '5' },
              { materialId: cement.id, consumedQuantity: '5' },
            ],
          },
          status: 400,
        },
        {
          name: 'invalid site',
          payload: {
            siteId: missingId,
            consumptionDate: '2026-12-22',
            items: [{ materialId: cement.id, consumedQuantity: '5' }],
          },
          status: 400,
        },
        {
          name: 'on-hold site',
          payload: {
            siteId: onHoldSite.id,
            consumptionDate: '2026-12-22',
            items: [{ materialId: cement.id, consumedQuantity: '5' }],
          },
          status: 409,
        },
        {
          name: 'invalid material',
          payload: {
            siteId: site1.id,
            consumptionDate: '2026-12-22',
            items: [{ materialId: missingId, consumedQuantity: '5' }],
          },
          status: 400,
        },
        {
          name: 'inactive material',
          payload: {
            siteId: site1.id,
            consumptionDate: '2026-12-22',
            items: [{ materialId: inactiveMaterial.id, consumedQuantity: '5' }],
          },
          status: 409,
        },
        {
          name: 'unit mismatch',
          payload: {
            siteId: site1.id,
            consumptionDate: '2026-12-22',
            items: [{ materialId: cement.id, unit: 'kg', consumedQuantity: '5' }],
          },
          status: 400,
        },
        {
          name: 'zero quantity',
          payload: {
            siteId: site1.id,
            consumptionDate: '2026-12-22',
            items: [{ materialId: cement.id, consumedQuantity: '0' }],
          },
          status: 400,
        },
        {
          name: 'negative quantity',
          payload: {
            siteId: site1.id,
            consumptionDate: '2026-12-22',
            items: [{ materialId: cement.id, consumedQuantity: '-5' }],
          },
          status: 400,
        },
        {
          name: 'atomic failure: valid cement + insufficient sand',
          payload: {
            siteId: site1.id,
            consumptionDate: '2026-12-22',
            items: [
              { materialId: cement.id, consumedQuantity: '10' },
              { materialId: sand.id, consumedQuantity: '9999' },
            ],
          },
          status: 409,
        },
      ];

      for (const tc of cases) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/inventory/consumptions',
          headers: { 'idempotency-key': `fail-${tc.name}` },
          payload: tc.payload,
        });
        expect(res.statusCode, tc.name).toBe(tc.status);
      }

      // Zero partial changes
      expect(store.materialConsumptions.count()).toBe(0);
      expect(store.stockMovements.count()).toBe(2); // only the 2 initial seeds
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, cement.id)?.onHandQty,
      ).toBe('100.5000');
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, sand.id)?.onHandQty,
      ).toBe('500.2500');
    } finally {
      await app.close();
    }
  });

  it('enforces sequential, conflicting, and concurrent idempotency', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, site1 } = await seedConsumptionFixtures(app, store);
      const payload = {
        siteId: site1.id,
        consumptionDate: '2026-12-22',
        items: [{ materialId: cement.id, consumedQuantity: '25' }],
      };

      const [r1, r2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/consumptions',
          headers: { 'idempotency-key': 'con-idem-1' },
          payload,
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/consumptions',
          headers: { 'idempotency-key': 'con-idem-1' },
          payload,
        }),
      ]);
      expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 201]);
      expect(r1.json().consumption.id).toBe(r2.json().consumption.id);
      expect(store.materialConsumptions.count()).toBe(1);

      const replay = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/consumptions',
        headers: { 'idempotency-key': 'con-idem-1' },
        payload,
      });
      expect(replay.statusCode).toBe(200);
      expect(replay.json().idempotentReplay).toBe(true);

      const conflict = await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/consumptions',
        headers: { 'idempotency-key': 'con-idem-1' },
        payload: { ...payload, items: [{ materialId: cement.id, consumedQuantity: '10' }] },
      });
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json().error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
    } finally {
      await app.close();
    }
  });

  it('prevents concurrent over-consumption and coordinates safely with transfers and GRN', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, supplier, site1, site2 } = await seedConsumptionFixtures(app, store);

      // Prepare an ordered PO delivering 20 bags of cement to site1
      const poRes = await app.inject({
        method: 'POST',
        url: '/api/v1/purchase-orders',
        payload: {
          supplierId: supplier.id,
          destinationLocationType: 'SITE',
          destinationLocationId: site1.id,
          orderDate: '2026-12-22',
          items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '20', unitCost: '390' }],
        },
      });
      const orderedPo = (
        await app.inject({
          method: 'POST',
          url: `/api/v1/purchase-orders/${poRes.json().id}/order`,
        })
      ).json();

      // 1. Two concurrent consumptions of 60 each from 100.5 -> only one succeeds
      const race = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/consumptions',
          headers: { 'idempotency-key': 'race-con-1' },
          payload: {
            siteId: site1.id,
            consumptionDate: '2026-12-22',
            items: [{ materialId: cement.id, consumedQuantity: '60' }],
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/consumptions',
          headers: { 'idempotency-key': 'race-con-2' },
          payload: {
            siteId: site1.id,
            consumptionDate: '2026-12-22',
            items: [{ materialId: cement.id, consumedQuantity: '60' }],
          },
        }),
      ]);
      expect(race.map((r) => r.statusCode).sort()).toEqual([201, 409]);
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site1.id, cement.id)?.onHandQty,
      ).toBe('40.5000');

      // 2. Concurrent consumption (10) + transfer to site2 (15) + GRN receipt (20)
      const coord = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/consumptions',
          headers: { 'idempotency-key': 'coord-con' },
          payload: {
            siteId: site1.id,
            consumptionDate: '2026-12-22',
            items: [{ materialId: cement.id, consumedQuantity: '10' }],
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/transfers',
          headers: { 'idempotency-key': 'coord-con-trf' },
          payload: {
            materialId: cement.id,
            quantity: '15',
            sourceLocationType: 'SITE',
            sourceLocationId: site1.id,
            destinationLocationType: 'SITE',
            destinationLocationId: site2.id,
            reason: 'Share to Tower Beta',
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/goods-receipts',
          headers: { 'idempotency-key': 'coord-con-grn' },
          payload: {
            purchaseOrderId: orderedPo.id,
            receivedDate: '2026-12-22',
            items: [{ purchaseOrderItemId: orderedPo.items[0].id, receivedQuantity: '20' }],
          },
        }),
      ]);
      expect(coord.every((r) => r.statusCode === 201)).toBe(true);

      const balanceTotal = store.stockBalances
        .listByMaterial(cement.id)
        .reduce((acc, b) => addQuantities(acc, b.onHandQty), '0.0000');
      const ledgerTotal = store.stockMovements
        .listByMaterial(cement.id)
        .reduce((acc, m) => addQuantities(acc, m.quantityDelta), '0.0000');
      expect(balanceTotal).toBe('50.5000'); // 40.5 - 10 + 20 = 50.5
      expect(ledgerTotal).toBe('50.5000');
    } finally {
      await app.close();
    }
  });

  it('supports list filters, search, sorting, pagination, and blocks deleting referenced materials', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, sand, site1 } = await seedConsumptionFixtures(app, store);

      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/consumptions',
        headers: { 'idempotency-key': 'list-c1' },
        payload: {
          siteId: site1.id,
          consumptionDate: '2026-12-20',
          referenceNumber: 'SHIFT-MORNING',
          items: [{ materialId: cement.id, consumedQuantity: '10' }],
        },
      });
      await app.inject({
        method: 'POST',
        url: '/api/v1/inventory/consumptions',
        headers: { 'idempotency-key': 'list-c2' },
        payload: {
          siteId: site1.id,
          consumptionDate: '2026-12-22',
          referenceNumber: 'SHIFT-EVENING',
          items: [{ materialId: sand.id, consumedQuantity: '25' }],
        },
      });

      const bySite = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/consumptions?siteId=${site1.id}`,
      });
      expect(bySite.statusCode).toBe(200);
      expect(bySite.json().meta.total).toBe(2);

      const byMatDate = await app.inject({
        method: 'GET',
        url: `/api/v1/inventory/consumptions?materialId=${sand.id}&fromDate=2026-12-21&toDate=2026-12-23`,
      });
      expect(byMatDate.statusCode).toBe(200);
      expect(byMatDate.json().meta.total).toBe(1);

      expect(
        (
          await app.inject({ method: 'GET', url: '/api/v1/inventory/consumptions?q=con-000001' })
        ).json().meta.total,
      ).toBe(1);
      expect(
        (
          await app.inject({ method: 'GET', url: '/api/v1/inventory/consumptions?q=evening' })
        ).json().meta.total,
      ).toBe(1);

      const paged = await app.inject({
        method: 'GET',
        url: '/api/v1/inventory/consumptions?sort=consumptionNumber&order=asc&page=1&limit=1',
      });
      expect(paged.statusCode).toBe(200);
      expect(paged.json().data[0].consumptionNumber).toBe('CON-000001');
      expect(paged.json().meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

      // Material deletion blocked when consumption history exists
      const delMat = await app.inject({
        method: 'DELETE',
        url: `/api/v1/materials/${cement.id}`,
      });
      expect(delMat.statusCode).toBe(409);
      expect(delMat.json().error.code).toBe('MATERIAL_IN_USE');
      expect(delMat.json().error.details.hasConsumptions).toBe(true);
    } finally {
      await app.close();
    }
  });
});
