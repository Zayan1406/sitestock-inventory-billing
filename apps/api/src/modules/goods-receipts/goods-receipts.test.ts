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

async function setupOrderedPo(
  app: Awaited<ReturnType<typeof buildApp>>,
  store: DataStore,
  options?: {
    destinationType?: 'WAREHOUSE' | 'SITE';
    items?: Array<{
      materialId: string;
      unit: string;
      orderedQuantity: string;
      unitCost: string;
    }>;
  },
) {
  const category = store.materialCategories.create({ name: 'Bulk', isActive: true });
  const cement = store.materials.create({
    materialCode: 'MAT-GRN-CEM',
    name: 'OPC 53 Cement',
    categoryId: category.id,
    unit: 'bag',
    isActive: true,
  });
  const rebar = store.materials.create({
    materialCode: 'MAT-GRN-STL',
    name: 'TMT Rebar 12mm',
    categoryId: category.id,
    unit: 'metric_tonne',
    isActive: true,
  });
  const supplier = store.suppliers.create({
    supplierCode: 'SUP-GRN-1',
    name: 'Deccan Cement & Steel',
    phone: '+91-98100-20001',
    isActive: true,
  });
  const warehouse = store.warehouses.create({
    warehouseCode: 'WH-GRN-1',
    name: 'Central Yard',
    address: 'Plot 1',
    isActive: true,
  });
  const warehouse2 = store.warehouses.create({
    warehouseCode: 'WH-GRN-2',
    name: 'Secondary Yard',
    address: 'Plot 2',
    isActive: true,
  });
  const site = store.sites.create({
    siteCode: 'SITE-GRN-1',
    name: 'Metro Site',
    address: 'Sector 1',
    status: 'ACTIVE',
  });

  const destType = options?.destinationType ?? 'WAREHOUSE';
  const destId = destType === 'WAREHOUSE' ? warehouse.id : site.id;

  const poRes = await app.inject({
    method: 'POST',
    url: '/api/v1/purchase-orders',
    payload: {
      supplierId: supplier.id,
      destinationLocationType: destType,
      destinationLocationId: destId,
      orderDate: '2026-12-20',
      items: options?.items ?? [
        { materialId: cement.id, unit: 'bag', orderedQuantity: '100', unitCost: '385.5' },
        { materialId: rebar.id, unit: 'metric_tonne', orderedQuantity: '5.5', unitCost: '58000' },
      ],
    },
  });
  const draftPo = poRes.json();

  const orderRes = await app.inject({
    method: 'POST',
    url: `/api/v1/purchase-orders/${draftPo.id}/order`,
  });
  const orderedPo = orderRes.json();

  return { cement, rebar, supplier, warehouse, warehouse2, site, draftPo, orderedPo };
}

