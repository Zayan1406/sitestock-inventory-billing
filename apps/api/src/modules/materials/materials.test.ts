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

describe('Materials API (/api/v1/materials)', () => {
  it('supports full CRUD lifecycle for an unused material and normalizes reorderLevel', async () => {
    const { app } = await createTestApp(false);
    try {
      const catRes = await app.inject({
        method: 'POST',
        url: '/api/v1/categories',
        payload: { name: 'Hardware' },
      });
      const categoryId = catRes.json().id;

      // Create
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/materials',
        payload: {
          materialCode: 'MAT-HDW-001',
          name: 'Anchor Bolt M12',
          categoryId,
          unit: 'piece',
          description: 'Galvanized steel anchor bolt',
          reorderLevel: '50.5',
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = createRes.json();
      expect(created).toMatchObject({
        materialCode: 'MAT-HDW-001',
        name: 'Anchor Bolt M12',
        categoryId,
        unit: 'piece',
        reorderLevel: '50.5000',
        isActive: true,
      });

      // Retrieve by ID
      const getRes = await app.inject({
        method: 'GET',
        url: `/api/v1/materials/${created.id}`,
      });
      expect(getRes.statusCode).toBe(200);
      expect(getRes.json().id).toBe(created.id);

      // Update
      const updateRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/materials/${created.id}`,
        payload: { name: 'Anchor Bolt M12 Heavy Duty', reorderLevel: '75', isActive: false },
      });
      expect(updateRes.statusCode).toBe(200);
      expect(updateRes.json()).toMatchObject({
        id: created.id,
        name: 'Anchor Bolt M12 Heavy Duty',
        reorderLevel: '75.0000',
        isActive: false,
      });

      // Delete unused material
      const deleteRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/materials/${created.id}`,
      });
      expect(deleteRes.statusCode).toBe(204);

      const getAfterDelete = await app.inject({
        method: 'GET',
        url: `/api/v1/materials/${created.id}`,
      });
      expect(getAfterDelete.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('rejects duplicate material codes (case-insensitive)', async () => {
    const { app } = await createTestApp(false);
    try {
      const cat = await app.inject({
        method: 'POST',
        url: '/api/v1/categories',
        payload: { name: 'Steel' },
      });
      const categoryId = cat.json().id;

      const first = await app.inject({
        method: 'POST',
        url: '/api/v1/materials',
        payload: {
          materialCode: 'MAT-001',
          name: 'Rebar 10mm',
          categoryId,
          unit: 'metric_tonne',
        },
      });
      expect(first.statusCode).toBe(201);

      const dup = await app.inject({
        method: 'POST',
        url: '/api/v1/materials',
        payload: {
          materialCode: 'mat-001',
          name: 'Duplicate Rebar',
          categoryId,
          unit: 'metric_tonne',
        },
      });
      expect(dup.statusCode).toBe(409);
      expect(dup.json().error.code).toBe('DUPLICATE_MATERIAL_CODE');
    } finally {
      await app.close();
    }
  });

  it('rejects invalid categoryId, unsupported units, and negative reorder levels', async () => {
    const { app } = await createTestApp(false);
    try {
      const cat = await app.inject({
        method: 'POST',
        url: '/api/v1/categories',
        payload: { name: 'Aggregates' },
      });
      const validCategoryId = cat.json().id;
      const missingCategoryId = '00000000-0000-4000-8000-000000000999';

      const badCatRes = await app.inject({
        method: 'POST',
        url: '/api/v1/materials',
        payload: {
          materialCode: 'MAT-BAD-CAT',
          name: 'Sand',
          categoryId: missingCategoryId,
          unit: 'cft',
        },
      });
      expect(badCatRes.statusCode).toBe(400);
      expect(badCatRes.json().error.code).toBe('INVALID_CATEGORY_ID');

      const badUnitRes = await app.inject({
        method: 'POST',
        url: '/api/v1/materials',
        payload: {
          materialCode: 'MAT-BAD-UNIT',
          name: 'Sand',
          categoryId: validCategoryId,
          unit: 'gallons',
        },
      });
      expect(badUnitRes.statusCode).toBe(400);
      expect(badUnitRes.json().error.code).toBe('VALIDATION_ERROR');

      const negReorderRes = await app.inject({
        method: 'POST',
        url: '/api/v1/materials',
        payload: {
          materialCode: 'MAT-NEG',
          name: 'Gravel',
          categoryId: validCategoryId,
          unit: 'm3',
          reorderLevel: '-10.00',
        },
      });
      expect(negReorderRes.statusCode).toBe(400);
      expect(negReorderRes.json().error.code).toBe('VALIDATION_ERROR');
    } finally {
      await app.close();
    }
  });

  it('prevents deleting a seeded material referenced by stock balances or movements', async () => {
    const { app, store } = await createTestApp(true);
    try {
      const seededMaterialId = store.stockBalances.list()[0]?.materialId;
      expect(seededMaterialId).toBeTruthy();

      const res = await app.inject({
        method: 'DELETE',
        url: `/api/v1/materials/${seededMaterialId}`,
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('MATERIAL_IN_USE');
    } finally {
      await app.close();
    }
  });

  it('supports search, category/active filtering, sorting, and pagination', async () => {
    const { app, store } = await createTestApp(true);
    try {
      const cementCategory = store.materialCategories.findOne((c) => c.name === 'Cement & Binders');
      expect(cementCategory).not.toBeNull();

      // Filter by category
      const byCat = await app.inject({
        method: 'GET',
        url: `/api/v1/materials?categoryId=${cementCategory!.id}`,
      });
      expect(byCat.statusCode).toBe(200);
      expect(byCat.json().meta.total).toBe(2);

      // Search by material code
      const byCode = await app.inject({
        method: 'GET',
        url: '/api/v1/materials?q=mat-stl-001',
      });
      expect(byCode.statusCode).toBe(200);
      expect(byCode.json().meta.total).toBe(1);
      expect(byCode.json().data[0].materialCode).toBe('MAT-STL-001');

      // Search by name
      const byName = await app.inject({
        method: 'GET',
        url: '/api/v1/materials?q=cement',
      });
      expect(byName.statusCode).toBe(200);
      expect(byName.json().meta.total).toBe(2);

      // Pagination
      const page1 = await app.inject({
        method: 'GET',
        url: '/api/v1/materials?page=1&limit=4&sort=materialCode&order=asc',
      });
      expect(page1.statusCode).toBe(200);
      expect(page1.json().data).toHaveLength(4);
      expect(page1.json().meta).toEqual({ page: 1, limit: 4, total: 13, totalPages: 4 });

      // Inactive filter
      const inactive = await app.inject({
        method: 'GET',
        url: '/api/v1/materials?isActive=false',
      });
      expect(inactive.statusCode).toBe(200);
      expect(inactive.json().meta.total).toBe(0);
    } finally {
      await app.close();
    }
  });

  it('rejects updating a material to a non-existent categoryId', async () => {
    const { app, store } = await createTestApp(true);
    try {
      const material = store.materials.list()[0]!;
      const res = await app.inject({
        method: 'PATCH',
        url: `/api/v1/materials/${material.id}`,
        payload: { categoryId: '00000000-0000-4000-8000-000000000999' },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('INVALID_CATEGORY_ID');
    } finally {
      await app.close();
    }
  });
});
