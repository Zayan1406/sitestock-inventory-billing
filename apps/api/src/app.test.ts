import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { parseApiEnv } from './config/env.js';
import { createDataStore } from './store/index.js';

describe('@inventory/api foundation', () => {
  it('parses valid environment config with defaults', () => {
    const env = parseApiEnv({ NODE_ENV: 'test' });
    expect(env.API_PORT).toBe(4000);
    expect(env.API_HOST).toBe('0.0.0.0');
    expect(env.LOAD_DEMO_DATA).toBe(true);
  });

  it('serves /health/live, /api/v1/system/store-status, and OpenAPI JSON spec', async () => {
    const store = createDataStore();
    const app = await buildApp(parseApiEnv({ NODE_ENV: 'test' }), { store });
    try {
      const healthRes = await app.inject({ method: 'GET', url: '/health/live' });
      expect(healthRes.statusCode).toBe(200);
      expect(healthRes.json()).toMatchObject({
        status: 'ok',
        service: '@inventory/api',
      });

      const statusRes = await app.inject({ method: 'GET', url: '/api/v1/system/store-status' });
      expect(statusRes.statusCode).toBe(200);
      expect(statusRes.json()).toMatchObject({
        storageMode: 'in-memory',
        persistent: false,
        demoDataLoaded: true,
        collections: {
          materialCategories: 7,
          materials: 13,
          suppliers: 4,
          warehouses: 2,
          sites: 3,
          stockBalances: 12,
          stockMovements: 12,
          stockTransfers: 0,
          purchaseOrders: 0,
          goodsReceipts: 0,
          materialConsumptions: 0,
          materialReturns: 0,
          materialWastages: 0,
          bills: 3,
          billingMachines: 6,
          printJobs: 1,
        },
      });
      // Ensure raw internal records are not exposed
      expect(statusRes.json()).not.toHaveProperty('materials');
      expect(statusRes.json()).not.toHaveProperty('records');

      const specRes = await app.inject({ method: 'GET', url: '/api/v1/docs/json' });
      expect(specRes.statusCode).toBe(200);
      expect(specRes.json().openapi).toBe('3.1.0');
      expect(specRes.json().paths).toHaveProperty('/api/v1/system/store-status');
    } finally {
      await app.close();
    }
  });

  it('returns consistent JSON error envelope for unknown routes', async () => {
    const store = createDataStore();
    const app = await buildApp(parseApiEnv({ NODE_ENV: 'test', LOAD_DEMO_DATA: 'false' }), {
      store,
    });
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/does-not-exist' });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({
        error: {
          code: 'ROUTE_NOT_FOUND',
        },
      });
      expect(res.json().error.requestId).toBeTruthy();
    } finally {
      await app.close();
    }
  });
});
