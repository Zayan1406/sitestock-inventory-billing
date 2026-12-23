import { describe, expect, it } from 'vitest';
import { createApiClient } from '../../lib/api-client.js';
import { listConsumptionsRequest, postConsumptionRequest } from './api.js';

const siteId = '11111111-1111-4111-8111-111111111111';
const matA = '22222222-2222-4222-8222-222222222222';
const recId = '33333333-3333-4333-8333-333333333333';
const itemId = '44444444-4444-4444-8444-444444444444';
const movId = '55555555-5555-4555-8555-555555555555';

describe('consumptions API requests', () => {
  it('sends Idempotency-Key header and parses replay response', async () => {
    let sentKey: string | null = null;
    const client = createApiClient('/api/v1', async (_input, init) => {
      sentKey = new Headers(init?.headers).get('Idempotency-Key');
      return new Response(
        JSON.stringify({
          consumption: {
            id: recId,
            consumptionNumber: 'CON-000001',
            siteId,
            consumptionDate: '2026-12-20',
            status: 'COMPLETED',
            idempotencyKey: 'con-1',
            items: [
              {
                id: itemId,
                materialId: matA,
                materialCodeSnapshot: 'CEM-OPC',
                materialNameSnapshot: 'OPC Cement',
                unit: 'bag',
                consumedQuantity: '10.0000',
                movementId: movId,
              },
            ],
            createdAt: '2026-12-20T10:00:00.000Z',
          },
          movements: [],
          idempotentReplay: true,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await postConsumptionRequest(
      client,
      {
        siteId,
        consumptionDate: '2026-12-20',
        items: [{ materialId: matA, unit: 'bag', consumedQuantity: '10' }],
      },
      'con-1',
    );

    expect(sentKey).toBe('con-1');
    expect(result.idempotentReplay).toBe(true);
    expect(result.consumption.consumptionNumber).toBe('CON-000001');
  });

  it('builds list query string and surfaces INSUFFICIENT_STOCK errors', async () => {
    let url = '';
    const client = createApiClient('/api/v1', async (input) => {
      url = String(input);
      return new Response(
        JSON.stringify({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    await listConsumptionsRequest(client, {
      page: 1,
      limit: 20,
      sort: 'consumptionDate',
      order: 'desc',
      q: 'CON-000001',
      siteId,
      materialId: matA,
      fromDate: '2026-12-01',
      toDate: '2026-12-31',
    });

    expect(url).toBe(
      `/api/v1/inventory/consumptions?page=1&limit=20&sort=consumptionDate&order=desc&q=CON-000001&siteId=${siteId}&materialId=${matA}&fromDate=2026-12-01&toDate=2026-12-31`,
    );

    const errClient = createApiClient(
      '/api/v1',
      async () =>
        new Response(
          JSON.stringify({
            error: { code: 'INSUFFICIENT_STOCK', message: 'Not enough stock at site' },
          }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        ),
    );
    await expect(
      postConsumptionRequest(
        errClient,
        {
          siteId,
          consumptionDate: '2026-12-20',
          items: [{ materialId: matA, unit: 'bag', consumedQuantity: '999' }],
        },
        'con-err',
      ),
    ).rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK' });
  });
});
