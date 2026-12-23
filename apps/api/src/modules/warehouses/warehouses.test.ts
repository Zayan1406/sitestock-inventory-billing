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

describe('Warehouses API (/api/v1/warehouses)', () => {
  it('supports full CRUD lifecycle for an unused warehouse', async () => {
    const { app } = await createTestApp(false);
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/warehouses',
        payload: {
          warehouseCode: 'WH-EAST',
          name: 'East Logistics Hub',
          address: 'Plot 7, Eastern Industrial Park',
          city: 'Pune',
          state: 'Maharashtra',
          pincode: '411014',
          contactPerson: 'Vikram Rao',
          phone: '+91-98201-99900',
          description: 'Overflow yard',
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = createRes.json();
      expect(created).toMatchObject({
        warehouseCode: 'WH-EAST',
        name: 'East Logistics Hub',
        isActive: true,
      });

      const listRes = await app.inject({ method: 'GET', url: '/api/v1/warehouses' });
      expect(listRes.statusCode).toBe(200);
      expect(listRes.json().meta.total).toBe(1);

      const getRes = await app.inject({
        method: 'GET',
        url: `/api/v1/warehouses/${created.id}`,
      });
      expect(getRes.statusCode).toBe(200);
      expect(getRes.json().id).toBe(created.id);

      const updateRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/warehouses/${created.id}`,
        payload: { name: 'East Regional Depot', isActive: false },
      });
      expect(updateRes.statusCode).toBe(200);
      expect(updateRes.json()).toMatchObject({
        id: created.id,
        name: 'East Regional Depot',
        isActive: false,
      });

      const deleteRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/warehouses/${created.id}`,
      });
      expect(deleteRes.statusCode).toBe(204);

      const missingRes = await app.inject({
        method: 'GET',
        url: `/api/v1/warehouses/${created.id}`,
      });
      expect(missingRes.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('rejects duplicate warehouse codes (case-insensitive)', async () => {
    const { app } = await createTestApp(false);
    try {
      const first = await app.inject({
        method: 'POST',
        url: '/api/v1/warehouses',
        payload: {
          warehouseCode: 'WH-01',
          name: 'Main Yard',
          address: 'Road 1',
        },
      });
      expect(first.statusCode).toBe(201);

      const dup = await app.inject({
        method: 'POST',
        url: '/api/v1/warehouses',
        payload: {
          warehouseCode: 'wh-01',
          name: 'Duplicate Yard',
          address: 'Road 2',
        },
      });
      expect(dup.statusCode).toBe(409);
      expect(dup.json().error.code).toBe('DUPLICATE_WAREHOUSE_CODE');
    } finally {
      await app.close();
    }
  });

  it('rejects deletion of a warehouse referenced by stock balances or movements', async () => {
    const { app, store } = await createTestApp(true);
    try {
      const referenced = store.stockBalances.list().find((b) => b.locationType === 'WAREHOUSE');
      expect(referenced).toBeDefined();

      const res = await app.inject({
        method: 'DELETE',
        url: `/api/v1/warehouses/${referenced!.locationId}`,
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('WAREHOUSE_IN_USE');
    } finally {
      await app.close();
    }
  });

  it('supports search by name/code, active filtering, sorting, and pagination', async () => {
    const { app } = await createTestApp(true);
    try {
      const byName = await app.inject({ method: 'GET', url: '/api/v1/warehouses?q=corridor' });
      expect(byName.statusCode).toBe(200);
      expect(byName.json().meta.total).toBe(1);
      expect(byName.json().data[0].warehouseCode).toBe('WH-NTH');

      const byCode = await app.inject({ method: 'GET', url: '/api/v1/warehouses?q=wh-ctr' });
      expect(byCode.statusCode).toBe(200);
      expect(byCode.json().meta.total).toBe(1);

      const paged = await app.inject({
        method: 'GET',
        url: '/api/v1/warehouses?page=1&limit=1&sort=warehouseCode&order=asc',
      });
      expect(paged.statusCode).toBe(200);
      expect(paged.json().data).toHaveLength(1);
      expect(paged.json().meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

      const inactive = await app.inject({
        method: 'GET',
        url: '/api/v1/warehouses?isActive=false',
      });
      expect(inactive.statusCode).toBe(200);
      expect(inactive.json().meta.total).toBe(0);
    } finally {
      await app.close();
    }
  });
});
