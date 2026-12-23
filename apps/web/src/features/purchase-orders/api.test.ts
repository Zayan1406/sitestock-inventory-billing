import { describe, expect, it } from 'vitest';
import type { PurchaseOrderDto } from '@inventory/shared';
import { createApiClient } from '../../lib/api-client.js';
import {
  cancelPurchaseOrderRequest,
  listPurchaseOrdersRequest,
  orderPurchaseOrderRequest,
} from './api.js';

const samplePo: PurchaseOrderDto = {
  id: '55555555-5555-4555-8555-555555555555',
  poNumber: 'PO-000001',
  supplierId: '11111111-1111-4111-8111-111111111111',
  destinationLocationType: 'WAREHOUSE',
  destinationLocationId: '22222222-2222-4222-8222-222222222222',
  orderDate: '2026-12-10',
  status: 'DRAFT',
  currencyCode: 'INR',
  items: [
    {
      id: '66666666-6666-4666-8666-666666666666',
      materialId: '33333333-3333-4333-8333-333333333333',
      materialCodeSnapshot: 'CEM-OPC-53',
      materialNameSnapshot: 'OPC 53 Cement',
      unit: 'bag',
      orderedQuantity: '100.0000',
      receivedQuantity: '25.0000',
      remainingQuantity: '75.0000',
      unitCost: '400.0000',
      lineTotal: '40000.00',
    },
  ],
  subtotal: '40000.00',
  createdAt: '2026-12-10T10:00:00.000Z',
  updatedAt: '2026-12-10T10:00:00.000Z',
};

describe('purchase orders API requests', () => {
  it('passes search, status, supplier, sort, and pagination params', async () => {
    let url = '';
    const client = createApiClient('/api/v1', async (input) => {
      url = String(input);
      return new Response(
        JSON.stringify({
          data: [samplePo],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await listPurchaseOrdersRequest(client, {
      page: 1,
      limit: 20,
      sort: 'orderDate',
      order: 'desc',
      q: 'PO-000001',
      status: 'DRAFT',
      supplierId: samplePo.supplierId,
    });

    expect(url).toBe(
      `/api/v1/purchase-orders?page=1&limit=20&sort=orderDate&order=desc&q=PO-000001&supplierId=${samplePo.supplierId}&status=DRAFT`,
    );
    expect(result.data[0]?.items[0]?.receivedQuantity).toBe('25.0000');
    expect(result.data[0]?.items[0]?.remainingQuantity).toBe('75.0000');
  });

  it('calls order and cancel endpoints and surfaces receipt guard conflicts', async () => {
    const client = createApiClient('/api/v1', async (input) => {
      const target = String(input);
      return new Response(
        JSON.stringify({
          ...samplePo,
          status: target.endsWith('/order') ? 'ORDERED' : 'CANCELLED',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    await expect(orderPurchaseOrderRequest(client, samplePo.id)).resolves.toMatchObject({
      status: 'ORDERED',
    });
    await expect(cancelPurchaseOrderRequest(client, samplePo.id)).resolves.toMatchObject({
      status: 'CANCELLED',
    });

    const blockedClient = createApiClient(
      '/api/v1',
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'PURCHASE_ORDER_HAS_RECEIPTS',
              message: 'Cannot cancel purchase order because goods have already been received',
            },
          }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        ),
    );
    await expect(cancelPurchaseOrderRequest(blockedClient, samplePo.id)).rejects.toMatchObject({
      status: 409,
      code: 'PURCHASE_ORDER_HAS_RECEIPTS',
    });
  });
});