describe('Goods Receipts API (/api/v1/goods-receipts)', () => {
  it('supports partial & full multi-item receipts, updates PO status, balances, STOCK_IN ledger, and blocks PO cancellation', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, rebar, warehouse, orderedPo } = await setupOrderedPo(app, store);
      const cementItem = orderedPo.items.find(
        (i: { materialId: string }) => i.materialId === cement.id,
      );
      const rebarItem = orderedPo.items.find(
        (i: { materialId: string }) => i.materialId === rebar.id,
      );

      // 1. Partial receipt of cement (40.25 of 100)
      const grn1Res = await app.inject({
        method: 'POST',
        url: '/api/v1/goods-receipts',
        headers: { 'idempotency-key': 'grn-1' },
        payload: {
          purchaseOrderId: orderedPo.id,
          receivedDate: '2026-12-21',
          deliveryNoteNumber: 'DN-101',
          notes: 'First truck delivery',
          actorId: 'storekeeper-1',
          items: [{ purchaseOrderItemId: cementItem.id, receivedQuantity: '40.25' }],
        },
      });
      expect(grn1Res.statusCode).toBe(201);
      const grn1 = grn1Res.json();
      expect(grn1.idempotentReplay).toBe(false);
      expect(grn1.goodsReceipt).toMatchObject({
        grnNumber: 'GRN-000001',
        purchaseOrderId: orderedPo.id,
        destinationLocationType: 'WAREHOUSE',
        destinationLocationId: warehouse.id,
        status: 'COMPLETED',
        deliveryNoteNumber: 'DN-101',
        actorId: 'storekeeper-1',
      });
      expect(grn1.purchaseOrder.status).toBe('PARTIALLY_RECEIVED');
      expect(grn1.purchaseOrder.items[0]).toMatchObject({
        orderedQuantity: '100.0000',
        receivedQuantity: '40.2500',
        remainingQuantity: '59.7500',
      });
      expect(grn1.movements[0]).toMatchObject({
        movementType: 'STOCK_IN',
        direction: 'IN',
        materialId: cement.id,
        quantity: '40.2500',
        unitCost: '385.5000',
        referenceType: 'GOODS_RECEIPT',
        referenceId: grn1.goodsReceipt.id,
        referenceNumber: 'GRN-000001',
      });

      // PO with partial receipt cannot be cancelled
      const cancelBlocked = await app.inject({
        method: 'POST',
        url: `/api/v1/purchase-orders/${orderedPo.id}/cancel`,
      });
      expect(cancelBlocked.statusCode).toBe(409);
      expect(cancelBlocked.json().error.code).toBe('PURCHASE_ORDER_HAS_RECEIPTS');

      // 2. Second GRN receives remaining cement + full rebar -> PO becomes RECEIVED
      const grn2Res = await app.inject({
        method: 'POST',
        url: '/api/v1/goods-receipts',
        headers: { 'idempotency-key': 'grn-2' },
        payload: {
          purchaseOrderId: orderedPo.id,
          receivedDate: '2026-12-22',
          deliveryNoteNumber: 'DN-102',
          items: [
            { purchaseOrderItemId: cementItem.id, receivedQuantity: '59.75' },
            { purchaseOrderItemId: rebarItem.id, receivedQuantity: '5.5' },
          ],
        },
      });
      expect(grn2Res.statusCode).toBe(201);
      expect(grn2Res.json().goodsReceipt.grnNumber).toBe('GRN-000002');
      expect(grn2Res.json().purchaseOrder.status).toBe('RECEIVED');

      // Verify exact stock balances & movement sums
      expect(
        store.stockBalances.getByLocationAndMaterial('WAREHOUSE', warehouse.id, cement.id)
          ?.onHandQty,
      ).toBe('100.0000');
      expect(
        store.stockBalances.getByLocationAndMaterial('WAREHOUSE', warehouse.id, cement.id)
          ?.avgUnitCost,
      ).toBe('385.5000');
      expect(
        store.stockBalances.getByLocationAndMaterial('WAREHOUSE', warehouse.id, rebar.id)
          ?.onHandQty,
      ).toBe('5.5000');

      const cementLedgerSum = store.stockMovements
        .listByMaterial(cement.id)
        .reduce((acc, m) => addQuantities(acc, m.quantityDelta), '0.0000');
      expect(cementLedgerSum).toBe('100.0000');

      // Verify PO detail endpoint shows receiving progress & receipt history
      const poDetail = await app.inject({
        method: 'GET',
        url: `/api/v1/purchase-orders/${orderedPo.id}`,
      });
      expect(poDetail.statusCode).toBe(200);
      expect(poDetail.json().status).toBe('RECEIVED');
      expect(poDetail.json().receiptHistory).toHaveLength(2);
      expect(poDetail.json().items[0].remainingQuantity).toBe('0.0000');
      expect(poDetail.json().items[1].receivedQuantity).toBe('5.5000');

      // Receiving against fully RECEIVED PO is rejected
      const extraRes = await app.inject({
        method: 'POST',
        url: '/api/v1/goods-receipts',
        headers: { 'idempotency-key': 'grn-extra' },
        payload: {
          purchaseOrderId: orderedPo.id,
          receivedDate: '2026-12-23',
          items: [{ purchaseOrderItemId: cementItem.id, receivedQuantity: '1' }],
        },
      });
      expect(extraRes.statusCode).toBe(409);
      expect(extraRes.json().error.code).toBe('INVALID_PO_STATUS_FOR_RECEIPT');
    } finally {
      await app.close();
    }
  });

  it('supports full single-receipt directly to a construction site and blocks immutability tampering', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, site, orderedPo } = await setupOrderedPo(app, store, {
        destinationType: 'SITE',
      });
      const cementItem = orderedPo.items.find(
        (i: { materialId: string }) => i.materialId === cement.id,
      );
      const rebarItem = orderedPo.items.find(
        (i: { materialId: string }) => i.materialId !== cement.id,
      );

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/goods-receipts',
        headers: { 'idempotency-key': 'grn-site-full' },
        payload: {
          purchaseOrderId: orderedPo.id,
          receivedDate: '2026-12-21',
          items: [
            { purchaseOrderItemId: cementItem.id, receivedQuantity: '100' },
            { purchaseOrderItemId: rebarItem.id, receivedQuantity: '5.5' },
          ],
        },
      });
      expect(res.statusCode).toBe(201);
      expect(res.json().purchaseOrder.status).toBe('RECEIVED');
      expect(
        store.stockBalances.getByLocationAndMaterial('SITE', site.id, cement.id)?.onHandQty,
      ).toBe('100.0000');

      // Read-only repository check & no PATCH/DELETE routes
      expect('create' in store.goodsReceipts).toBe(false);
      expect('update' in store.goodsReceipts).toBe(false);
      expect('delete' in store.goodsReceipts).toBe(false);
      expect(
        (
          await app.inject({
            method: 'DELETE',
            url: `/api/v1/goods-receipts/${res.json().goodsReceipt.id}`,
          })
        ).statusCode,
      ).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('rejects invalid PO states, over-receipts, bad items, inactive material/location, and ensures full atomicity', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, rebar, warehouse, supplier } = await setupOrderedPo(app, store);
      const missingId = '00000000-0000-4000-8000-000000000999';

      // Create DRAFT PO
      const draftRes = await app.inject({
        method: 'POST',
        url: '/api/v1/purchase-orders',
        payload: {
          supplierId: supplier.id,
          destinationLocationType: 'WAREHOUSE',
          destinationLocationId: warehouse.id,
          orderDate: '2026-12-21',
          items: [{ materialId: cement.id, unit: 'bag', orderedQuantity: '50', unitCost: '380' }],
        },
      });
      const draftPo = draftRes.json();

      // Reject DRAFT PO receipt
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/v1/goods-receipts',
            headers: { 'idempotency-key': 'fail-draft' },
            payload: {
              purchaseOrderId: draftPo.id,
              receivedDate: '2026-12-21',
              items: [{ purchaseOrderItemId: draftPo.items[0].id, receivedQuantity: '10' }],
            },
          })
        ).statusCode,
      ).toBe(409);

      // Cancel draft PO and reject CANCELLED PO receipt
      await app.inject({
        method: 'POST',
        url: `/api/v1/purchase-orders/${draftPo.id}/cancel`,
      });
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/v1/goods-receipts',
            headers: { 'idempotency-key': 'fail-cancelled' },
            payload: {
              purchaseOrderId: draftPo.id,
              receivedDate: '2026-12-21',
              items: [{ purchaseOrderItemId: draftPo.items[0].id, receivedQuantity: '10' }],
            },
          })
        ).statusCode,
      ).toBe(409);

      // Fresh ordered PO for multi-line atomicity checks
      const poRes = await app.inject({
        method: 'POST',
        url: '/api/v1/purchase-orders',
        payload: {
          supplierId: supplier.id,
          destinationLocationType: 'WAREHOUSE',
          destinationLocationId: warehouse.id,
          orderDate: '2026-12-21',
          items: [
            { materialId: cement.id, unit: 'bag', orderedQuantity: '10', unitCost: '380' },
            { materialId: rebar.id, unit: 'metric_tonne', orderedQuantity: '2', unitCost: '58000' },
          ],
        },
      });
      const freshPo = (
        await app.inject({
          method: 'POST',
          url: `/api/v1/purchase-orders/${poRes.json().id}/order`,
        })
      ).json();
      const cItem = freshPo.items[0];
      const rItem = freshPo.items[1];

      // Empty items
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/v1/goods-receipts',
            headers: { 'idempotency-key': 'fail-empty' },
            payload: { purchaseOrderId: freshPo.id, receivedDate: '2026-12-21', items: [] },
          })
        ).statusCode,
      ).toBe(400);

      // Duplicate PO item in one GRN
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/v1/goods-receipts',
            headers: { 'idempotency-key': 'fail-dup' },
            payload: {
              purchaseOrderId: freshPo.id,
              receivedDate: '2026-12-21',
              items: [
                { purchaseOrderItemId: cItem.id, receivedQuantity: '2' },
                { purchaseOrderItemId: cItem.id, receivedQuantity: '3' },
              ],
            },
          })
        ).statusCode,
      ).toBe(400);

      // Zero and negative quantities
      for (const badQty of ['0', '-5']) {
        expect(
          (
            await app.inject({
              method: 'POST',
              url: '/api/v1/goods-receipts',
              headers: { 'idempotency-key': `fail-qty-${badQty}` },
              payload: {
                purchaseOrderId: freshPo.id,
                receivedDate: '2026-12-21',
                items: [{ purchaseOrderItemId: cItem.id, receivedQuantity: badQty }],
              },
            })
          ).statusCode,
        ).toBe(400);
      }

      // Invalid PO item reference
      expect(
        (
          await app.inject({
            method: 'POST',
            url: '/api/v1/goods-receipts',
            headers: { 'idempotency-key': 'fail-item-ref' },
            payload: {
              purchaseOrderId: freshPo.id,
              receivedDate: '2026-12-21',
              items: [{ purchaseOrderItemId: missingId, receivedQuantity: '1' }],
            },
          })
        ).statusCode,
      ).toBe(400);

      // One valid line + one over-receipt line -> ENTIRE GRN fails atomically!
      const overRes = await app.inject({
        method: 'POST',
        url: '/api/v1/goods-receipts',
        headers: { 'idempotency-key': 'fail-over' },
        payload: {
          purchaseOrderId: freshPo.id,
          receivedDate: '2026-12-21',
          items: [
            { purchaseOrderItemId: cItem.id, receivedQuantity: '5' },
            { purchaseOrderItemId: rItem.id, receivedQuantity: '3' },
          ],
        },
      });
      expect(overRes.statusCode).toBe(409);
      expect(overRes.json().error.code).toBe('OVER_RECEIPT_NOT_ALLOWED');

      // Inactive material fails entire GRN atomically
      store.materials.update(rebar.id, { isActive: false });
      const inactMatRes = await app.inject({
        method: 'POST',
        url: '/api/v1/goods-receipts',
        headers: { 'idempotency-key': 'fail-inact-mat' },
        payload: {
          purchaseOrderId: freshPo.id,
          receivedDate: '2026-12-21',
          items: [
            { purchaseOrderItemId: cItem.id, receivedQuantity: '2' },
            { purchaseOrderItemId: rItem.id, receivedQuantity: '1' },
          ],
        },
      });
      expect(inactMatRes.statusCode).toBe(409);
      expect(inactMatRes.json().error.code).toBe('INACTIVE_MATERIAL');
      store.materials.update(rebar.id, { isActive: true });

      // Inactive destination warehouse fails entire GRN atomically
      store.warehouses.update(warehouse.id, { isActive: false });
      const inactWhRes = await app.inject({
        method: 'POST',
        url: '/api/v1/goods-receipts',
        headers: { 'idempotency-key': 'fail-inact-wh' },
        payload: {
          purchaseOrderId: freshPo.id,
          receivedDate: '2026-12-21',
          items: [{ purchaseOrderItemId: cItem.id, receivedQuantity: '2' }],
        },
      });
      expect(inactWhRes.statusCode).toBe(409);
      expect(inactWhRes.json().error.code).toBe('INACTIVE_LOCATION');

      // Confirm ZERO partial stock, movements, GRNs, or PO status changes
      expect(store.stockBalances.count()).toBe(0);
      expect(store.stockMovements.count()).toBe(0);
      expect(store.goodsReceipts.count()).toBe(0);
      expect(store.purchaseOrders.getById(freshPo.id)?.status).toBe('ORDERED');
    } finally {
      await app.close();
    }
  });

  it('enforces idempotency sequentially, concurrently, and prevents cross-key conflicts', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, orderedPo } = await setupOrderedPo(app, store);
      const cItem = orderedPo.items.find((i: { materialId: string }) => i.materialId === cement.id);
      const payload = {
        purchaseOrderId: orderedPo.id,
        receivedDate: '2026-12-21',
        items: [{ purchaseOrderItemId: cItem.id, receivedQuantity: '25' }],
      };

      // Concurrent duplicate requests with identical key
      const [r1, r2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/goods-receipts',
          headers: { 'idempotency-key': 'grn-idem-1' },
          payload,
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/goods-receipts',
          headers: { 'idempotency-key': 'grn-idem-1' },
          payload,
        }),
      ]);
      expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 201]);
      expect(r1.json().goodsReceipt.id).toBe(r2.json().goodsReceipt.id);
      expect(store.goodsReceipts.count()).toBe(1);
      expect(store.stockMovements.count()).toBe(1);

      // Sequential retry returns 200 idempotentReplay: true
      const retry = await app.inject({
        method: 'POST',
        url: '/api/v1/goods-receipts',
        headers: { 'idempotency-key': 'grn-idem-1' },
        payload,
      });
      expect(retry.statusCode).toBe(200);
      expect(retry.json().idempotentReplay).toBe(true);

      // Reused key with different payload fails with 409
      const conflict = await app.inject({
        method: 'POST',
        url: '/api/v1/goods-receipts',
        headers: { 'idempotency-key': 'grn-idem-1' },
        payload: { ...payload, items: [{ purchaseOrderItemId: cItem.id, receivedQuantity: '10' }] },
      });
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json().error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
    } finally {
      await app.close();
    }
  });

  it('prevents concurrent over-receipts, PO cancellation races, and coordinates with stock-out/transfers', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, warehouse, warehouse2, orderedPo } = await setupOrderedPo(app, store);
      const cItem = orderedPo.items.find((i: { materialId: string }) => i.materialId === cement.id);

      // 1. Two concurrent GRNs trying to receive 60 each out of 100 ordered -> exactly one wins
      const concurrentReceipts = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/goods-receipts',
          headers: { 'idempotency-key': 'race-grn-1' },
          payload: {
            purchaseOrderId: orderedPo.id,
            receivedDate: '2026-12-21',
            items: [{ purchaseOrderItemId: cItem.id, receivedQuantity: '60' }],
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/goods-receipts',
          headers: { 'idempotency-key': 'race-grn-2' },
          payload: {
            purchaseOrderId: orderedPo.id,
            receivedDate: '2026-12-21',
            items: [{ purchaseOrderItemId: cItem.id, receivedQuantity: '60' }],
          },
        }),
      ]);
      expect(concurrentReceipts.map((r) => r.statusCode).sort()).toEqual([201, 409]);
      expect(store.goodsReceipts.count()).toBe(1);
      expect(
        store.stockBalances.getByLocationAndMaterial('WAREHOUSE', warehouse.id, cement.id)
          ?.onHandQty,
      ).toBe('60.0000');

      // 2. Concurrent GRN (remaining 40) + stock-out (20) + transfer (15) coordinate safely
      const coord = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/goods-receipts',
          headers: { 'idempotency-key': 'coord-grn' },
          payload: {
            purchaseOrderId: orderedPo.id,
            receivedDate: '2026-12-21',
            items: [{ purchaseOrderItemId: cItem.id, receivedQuantity: '40' }],
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/stock-out',
          headers: { 'idempotency-key': 'coord-out' },
          payload: {
            materialId: cement.id,
            locationType: 'WAREHOUSE',
            locationId: warehouse.id,
            quantity: '20',
            reason: 'Concurrent issue',
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/inventory/transfers',
          headers: { 'idempotency-key': 'coord-trf' },
          payload: {
            materialId: cement.id,
            quantity: '15',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: warehouse.id,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: warehouse2.id,
            reason: 'Concurrent transfer',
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
      expect(balanceTotal).toBe('80.0000'); // 60 + 40 - 20 = 80
      expect(ledgerTotal).toBe('80.0000');

      // 3. Concurrent GRN vs PO cancellation on a fresh PO -> mutually exclusive!
      const { orderedPo: po2, cement: c2 } = await setupOrderedPo(app, store);
      const c2Item = po2.items.find((i: { materialId: string }) => i.materialId === c2.id);
      const [grnRace, cancelRace] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/goods-receipts',
          headers: { 'idempotency-key': 'race-cancel-grn' },
          payload: {
            purchaseOrderId: po2.id,
            receivedDate: '2026-12-21',
            items: [{ purchaseOrderItemId: c2Item.id, receivedQuantity: '10' }],
          },
        }),
        app.inject({
          method: 'POST',
          url: `/api/v1/purchase-orders/${po2.id}/cancel`,
        }),
      ]);
      const pair = [grnRace.statusCode, cancelRace.statusCode].sort();
      expect(pair.includes(409) && (pair.includes(201) || pair.includes(200))).toBe(true);
      const finalPo2 = store.purchaseOrders.getById(po2.id)!;
      if (finalPo2.status === 'CANCELLED') {
        expect(store.goodsReceipts.findAll((g) => g.purchaseOrderId === po2.id)).toHaveLength(0);
      } else {
        expect(finalPo2.status).toBe('PARTIALLY_RECEIVED');
        expect(store.goodsReceipts.findAll((g) => g.purchaseOrderId === po2.id)).toHaveLength(1);
      }
    } finally {
      await app.close();
    }
  });

  it('supports GRN list filters, search, sorting, pagination, and getById', async () => {
    const { app, store } = await createTestApp(false);
    try {
      const { cement, rebar, supplier, warehouse, orderedPo } = await setupOrderedPo(app, store);
      const cItem = orderedPo.items.find((i: { materialId: string }) => i.materialId === cement.id);
      const rItem = orderedPo.items.find((i: { materialId: string }) => i.materialId === rebar.id);

      const g1 = await app.inject({
        method: 'POST',
        url: '/api/v1/goods-receipts',
        headers: { 'idempotency-key': 'list-g1' },
        payload: {
          purchaseOrderId: orderedPo.id,
          receivedDate: '2026-12-20',
          deliveryNoteNumber: 'CHALLAN-A',
          items: [{ purchaseOrderItemId: cItem.id, receivedQuantity: '20' }],
        },
      });
      await app.inject({
        method: 'POST',
        url: '/api/v1/goods-receipts',
        headers: { 'idempotency-key': 'list-g2' },
        payload: {
          purchaseOrderId: orderedPo.id,
          receivedDate: '2026-12-22',
          deliveryNoteNumber: 'CHALLAN-B',
          items: [{ purchaseOrderItemId: rItem.id, receivedQuantity: '1.5' }],
        },
      });

      const byPo = await app.inject({
        method: 'GET',
        url: `/api/v1/goods-receipts?purchaseOrderId=${orderedPo.id}&supplierId=${supplier.id}&destinationWarehouseId=${warehouse.id}`,
      });
      expect(byPo.statusCode).toBe(200);
      expect(byPo.json().meta.total).toBe(2);

      const byMatAndDate = await app.inject({
        method: 'GET',
        url: `/api/v1/goods-receipts?materialId=${rebar.id}&fromDate=2026-12-21&toDate=2026-12-25`,
      });
      expect(byMatAndDate.statusCode).toBe(200);
      expect(byMatAndDate.json().meta.total).toBe(1);

      expect(
        (await app.inject({ method: 'GET', url: '/api/v1/goods-receipts?q=challan-a' })).json().meta
          .total,
      ).toBe(1);
      expect(
        (await app.inject({ method: 'GET', url: '/api/v1/goods-receipts?q=grn-000002' })).json()
          .meta.total,
      ).toBe(1);

      const paged = await app.inject({
        method: 'GET',
        url: '/api/v1/goods-receipts?sort=grnNumber&order=asc&page=1&limit=1',
      });
      expect(paged.statusCode).toBe(200);
      expect(paged.json().data).toHaveLength(1);
      expect(paged.json().meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

      const getRes = await app.inject({
        method: 'GET',
        url: `/api/v1/goods-receipts/${g1.json().goodsReceipt.id}`,
      });
      expect(getRes.statusCode).toBe(200);
      expect(getRes.json().grnNumber).toBe('GRN-000001');
    } finally {
      await app.close();
    }
  });
});
