import { describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { parseApiEnv } from '../../config/env.js';
import { createDataStore } from '../../store/index.js';
import { attachTestAuth } from '../../test/auth-test-helper.js';
import { deleteSupplier } from './suppliers.service.js';
import { ConflictError } from '../../lib/errors.js';

async function createTestApp(loadDemoData = false) {
  const store = createDataStore();
  const app = await buildApp(
    parseApiEnv({ NODE_ENV: 'test', LOAD_DEMO_DATA: loadDemoData ? 'true' : 'false' }),
    { store },
  );
  attachTestAuth(app, store, 'ADMIN');
  return { app, store };
}

describe('Suppliers API (/api/v1/suppliers)', () => {
  it('supports full CRUD lifecycle for an unused supplier', async () => {
    const { app } = await createTestApp(false);
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/suppliers',
        payload: {
          supplierCode: 'SUP-101',
          name: 'Kalyani Construction Supply',
          contactPerson: 'Arjun Deshpande',
          phone: '+91-98765-43210',
          email: 'orders@kalyani.example.com',
          address: 'Sector 4, Pune',
          gstNumber: '27AAACK1234M1Z5',
          notes: 'Net 30 payment terms',
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = createRes.json();
      expect(created).toMatchObject({
        supplierCode: 'SUP-101',
        name: 'Kalyani Construction Supply',
        contactPerson: 'Arjun Deshpande',
        phone: '+91-98765-43210',
        email: 'orders@kalyani.example.com',
        isActive: true,
      });

      const listRes = await app.inject({ method: 'GET', url: '/api/v1/suppliers' });
      expect(listRes.statusCode).toBe(200);
      expect(listRes.json().meta.total).toBe(1);

      const getRes = await app.inject({
        method: 'GET',
        url: `/api/v1/suppliers/${created.id}`,
      });
      expect(getRes.statusCode).toBe(200);
      expect(getRes.json().id).toBe(created.id);

      const updateRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/suppliers/${created.id}`,
        payload: { name: 'Kalyani Buildmart', isActive: false },
      });
      expect(updateRes.statusCode).toBe(200);
      expect(updateRes.json()).toMatchObject({
        id: created.id,
        name: 'Kalyani Buildmart',
        isActive: false,
      });

      const deleteRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/suppliers/${created.id}`,
      });
      expect(deleteRes.statusCode).toBe(204);

      const missingRes = await app.inject({
        method: 'GET',
        url: `/api/v1/suppliers/${created.id}`,
      });
      expect(missingRes.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('rejects duplicate supplier codes (case-insensitive) and invalid emails', async () => {
    const { app } = await createTestApp(false);
    try {
      const first = await app.inject({
        method: 'POST',
        url: '/api/v1/suppliers',
        payload: {
          supplierCode: 'SUP-DUP',
          name: 'First Supplier',
          phone: '555-010-2000',
        },
      });
      expect(first.statusCode).toBe(201);

      const dup = await app.inject({
        method: 'POST',
        url: '/api/v1/suppliers',
        payload: {
          supplierCode: 'sup-dup',
          name: 'Second Supplier',
          phone: '555-010-3000',
        },
      });
      expect(dup.statusCode).toBe(409);
      expect(dup.json().error.code).toBe('DUPLICATE_SUPPLIER_CODE');

      const badEmail = await app.inject({
        method: 'POST',
        url: '/api/v1/suppliers',
        payload: {
          supplierCode: 'SUP-EMAIL',
          name: 'Bad Email Supplier',
          phone: '+1 (555) 123-4567',
          email: 'not-an-email',
        },
      });
      expect(badEmail.statusCode).toBe(400);
      expect(badEmail.json().error.code).toBe('VALIDATION_ERROR');
    } finally {
      await app.close();
    }
  });

  it('supports search by name, code, phone, active filtering, and pagination', async () => {
    const { app } = await createTestApp(true);
    try {
      const byName = await app.inject({ method: 'GET', url: '/api/v1/suppliers?q=bharat' });
      expect(byName.statusCode).toBe(200);
      expect(byName.json().meta.total).toBe(1);

      const byCode = await app.inject({ method: 'GET', url: '/api/v1/suppliers?q=sup-003' });
      expect(byCode.statusCode).toBe(200);
      expect(byCode.json().meta.total).toBe(1);

      const byPhone = await app.inject({ method: 'GET', url: '/api/v1/suppliers?q=11004' });
      expect(byPhone.statusCode).toBe(200);
      expect(byPhone.json().meta.total).toBe(1);
      expect(byPhone.json().data[0].supplierCode).toBe('SUP-004');

      const paged = await app.inject({
        method: 'GET',
        url: '/api/v1/suppliers?page=1&limit=2&sort=supplierCode&order=asc',
      });
      expect(paged.statusCode).toBe(200);
      expect(paged.json().data).toHaveLength(2);
      expect(paged.json().meta).toEqual({ page: 1, limit: 2, total: 4, totalPages: 2 });

      const inactive = await app.inject({ method: 'GET', url: '/api/v1/suppliers?isActive=false' });
      expect(inactive.statusCode).toBe(200);
      expect(inactive.json().meta.total).toBe(0);
    } finally {
      await app.close();
    }
  });

  it('supports extensible reference guards to block deleting referenced suppliers', () => {
    const store = createDataStore();
    store.loadDemoDataOnce();
    const supplier = store.suppliers.list()[0]!;

    expect(() => deleteSupplier(store, supplier.id, [(id) => id === supplier.id])).toThrow(
      ConflictError,
    );
    expect(store.suppliers.exists(supplier.id)).toBe(true);
  });
});
