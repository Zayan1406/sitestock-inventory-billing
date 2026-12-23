import { describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { parseApiEnv } from '../../config/env.js';
import { ConflictError } from '../../lib/errors.js';
import { createDataStore, type DataStore } from '../../store/index.js';
import { attachTestAuth } from '../../test/auth-test-helper.js';
import { cancelPurchaseOrder } from './purchase-orders.service.js';

async function createTestApp(loadDemoData = false) {
  const store = createDataStore();
  const app = await buildApp(
    parseApiEnv({ NODE_ENV: 'test', LOAD_DEMO_DATA: loadDemoData ? 'true' : 'false' }),
    { store },
  );
  attachTestAuth(app, store, 'ADMIN');
  return { app, store };
}

function seedPoFixtures(store: DataStore) {
  const category = store.materialCategories.create({ name: 'Cement & Steel', isActive: true });
  const cement = store.materials.create({
    materialCode: 'MAT-PO-CEM',
    name: 'OPC 53 Cement',
    categoryId: category.id,
    unit: 'bag',
    isActive: true,
  });
  const rebar = store.materials.create({
    materialCode: 'MAT-PO-STL',
    name: 'TMT Rebar 12mm',
    categoryId: category.id,
    unit: 'metric_tonne',
    isActive: true,
  });
  const inactiveMaterial = store.materials.create({
    materialCode: 'MAT-PO-OFF',
    name: 'Old Material',
    categoryId: category.id,
    unit: 'bag',
    isActive: false,
  });
  const supplier = store.suppliers.create({
    supplierCode: 'SUP-PO-1',
    name: 'Apex Builders Supply',
    phone: '+91-98000-10001',
    isActive: true,
  });
  const inactiveSupplier = store.suppliers.create({
    supplierCode: 'SUP-PO-OFF',
    name: 'Inactive Vendor',
    phone: '+91-98000-10002',
    isActive: false,
  });
  const warehouse = store.warehouses.create({
    warehouseCode: 'WH-PO-1',
    name: 'Central Yard',
    address: 'Plot 1',
    isActive: true,
  });
  const inactiveWarehouse = store.warehouses.create({
    warehouseCode: 'WH-PO-OFF',
    name: 'Closed Yard',
    address: 'Plot 9',
    isActive: false,
  });
  const site = store.sites.create({
    siteCode: 'SITE-PO-1',
    name: 'Skyline Tower',
    address: 'Sector 1',
    status: 'ACTIVE',
  });
  const onHoldSite = store.sites.create({
    siteCode: 'SITE-PO-HOLD',
    name: 'Paused Tower',
    address: 'Sector 2',
    status: 'ON_HOLD',
  });
  return {
    cement,
    rebar,
    inactiveMaterial,
    supplier,
    inactiveSupplier,
    warehouse,
    inactiveWarehouse,
    site,
    onHoldSite,
  };
}

describe('Purchase Orders API (/api/v1/purchase-orders)', () => {
  it('creates a valid multi-item DRAFT PO with exact decimal totals and master snapshots', async () => {
    const { app, store } = await createTestApp(false);
    const { cement, rebar, supplier, warehouse } = seedPoFixtures(store);
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/purchase-orders',
        payload: {
          supplierId: supplier.id,
          destinationLocationType: 'WAREHOUSE',
          destinationLocationId: warehouse.id,
          orderDate: '2026-12-21',
          expectedDeliveryDate: '2026-12-28',
          currencyCode: 'INR',
          notes: 'Deliver before noon',
          actorId: 'procurement-1',
          items: [
            {
              materialId: cement.id,
              unit: 'bag',
              orderedQuantity: '100.25',
              unitCost: '385.5', // 100.25 * 385.5 = 38646.375 -> 38646.38 half-up
            },
            {
              materialId: rebar.id,
              unit: 'metric_tonne',
              orderedQuantity: '2.5',
              unitCost: '58000', // 145000.00
            },
          ],
        },
      });
      expect(res.statusCode).toBe(201);
      const po = res.json();
      expect(po).toMatchObject({
        poNumber: 'PO-000001',
        supplierId: supplier.id,
        destinationLocationType: 'WAREHOUSE',
        destinationLocationId: warehouse.id,
        status: 'DRAFT',
        currencyCode: 'INR',
        subtotal: '183646.38',
        actorId: 'procurement-1',
      });
      expect(po.items).toHaveLength(2);
      expect(po.items[0]).toMatchObject({
        materialId: cement.id,
        materialCodeSnapshot: 'MAT-PO-CEM',
        materialNameSnapshot: 'OPC 53 Cement',
        unit: 'bag',
        orderedQuantity: '100.2500',
        unitCost: '385.5000',
        lineTotal: '38646.38',
      });
      expect(po.items[1].lineTotal).toBe('145000.00');

      // Snapshots remain unchanged even if material master data is renamed later
      store.materials.update(cement.id, { name: 'Renamed Cement', materialCode: 'NEW-CODE' });
      const fetched = await app.inject({
        method: 'GET',
        url: `/api/v1/purchase-orders/${po.id}`,
      });
      expect(fetched.statusCode).toBe(200);
      expect(fetched.json().items[0].materialNameSnapshot).toBe('OPC 53 Cement');
      expect(fetched.json().items[0].materialCodeSnapshot).toBe('MAT-PO-CEM');

      // PO creation must NOT modify stock balances or movements
      expect(store.stockBalances.count()).toBe(0);
      expect(store.stockMovements.count()).toBe(0);
    } finally {
      await app.close();
    }
  });

  it('rejects invalid PO payloads and references', async () => {
    const { app, store } = await createTestApp(false);
    const {
      cement,
      inactiveMaterial,
      supplier,
      inactiveSupplier,
      warehouse,
      inactiveWarehouse,
      onHoldSite,
    } = seedPoFixtures(store);
    const missingId = '00000000-0000-4000-8000-000000000999';
    const base = {
      supplierId: supplier.id,
      destinationLocationType: 'WAREHOUSE',
      destinationLocationId: warehouse.id,
      orderDate: '2026-12-21',
      items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '10', unitCost: '300' }],
    };

    try {
      const cases: Array<{ name: string; payload: Record<string, unknown>; status: number }> = [
        { name: 'empty items', payload: { ...base, items: [] }, status: 400 },
        {
          name: 'duplicate materialId',
          payload: {
            ...base,
            items: [
              { materialId: cement.id, unit: 'bag', orderedQuantity: '10', unitCost: '300' },
              { materialId: cement.id, unit: 'bag', orderedQuantity: '5', unitCost: '300' },
            ],
          },
          status: 400,
        },
        { name: 'invalid supplier', payload: { ...base, supplierId: missingId }, status: 400 },
        {
          name: 'inactive supplier',
          payload: { ...base, supplierId: inactiveSupplier.id },
          status: 409,
        },
        {
          name: 'invalid material',
          payload: {
            ...base,
            items: [{ materialId: missingId, unit: 'bag', orderedQuantity: '10', unitCost: '300' }],
          },
          status: 400,
        },
        {
          name: 'inactive material',
          payload: {
            ...base,
            items: [
              {
                materialId: inactiveMaterial.id,
                unit: 'bag',
                orderedQuantity: '10',
                unitCost: '300',
              },
            ],
          },
          status: 409,
        },
        {
          name: 'invalid warehouse',
          payload: { ...base, destinationLocationId: missingId },
          status: 400,
        },
        {
          name: 'inactive warehouse',
          payload: { ...base, destinationLocationId: inactiveWarehouse.id },
          status: 409,
        },
        {
          name: 'on-hold site',
          payload: {
            ...base,
            destinationLocationType: 'SITE',
            destinationLocationId: onHoldSite.id,
          },
          status: 409,
        },
        {
          name: 'unit mismatch',
          payload: {
            ...base,
            items: [{ materialId: cement.id, unit: 'kg', orderedQuantity: '10', unitCost: '300' }],
          },
          status: 400,
        },
        {
          name: 'zero quantity',
          payload: {
            ...base,
            items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '0', unitCost: '300' }],
          },
          status: 400,
        },
        {
          name: 'negative quantity',
          payload: {
            ...base,
            items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '-5', unitCost: '300' }],
          },
          status: 400,
        },
        {
          name: 'negative unit cost',
          payload: {
            ...base,
            items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '10', unitCost: '-1' }],
          },
          status: 400,
        },
        {
          name: 'expectedDeliveryDate before orderDate',
          payload: { ...base, expectedDeliveryDate: '2026-12-01' },
          status: 400,
        },
      ];

      for (const testCase of cases) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/purchase-orders',
          payload: testCase.payload,
        });
        expect(res.statusCode, testCase.name).toBe(testCase.status);
      }

      expect(store.purchaseOrders.count()).toBe(0);
    } finally {
      await app.close();
    }
  });

  it('enforces DRAFT editing, ordering, cancellation, and receipt-guard extension rules', async () => {
    const { app, store } = await createTestApp(false);
    const { cement, supplier, warehouse, site } = seedPoFixtures(store);
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/purchase-orders',
        payload: {
          supplierId: supplier.id,
          destinationLocationType: 'WAREHOUSE',
          destinationLocationId: warehouse.id,
          orderDate: '2026-12-21',
          expectedDeliveryDate: '2026-12-30',
          items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '10', unitCost: '400' }],
        },
      });
      const poId = createRes.json().id;

      // Merged date validation rejects PATCH setting expectedDeliveryDate < orderDate
      const badDatePatch = await app.inject({
        method: 'PATCH',
        url: `/api/v1/purchase-orders/${poId}`,
        payload: { expectedDeliveryDate: '2026-12-10' },
      });
      expect(badDatePatch.statusCode).toBe(400);
      expect(badDatePatch.json().error.code).toBe('INVALID_DATE_RANGE');

      // Update DRAFT PO recalculates totals cleanly
      const updated = await app.inject({
        method: 'PATCH',
        url: `/api/v1/purchase-orders/${poId}`,
        payload: {
          destinationLocationType: 'SITE',
          destinationLocationId: site.id,
          items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '25', unitCost: '390.5' }],
        },
      });
      expect(updated.statusCode).toBe(200);
      expect(updated.json().subtotal).toBe('9762.50');
      expect(updated.json().destinationLocationType).toBe('SITE');

      // Mark ORDERED
      const ordered = await app.inject({
        method: 'POST',
        url: `/api/v1/purchase-orders/${poId}/order`,
      });
      expect(ordered.statusCode).toBe(200);
      expect(ordered.json().status).toBe('ORDERED');

      // Cannot edit ORDERED PO
      const editOrdered = await app.inject({
        method: 'PATCH',
        url: `/api/v1/purchase-orders/${poId}`,
        payload: { notes: 'Should fail' },
      });
      expect(editOrdered.statusCode).toBe(409);
      expect(editOrdered.json().error.code).toBe('PURCHASE_ORDER_NOT_EDITABLE');

      // Cannot order twice
      const orderAgain = await app.inject({
        method: 'POST',
        url: `/api/v1/purchase-orders/${poId}/order`,
      });
      expect(orderAgain.statusCode).toBe(409);

      // Future GRN receipt guard blocks cancellation of ORDERED PO
      await expect(cancelPurchaseOrder(store, poId, [(id) => id === poId])).rejects.toThrow(
        ConflictError,
      );

      // Unreceived ORDERED PO can be cancelled
      const cancelled = await app.inject({
        method: 'POST',
        url: `/api/v1/purchase-orders/${poId}/cancel`,
      });
      expect(cancelled.statusCode).toBe(200);
      expect(cancelled.json().status).toBe('CANCELLED');

      // CANCELLED PO cannot be edited, ordered, or cancelled again
      expect(
        (
          await app.inject({
            method: 'PATCH',
            url: `/api/v1/purchase-orders/${poId}`,
            payload: { notes: 'nope' },
          })
        ).statusCode,
      ).toBe(409);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: `/api/v1/purchase-orders/${poId}/order`,
          })
        ).statusCode,
      ).toBe(409);
      expect(
        (
          await app.inject({
            method: 'POST',
            url: `/api/v1/purchase-orders/${poId}/cancel`,
          })
        ).statusCode,
      ).toBe(409);

      // Create & cancel a DRAFT PO directly
      const draftPo = await app.inject({
        method: 'POST',
        url: '/api/v1/purchase-orders',
        payload: {
          supplierId: supplier.id,
          destinationLocationType: 'WAREHOUSE',
          destinationLocationId: warehouse.id,
          orderDate: '2026-12-21',
          items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '5', unitCost: '380' }],
        },
      });
      const draftCancel = await app.inject({
        method: 'POST',
        url: `/api/v1/purchase-orders/${draftPo.json().id}/cancel`,
      });
      expect(draftCancel.statusCode).toBe(200);
      expect(draftCancel.json().status).toBe('CANCELLED');

      // Confirm no stock balances or movements were created across all PO lifecycle operations
      expect(store.stockBalances.count()).toBe(0);
      expect(store.stockMovements.count()).toBe(0);
    } finally {
      await app.close();
    }
  });

  it('blocks supplier deletion when referenced by a PO and supports list filters/search/pagination', async () => {
    const { app, store } = await createTestApp(false);
    const { cement, supplier, warehouse, site } = seedPoFixtures(store);
    try {
      await app.inject({
        method: 'POST',
        url: '/api/v1/purchase-orders',
        payload: {
          supplierId: supplier.id,
          destinationLocationType: 'WAREHOUSE',
          destinationLocationId: warehouse.id,
          orderDate: '2026-12-10',
          items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '10', unitCost: '400' }],
        },
      });
      const po2 = await app.inject({
        method: 'POST',
        url: '/api/v1/purchase-orders',
        payload: {
          supplierId: supplier.id,
          destinationLocationType: 'SITE',
          destinationLocationId: site.id,
          orderDate: '2026-12-20',
          items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '50', unitCost: '400' }],
        },
      });
      await app.inject({
        method: 'POST',
        url: `/api/v1/purchase-orders/${po2.json().id}/order`,
      });

      // Supplier deletion blocked by PO reference guard wired in app.ts
      const delSup = await app.inject({
        method: 'DELETE',
        url: `/api/v1/suppliers/${supplier.id}`,
      });
      expect(delSup.statusCode).toBe(409);
      expect(delSup.json().error.code).toBe('SUPPLIER_IN_USE');

      // Filter by status
      const orderedList = await app.inject({
        method: 'GET',
        url: '/api/v1/purchase-orders?status=ORDERED',
      });
      expect(orderedList.statusCode).toBe(200);
      expect(orderedList.json().meta.total).toBe(1);

      // Filter by destinationSiteId & date range
      const bySiteDate = await app.inject({
        method: 'GET',
        url: `/api/v1/purchase-orders?destinationSiteId=${site.id}&fromDate=2026-12-15&toDate=2026-12-25`,
      });
      expect(bySiteDate.statusCode).toBe(200);
      expect(bySiteDate.json().meta.total).toBe(1);

      // Search by PO number and supplier name/code
      expect(
        (await app.inject({ method: 'GET', url: '/api/v1/purchase-orders?q=po-000001' })).json()
          .meta.total,
      ).toBe(1);
      expect(
        (await app.inject({ method: 'GET', url: '/api/v1/purchase-orders?q=apex' })).json().meta
          .total,
      ).toBe(2);
      expect(
        (await app.inject({ method: 'GET', url: '/api/v1/purchase-orders?q=sup-po-1' })).json().meta
          .total,
      ).toBe(2);

      // Sort by subtotal desc + paginate
      const paged = await app.inject({
        method: 'GET',
        url: `/api/v1/purchase-orders?supplierId=${supplier.id}&sort=subtotal&order=desc&page=1&limit=1`,
      });
      expect(paged.statusCode).toBe(200);
      expect(paged.json().data[0].subtotal).toBe('20000.00');
      expect(paged.json().meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

      // DELETE PO route must not exist
      expect(
        (await app.inject({ method: 'DELETE', url: `/api/v1/purchase-orders/${po2.json().id}` }))
          .statusCode,
      ).toBe(404);
    } finally {
      await app.close();
    }
  });
});
