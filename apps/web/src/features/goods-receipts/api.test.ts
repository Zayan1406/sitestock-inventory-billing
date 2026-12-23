import { describe, expect, it } from 'vitest';
import type { GoodsReceiptDto } from '@inventory/shared';
import { createApiClient } from '../../lib/api-client.js';
import { listGoodsReceiptsRequest, postGoodsReceiptRequest } from './api.js';

const sampleGrn: GoodsReceiptDto = {
  id: '77777777-7777-4777-8777-777777777777',
  grnNumber: 'GRN-000001',
  purchaseOrderId: '55555555-5555-4555-8555-555555555555',
  supplierId: '11111111-1111-4111-8111-111111111111',
  destinationLocationType: 'WAREHOUSE',
  destinationLocationId: '22222222-2222-4222-8222-222222222222',
  receivedDate: '2026-12-20',
  deliveryNoteNumber: 'DN-55',
  status: 'COMPLETED',
  idempotencyKey: 'grn-abc-123',
  items: [
    {
      id: '88888888-8888-4888-8888-888888888888',
      purchaseOrderItemId: '66666666-6666-4666-8666-666666666666',
      materialId: '33333333-3333-4333-8333-333333333333',
      materialCodeSnapshot: 'CEM-OPC-53',
      materialNameSnapshot: 'OPC 53 Cement',
      unit: 'bag',
      receivedQuantity: '25.0000',
      unitCostSnapshot: '400.0000',
    },
  ],
  createdAt: '2026-12-20T10:00:00.000Z',
};

describe('goods receipts API requests', () => {
  it('sends Idempotency-Key header when posting a GRN and parses idempotentReplay', async () => {
    let sentKey: string | null = null;
    const client = createApiClient('/api/v1', async (_input, init) => {
      sentKey = new Headers(init?.headers).get('Idempotency-Key');
      return new Response(
        JSON.stringify({
          goodsReceipt: sampleGrn,
          purchaseOrder: {
            id: sampleGrn.purchaseOrderId,
            poNumber: 'PO-000001',
            supplierId: sampleGrn.supplierId,
            destinationLocationType: 'WAREHOUSE',
            destinationLocationId: sampleGrn.destinationLocationId,
            orderDate: '2026-12-10',
            status: 'PARTIALLY_RECEIVED',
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
            updatedAt: '2026-12-20T10:00:00.000Z',
          },
          balances: [],
          movements: [],
          idempotentReplay: true,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await postGoodsReceiptRequest(
      client,
      {
        purchaseOrderId: sampleGrn.purchaseOrderId,
        receivedDate: '2026-12-20',
        items: [
          {
            purchaseOrderItemId: '66666666-6666-4666-8666-666666666666',
            unit: 'bag',
            receivedQuantity: '25.0000',
          },
        ],
      },
      'grn-abc-123',
    );

    expect(sentKey).toBe('grn-abc-123');
    expect(result.idempotentReplay).toBe(true);
    expect(result.purchaseOrder.status).toBe('PARTIALLY_RECEIVED');
  });

  it('passes filters, date range, search, and pagination to GET /goods-receipts', async () => {
    let url = '';
    const client = createApiClient('/api/v1', async (input) => {
      url = String(input);
      return new Response(
        JSON.stringify({
          data: [sampleGrn],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await listGoodsReceiptsRequest(client, {
      page: 1,
      limit: 20,
      sort: 'receivedDate',
      order: 'desc',
      q: 'DN-55',
      purchaseOrderId: sampleGrn.purchaseOrderId,
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
    });

    expect(url).toBe(
      `/api/v1/goods-receipts?page=1&limit=20&sort=receivedDate&order=desc&q=DN-55&purchaseOrderId=${sampleGrn.purchaseOrderId}&fromDate=2026-12-01&toDate=2026-12-31`,
    );
    expect(result.data[0]?.grnNumber).toBe('GRN-000001');
  });
});
