import { describe, expect, it } from 'vitest';
import type { MaterialDto } from '@inventory/shared';
import { createApiClient } from '../../lib/api-client.js';
import {
  createMaterialRequest,
  deleteMaterialRequest,
  listMaterialsRequest,
  updateMaterialRequest,
} from './api.js';

const categoryId = '11111111-1111-4111-8111-111111111111';
const sampleMaterial: MaterialDto = {
  id: '33333333-3333-4333-8333-333333333333',
  materialCode: 'CEM-OPC-53',
  name: 'OPC 53 Grade Cement',
  categoryId,
  unit: 'bag',
  reorderLevel: '50.0000',
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('materials API requests', () => {
  it('passes search, categoryId, status, sort, and pagination params to GET /materials', async () => {
    let requestedUrl = '';
    const client = createApiClient('/api/v1', async (input) => {
      requestedUrl = String(input);
      return new Response(
        JSON.stringify({
          data: [sampleMaterial],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await listMaterialsRequest(client, {
      page: 1,
      limit: 20,
      sort: 'materialCode',
      order: 'asc',
      q: 'CEM',
      categoryId,
      isActive: true,
    });

    expect(requestedUrl).toBe(
      `/api/v1/materials?page=1&limit=20&sort=materialCode&order=asc&q=CEM&categoryId=${categoryId}&isActive=true`,
    );
    expect(result.data[0]?.materialCode).toBe('CEM-OPC-53');
  });

  it('supports create, update, delete, and surfaces MATERIAL_IN_USE errors', async () => {
    const client = createApiClient('/api/v1', async (_input, init) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify(sampleMaterial), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (init?.method === 'PATCH') {
        return new Response(JSON.stringify({ ...sampleMaterial, isActive: false }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(null, { status: 204 });
    });

    const created = await createMaterialRequest(client, {
      materialCode: 'CEM-OPC-53',
      name: 'OPC 53 Grade Cement',
      categoryId,
      unit: 'bag',
      reorderLevel: '50',
      isActive: true,
    });
    expect(created.id).toBe(sampleMaterial.id);

    const updated = await updateMaterialRequest(client, sampleMaterial.id, { isActive: false });
    expect(updated.isActive).toBe(false);

    await expect(deleteMaterialRequest(client, sampleMaterial.id)).resolves.toBeUndefined();

    const inUseClient = createApiClient(
      '/api/v1',
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'MATERIAL_IN_USE',
              message: 'Cannot delete material because stock balances exist',
            },
          }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        ),
    );
    await expect(deleteMaterialRequest(inUseClient, sampleMaterial.id)).rejects.toMatchObject({
      status: 409,
      code: 'MATERIAL_IN_USE',
    });
  });
});
