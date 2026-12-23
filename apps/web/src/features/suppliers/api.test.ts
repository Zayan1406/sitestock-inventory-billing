import { describe, expect, it } from 'vitest';
import type { SupplierDto } from '@inventory/shared';
import { createApiClient } from '../../lib/api-client.js';
import {
  createSupplierRequest,
  deleteSupplierRequest,
  listSuppliersRequest,
  updateSupplierRequest,
} from './api.js';

const sampleSupplier: SupplierDto = {
  id: '11111111-1111-4111-8111-111111111111',
  supplierCode: 'SUP-001',
  name: 'Apex Building Supplies',
  phone: '+91 98765 43210',
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('suppliers API requests', () => {
  it('passes search, status, sort, and pagination params to GET /suppliers', async () => {
    let requestedUrl = '';
    const client = createApiClient('/api/v1', async (input) => {
      requestedUrl = String(input);
      return new Response(
        JSON.stringify({
          data: [sampleSupplier],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await listSuppliersRequest(client, {
      page: 1,
      limit: 20,
      sort: 'supplierCode',
      order: 'asc',
      q: '98765',
      isActive: true,
    });

    expect(requestedUrl).toBe(
      '/api/v1/suppliers?page=1&limit=20&sort=supplierCode&order=asc&q=98765&isActive=true',
    );
    expect(result.data[0]?.supplierCode).toBe('SUP-001');
  });

  it('supports create, update, delete, and surfaces SUPPLIER_IN_USE conflict', async () => {
    const client = createApiClient('/api/v1', async (_input, init) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify(sampleSupplier), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (init?.method === 'PATCH') {
        return new Response(JSON.stringify({ ...sampleSupplier, isActive: false }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(null, { status: 204 });
    });

    await expect(
      createSupplierRequest(client, {
        supplierCode: 'SUP-001',
        name: 'Apex Building Supplies',
        phone: '+91 98765 43210',
        isActive: true,
      }),
    ).resolves.toMatchObject({ id: sampleSupplier.id });

    await expect(
      updateSupplierRequest(client, sampleSupplier.id, { isActive: false }),
    ).resolves.toMatchObject({ isActive: false });

    await expect(deleteSupplierRequest(client, sampleSupplier.id)).resolves.toBeUndefined();

    const conflictClient = createApiClient(
      '/api/v1',
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'SUPPLIER_IN_USE',
              message: 'Cannot delete supplier because it is referenced by existing records',
            },
          }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        ),
    );
    await expect(deleteSupplierRequest(conflictClient, sampleSupplier.id)).rejects.toMatchObject({
      status: 409,
      code: 'SUPPLIER_IN_USE',
    });
  });
});
