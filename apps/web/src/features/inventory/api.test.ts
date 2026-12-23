import { describe, expect, it } from 'vitest';
import { createApiClient } from '../../lib/api-client.js';
import {
  listStockBalancesRequest,
  listStockMovementsRequest,
  listStockTransfersRequest,
  postStockAdjustmentRequest,
  postStockInRequest,
  postStockOutRequest,
  postStockTransferRequest,
} from './api.js';

const matId = '11111111-1111-4111-8111-111111111111';
const whA = '22222222-2222-4222-8222-222222222222';
const siteA = '44444444-4444-4444-8444-444444444444';
const balId = '55555555-5555-4555-8555-555555555555';
const movId = '66666666-6666-4666-8666-666666666666';
const trfId = '77777777-7777-4777-8777-777777777777';

const sampleBalance = {
  id: balId,
  locationType: 'WAREHOUSE' as const,
  locationId: whA,
  materialId: matId,
  unit: 'bag' as const,
  onHandQty: '50.0000',
  avgUnitCost: '400.0000',
  version: 1,
  updatedAt: '2026-12-20T10:00:00.000Z',
};

const sampleMovement = {
  id: movId,
  locationType: 'WAREHOUSE' as const,
  locationId: whA,
  materialId: matId,
  movementType: 'STOCK_IN' as const,
  direction: 'IN' as const,
  unit: 'bag' as const,
  quantity: '50.0000',
  quantityDelta: '50.0000',
  unitCost: '400.0000',
  referenceType: 'STOCK_IN',
  referenceId: movId,
  reason: 'Initial receipt',
  note: '',
  createdAt: '2026-12-20T10:00:00.000Z',
};

describe('inventory & transfer API requests', () => {
  it('sends Idempotency-Key header for stock-in, stock-out, and adjustments', async () => {
    const keys: Array<{ url: string; key: string | null }> = [];
    const client = createApiClient('/api/v1', async (input, init) => {
      keys.push({
        url: String(input),
        key: new Headers(init?.headers).get('Idempotency-Key'),
      });
      return new Response(
        JSON.stringify({
          balance: sampleBalance,
          movement: sampleMovement,
          idempotentReplay: false,
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    });

    await postStockInRequest(
      client,
      {
        materialId: matId,
        locationType: 'WAREHOUSE',
        locationId: whA,
        quantity: '10',
        reason: 'In',
      },
      'in-1',
    );
    await postStockOutRequest(
      client,
      {
        materialId: matId,
        locationType: 'WAREHOUSE',
        locationId: whA,
        quantity: '5',
        reason: 'Out',
      },
      'out-1',
    );
    await postStockAdjustmentRequest(
      client,
      {
        materialId: matId,
        locationType: 'WAREHOUSE',
        locationId: whA,
        direction: 'IN',
        quantity: '2',
        reason: 'Count',
      },
      'adj-1',
    );

    expect(keys).toEqual([
      { url: '/api/v1/inventory/stock-in', key: 'in-1' },
      { url: '/api/v1/inventory/stock-out', key: 'out-1' },
      { url: '/api/v1/inventory/adjustments', key: 'adj-1' },
    ]);
  });

  it('sends Idempotency-Key header for atomic transfers and surfaces INSUFFICIENT_STOCK', async () => {
    let sentKey: string | null = null;
    const client = createApiClient('/api/v1', async (_input, init) => {
      sentKey = new Headers(init?.headers).get('Idempotency-Key');
      return new Response(
        JSON.stringify({
          transfer: {
            id: trfId,
            transferNumber: 'TRF-000001',
            materialId: matId,
            quantity: '10.0000',
            unit: 'bag',
            sourceLocationType: 'WAREHOUSE',
            sourceLocationId: whA,
            destinationLocationType: 'SITE',
            destinationLocationId: siteA,
            reason: 'Dispatch',
            status: 'COMPLETED',
            idempotencyKey: 'trf-1',
            transferOutMovementId: movId,
            transferInMovementId: trfId,
            createdAt: '2026-12-20T10:00:00.000Z',
          },
          sourceBalance: sampleBalance,
          destinationBalance: { ...sampleBalance, locationType: 'SITE', locationId: siteA },
          transferOutMovement: {
            ...sampleMovement,
            movementType: 'TRANSFER_OUT',
            direction: 'OUT',
            quantityDelta: '-10.0000',
          },
          transferInMovement: {
            ...sampleMovement,
            id: trfId,
            movementType: 'TRANSFER_IN',
            direction: 'IN',
            locationType: 'SITE',
            locationId: siteA,
          },
          idempotentReplay: false,
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await postStockTransferRequest(
      client,
      {
        materialId: matId,
        quantity: '10.0000',
        sourceLocationType: 'WAREHOUSE',
        sourceLocationId: whA,
        destinationLocationType: 'SITE',
        destinationLocationId: siteA,
        reason: 'Dispatch',
      },
      'trf-1',
    );
    expect(sentKey).toBe('trf-1');
    expect(result.transfer.transferNumber).toBe('TRF-000001');

    const failClient = createApiClient(
      '/api/v1',
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'INSUFFICIENT_STOCK',
              message: 'Available stock is insufficient for this operation',
            },
          }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        ),
    );
    await expect(
      postStockOutRequest(
        failClient,
        {
          materialId: matId,
          locationType: 'WAREHOUSE',
          locationId: whA,
          quantity: '999',
          reason: 'Out',
        },
        'out-fail',
      ),
    ).rejects.toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK' });
  });

  it('builds list query strings for balances, movements, and transfers', async () => {
    const urls: string[] = [];
    const client = createApiClient('/api/v1', async (input) => {
      urls.push(String(input));
      return new Response(
        JSON.stringify({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    await listStockBalancesRequest(client, {
      page: 1,
      limit: 20,
      materialId: matId,
      locationType: 'WAREHOUSE',
      warehouseId: whA,
    });
    await listStockMovementsRequest(client, {
      page: 1,
      limit: 20,
      sort: 'createdAt',
      order: 'desc',
      movementType: 'STOCK_IN',
      fromDate: '2026-12-01',
    });
    await listStockTransfersRequest(client, {
      page: 1,
      limit: 20,
      sort: 'transferNumber',
      order: 'asc',
      sourceLocationType: 'WAREHOUSE',
      destinationLocationType: 'SITE',
    });

    expect(urls).toEqual([
      `/api/v1/inventory/balances?page=1&limit=20&materialId=${matId}&locationType=WAREHOUSE&warehouseId=${whA}`,
      '/api/v1/inventory/movements?page=1&limit=20&sort=createdAt&order=desc&movementType=STOCK_IN&fromDate=2026-12-01',
      '/api/v1/inventory/transfers?page=1&limit=20&sort=transferNumber&order=asc&sourceLocationType=WAREHOUSE&destinationLocationType=SITE',
    ]);
  });
});
