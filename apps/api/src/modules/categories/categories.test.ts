import { describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { parseApiEnv } from '../../config/env.js';
import { createDataStore } from '../../store/index.js';
import { attachTestAuth } from '../../test/auth-test-helper.js';

async function createTestApp(loadDemoData = false) {
  const store = createDataStore();
  const app = await buildApp(
    parseApiEnv({ NODE_ENV: 'test', LOAD_DEMO_DATA: loadDemoData ? 'true' : 'false' }),
    { store },
  );
  attachTestAuth(app, store, 'ADMIN');
  return { app, store };
}

describe('Material Categories API (/api/v1/categories)', () => {
  it('supports full CRUD lifecycle for an unused category', async () => {
    const { app } = await createTestApp(false);
    try {
      // Create
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/categories',
        payload: {
          name: 'Electrical Conduits',
          description: 'PVC conduits and junction boxes',
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = createRes.json();
      expect(created).toMatchObject({
        name: 'Electrical Conduits',
        description: 'PVC conduits and junction boxes',
        isActive: true,
      });
      expect(created.id).toBeTruthy();

      // List
      const listRes = await app.inject({ method: 'GET', url: '/api/v1/categories' });
      expect(listRes.statusCode).toBe(200);
      expect(listRes.json().data).toHaveLength(1);
      expect(listRes.json().meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });

      // Get by ID
      const getRes = await app.inject({
        method: 'GET',
        url: `/api/v1/categories/${created.id}`,
      });
      expect(getRes.statusCode).toBe(200);
      expect(getRes.json().id).toBe(created.id);

      // Update
      const updateRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/categories/${created.id}`,
        payload: { name: 'Electrical & Conduits', isActive: false },
      });
      expect(updateRes.statusCode).toBe(200);
      expect(updateRes.json()).toMatchObject({
        id: created.id,
        name: 'Electrical & Conduits',
        isActive: false,
      });

      // Filter by active/inactive status
      const inactiveRes = await app.inject({
        method: 'GET',
        url: '/api/v1/categories?isActive=false',
      });
      expect(inactiveRes.statusCode).toBe(200);
      expect(inactiveRes.json().data).toHaveLength(1);

      const activeRes = await app.inject({
        method: 'GET',
        url: '/api/v1/categories?isActive=true',
      });
      expect(activeRes.statusCode).toBe(200);
      expect(activeRes.json().data).toHaveLength(0);

      // Delete unused category
      const deleteRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/categories/${created.id}`,
      });
      expect(deleteRes.statusCode).toBe(204);

      const missingRes = await app.inject({
        method: 'GET',
        url: `/api/v1/categories/${created.id}`,
      });
      expect(missingRes.statusCode).toBe(404);
      expect(missingRes.json().error.code).toBe('NOT_FOUND');
    } finally {
      await app.close();
    }
  });

  it('rejects duplicate category names (case-insensitive) on create and update', async () => {
    const { app } = await createTestApp(false);
    try {
      const first = await app.inject({
        method: 'POST',
        url: '/api/v1/categories',
        payload: { name: 'Plumbing' },
      });
      expect(first.statusCode).toBe(201);

      const dup = await app.inject({
        method: 'POST',
        url: '/api/v1/categories',
        payload: { name: '  plumbing  ' },
      });
      expect(dup.statusCode).toBe(409);
      expect(dup.json().error.code).toBe('DUPLICATE_CATEGORY_NAME');

      const second = await app.inject({
        method: 'POST',
        url: '/api/v1/categories',
        payload: { name: 'Sanitaryware' },
      });
      expect(second.statusCode).toBe(201);

      const renameDup = await app.inject({
        method: 'PATCH',
        url: `/api/v1/categories/${second.json().id}`,
        payload: { name: 'PLUMBING' },
      });
      expect(renameDup.statusCode).toBe(409);
      expect(renameDup.json().error.code).toBe('DUPLICATE_CATEGORY_NAME');
    } finally {
      await app.close();
    }
  });

  it('rejects deletion of a category referenced by existing materials', async () => {
    const { app, store } = await createTestApp(true);
    try {
      const referencedCategoryId = store.materials.list()[0]?.categoryId;
      expect(referencedCategoryId).toBeTruthy();

      const res = await app.inject({
        method: 'DELETE',
        url: `/api/v1/categories/${referencedCategoryId}`,
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('CATEGORY_IN_USE');
    } finally {
      await app.close();
    }
  });
});
