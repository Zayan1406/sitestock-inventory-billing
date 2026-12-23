import { describe, expect, it } from 'vitest';
import type { WarehouseDto } from '@inventory/shared';
import { createApiClient } from '../../lib/api-client.js';
import {
  createWarehouseRequest,
  deleteWarehouseRequest,
  listWarehousesRequest,
  updateWarehouseRequest,
} from './api.js';

const sampleWarehouse: WarehouseDto = {
  id: '22222222-2222-4222-8222-222222222222',
  warehouseCode: 'WH-CENTRAL',
  name: 'Central Yard',
  address: 'Plot 12, Industrial Estate',
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('warehouses API requests', () => {
  it('passes search, status, sort, and pagination params to GET /warehouses', async () => {
    let requestedUrl = '';
    const client = createApiClient('/api/v1', async (input) => {
      requestedUrl = String(input);
      return new Response(
        JSON.stringify({
          data: [sampleWarehouse],
          meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await listWarehousesRequest(client, {
      page: 1,
      limit: 10,
      sort: 'warehouseCode',
      order: 'desc',
      q: 'WH',
      isActive: true,
    });

    expect(requestedUrl).toBe(
      '/api/v1/warehouses?page=1&limit=10&sort=warehouseCode&order=desc&q=WH&isActive=true',
    );
    expect(result.data[0]?.warehouseCode).toBe('WH-CENTRAL');
  });

  it('supports create, update, delete, and surfaces WAREHOUSE_IN_USE conflict', async () => {
    const client = createApiClient('/api/v1', async (_input, init) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify(sampleWarehouse), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (init?.method === 'PATCH') {
        return new Response(JSON.stringify({ ...sampleWarehouse, isActive: false }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(null, { status: 204 });
    });

    await expect(
      createWarehouseRequest(client, {
        warehouseCode: 'WH-CENTRAL',
        name: 'Central Yard',
        address: 'Plot 12, Industrial Estate',
        isActive: true,
      }),
    ).resolves.toMatchObject({ id: sampleWarehouse.id });

    await expect(
      updateWarehouseRequest(client, sampleWarehouse.id, { isActive: false }),
    ).resolves.toMatchObject({ isActive: false });

    await expect(deleteWarehouseRequest(client, sampleWarehouse.id)).resolves.toBeUndefined();

    const conflictClient = createApiClient(
      '/api/v1',
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'WAREHOUSE_IN_USE',
              message: 'Cannot delete warehouse because stock balances or movement history exist',
            },
          }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        ),
    );
    await expect(deleteWarehouseRequest(conflictClient, sampleWarehouse.id)).rejects.toMatchObject({
      status: 409,
      code: 'WAREHOUSE_IN_USE',
    });
  });
});
