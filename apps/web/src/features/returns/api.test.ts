import { describe, expect, it } from 'vitest';
import { createApiClient } from '../../lib/api-client.js';
import { listReturnsRequest, postReturnRequest } from './api.js';

const siteId = '11111111-1111-4111-8111-111111111111';
const whId = '22222222-2222-4222-8222-222222222222';
const matA = '33333333-3333-4333-8333-333333333333';
const recId = '44444444-4444-4444-8444-444444444444';
const itemId = '55555555-5555-4555-8555-555555555555';
const movA = '66666666-6666-4666-8666-666666666666';
const movB = '77777777-7777-4777-8777-777777777777';

describe('returns API requests', () => {
  it('sends Idempotency-Key header when posting a material return', async () => {
    let sentKey: string | null = null;
    const client = createApiClient('/api/v1', async (_input, init) => {
      sentKey = new Headers(init?.headers).get('Idempotency-Key');
      return new Response(
        JSON.stringify({
          materialReturn: {
            id: recId,
            returnNumber: 'RET-000001',
            sourceSiteId: siteId,
            destinationWarehouseId: whId,
            returnDate: '2026-12-20',
            reason: 'UNUSED_MATERIAL',
            status: 'COMPLETED',
            idempotencyKey: 'ret-1',
            items: [
              {
                id: itemId,
                materialId: matA,
                materialCodeSnapshot: 'CEM-OPC',
                materialNameSnapshot: 'OPC Cement',
                unit: 'bag',
                returnedQuantity: '5.0000',
                movementId: movA,
                destinationMovementId: movB,
              },
            ],
            createdAt: '2026-12-20T10:00:00.000Z',
          },
          movements: [],
          idempotentReplay: false,
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    });

    const res = await postReturnRequest(
      client,
      {
        sourceSiteId: siteId,
        destinationWarehouseId: whId,
        returnDate: '2026-12-20',
        reason: 'UNUSED_MATERIAL',
        items: [{ materialId: matA, unit: 'bag', returnedQuantity: '5' }],
      },
      'ret-1',
    );
    expect(sentKey).toBe('ret-1');
    expect(res.materialReturn.returnNumber).toBe('RET-000001');
  });

  it('builds filtered query string for GET /inventory/returns', async () => {
    let url = '';
    const client = createApiClient('/api/v1', async (input) => {
      url = String(input);
      return new Response(
        JSON.stringify({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    await listReturnsRequest(client, {
      page: 1,
      limit: 20,
      sort: 'returnDate',
      order: 'desc',
      siteId,
      warehouseId: whId,
      reason: 'EXCESS_MATERIAL',
    });

    expect(url).toBe(
      `/api/v1/inventory/returns?page=1&limit=20&sort=returnDate&order=desc&siteId=${siteId}&warehouseId=${whId}&reason=EXCESS_MATERIAL`,
    );
  });
});
