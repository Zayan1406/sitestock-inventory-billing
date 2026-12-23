import { describe, expect, it } from 'vitest';
import { createApiClient } from '../../lib/api-client.js';
import { listWastagesRequest, postWastageRequest } from './api.js';

const siteId = '11111111-1111-4111-8111-111111111111';
const matA = '22222222-2222-4222-8222-222222222222';
const recId = '33333333-3333-4333-8333-333333333333';
const itemId = '44444444-4444-4444-8444-444444444444';
const movId = '55555555-5555-4555-8555-555555555555';

describe('wastages API requests', () => {
  it('sends Idempotency-Key header when posting material wastage', async () => {
    let sentKey: string | null = null;
    const client = createApiClient('/api/v1', async (_input, init) => {
      sentKey = new Headers(init?.headers).get('Idempotency-Key');
      return new Response(
        JSON.stringify({
          wastage: {
            id: recId,
            wastageNumber: 'WAS-000001',
            siteId,
            wastageDate: '2026-12-20',
            reason: 'DAMAGED',
            status: 'COMPLETED',
            idempotencyKey: 'was-1',
            items: [
              {
                id: itemId,
                materialId: matA,
                materialCodeSnapshot: 'BLK-AAC',
                materialNameSnapshot: 'AAC Block',
                unit: 'piece',
                wastedQuantity: '10.0000',
                movementId: movId,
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

    const res = await postWastageRequest(
      client,
      {
        siteId,
        wastageDate: '2026-12-20',
        reason: 'DAMAGED',
        items: [{ materialId: matA, unit: 'piece', wastedQuantity: '10' }],
      },
      'was-1',
    );
    expect(sentKey).toBe('was-1');
    expect(res.wastage.wastageNumber).toBe('WAS-000001');
  });

  it('builds filtered query string for GET /inventory/wastages', async () => {
    let url = '';
    const client = createApiClient('/api/v1', async (input) => {
      url = String(input);
      return new Response(
        JSON.stringify({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    await listWastagesRequest(client, {
      page: 1,
      limit: 20,
      sort: 'wastageDate',
      order: 'desc',
      siteId,
      materialId: matA,
      reason: 'SPOILED',
    });

    expect(url).toBe(
      `/api/v1/inventory/wastages?page=1&limit=20&sort=wastageDate&order=desc&siteId=${siteId}&materialId=${matA}&reason=SPOILED`,
    );
  });
});
