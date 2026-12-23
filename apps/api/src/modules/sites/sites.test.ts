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

describe('Construction Sites API (/api/v1/sites)', () => {
  it('supports full CRUD lifecycle for an unused site', async () => {
    const { app } = await createTestApp(false);
    try {
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/sites',
        payload: {
          siteCode: 'SITE-HARBOR',
          name: 'Harbor Bridge Expansion',
          address: 'Dockyard Road 8',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400010',
          siteManager: 'Meera Kulkarni',
          contactNumber: '+91-98202-77700',
          startDate: '2026-06-01',
          expectedEndDate: '2027-12-15',
          status: 'PLANNED',
          description: 'Approach ramp foundation works',
        },
      });
      expect(createRes.statusCode).toBe(201);
      const created = createRes.json();
      expect(created).toMatchObject({
        siteCode: 'SITE-HARBOR',
        name: 'Harbor Bridge Expansion',
        status: 'PLANNED',
        startDate: '2026-06-01',
        expectedEndDate: '2027-12-15',
      });

      const listRes = await app.inject({ method: 'GET', url: '/api/v1/sites' });
      expect(listRes.statusCode).toBe(200);
      expect(listRes.json().meta.total).toBe(1);

      const getRes = await app.inject({ method: 'GET', url: `/api/v1/sites/${created.id}` });
      expect(getRes.statusCode).toBe(200);
      expect(getRes.json().id).toBe(created.id);

      const updateRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/sites/${created.id}`,
        payload: { status: 'ACTIVE', expectedEndDate: '2028-01-31' },
      });
      expect(updateRes.statusCode).toBe(200);
      expect(updateRes.json()).toMatchObject({
        id: created.id,
        status: 'ACTIVE',
        expectedEndDate: '2028-01-31',
      });

      const deleteRes = await app.inject({ method: 'DELETE', url: `/api/v1/sites/${created.id}` });
      expect(deleteRes.statusCode).toBe(204);

      const missingRes = await app.inject({ method: 'GET', url: `/api/v1/sites/${created.id}` });
      expect(missingRes.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('rejects duplicate site codes (case-insensitive)', async () => {
    const { app } = await createTestApp(false);
    try {
      const first = await app.inject({
        method: 'POST',
        url: '/api/v1/sites',
        payload: {
          siteCode: 'SITE-01',
          name: 'Tower Alpha',
          address: 'Sector 1',
        },
      });
      expect(first.statusCode).toBe(201);

      const dup = await app.inject({
        method: 'POST',
        url: '/api/v1/sites',
        payload: {
          siteCode: 'site-01',
          name: 'Tower Beta',
          address: 'Sector 2',
        },
      });
      expect(dup.statusCode).toBe(409);
      expect(dup.json().error.code).toBe('DUPLICATE_SITE_CODE');
    } finally {
      await app.close();
    }
  });

  it('validates invalid calendar dates and date range on create and update', async () => {
    const { app } = await createTestApp(false);
    try {
      const badCalendar = await app.inject({
        method: 'POST',
        url: '/api/v1/sites',
        payload: {
          siteCode: 'SITE-CAL',
          name: 'Invalid Calendar Site',
          address: 'Sector 3',
          startDate: '2026-02-30',
        },
      });
      expect(badCalendar.statusCode).toBe(400);
      expect(badCalendar.json().error.code).toBe('VALIDATION_ERROR');

      const badRangeCreate = await app.inject({
        method: 'POST',
        url: '/api/v1/sites',
        payload: {
          siteCode: 'SITE-RNG',
          name: 'Bad Range Site',
          address: 'Sector 4',
          startDate: '2027-05-01',
          expectedEndDate: '2026-05-01',
        },
      });
      expect(badRangeCreate.statusCode).toBe(400);
      expect(badRangeCreate.json().error.code).toBe('VALIDATION_ERROR');

      const valid = await app.inject({
        method: 'POST',
        url: '/api/v1/sites',
        payload: {
          siteCode: 'SITE-UPD',
          name: 'Update Range Site',
          address: 'Sector 5',
          startDate: '2026-08-01',
          expectedEndDate: '2026-12-01',
        },
      });
      expect(valid.statusCode).toBe(201);

      const badRangeUpdate = await app.inject({
        method: 'PATCH',
        url: `/api/v1/sites/${valid.json().id}`,
        payload: { expectedEndDate: '2026-07-01' },
      });
      expect(badRangeUpdate.statusCode).toBe(400);
      expect(badRangeUpdate.json().error.code).toBe('INVALID_DATE_RANGE');
    } finally {
      await app.close();
    }
  });

  it('rejects deletion of a site referenced by stock balances or movements', async () => {
    const { app, store } = await createTestApp(true);
    try {
      const referenced = store.stockBalances.list().find((b) => b.locationType === 'SITE');
      expect(referenced).toBeDefined();

      const res = await app.inject({
        method: 'DELETE',
        url: `/api/v1/sites/${referenced!.locationId}`,
      });
      expect(res.statusCode).toBe(409);
      expect(res.json().error.code).toBe('SITE_IN_USE');
    } finally {
      await app.close();
    }
  });

  it('supports search by name/code, status filtering, sorting, and pagination', async () => {
    const { app } = await createTestApp(true);
    try {
      const activeRes = await app.inject({ method: 'GET', url: '/api/v1/sites?status=ACTIVE' });
      expect(activeRes.statusCode).toBe(200);
      expect(activeRes.json().meta.total).toBe(2);

      const onHoldRes = await app.inject({ method: 'GET', url: '/api/v1/sites?status=ON_HOLD' });
      expect(onHoldRes.statusCode).toBe(200);
      expect(onHoldRes.json().meta.total).toBe(1);
      expect(onHoldRes.json().data[0].siteCode).toBe('SITE-RIV');

      const byCode = await app.inject({ method: 'GET', url: '/api/v1/sites?q=site-mtr' });
      expect(byCode.statusCode).toBe(200);
      expect(byCode.json().meta.total).toBe(1);

      const byName = await app.inject({ method: 'GET', url: '/api/v1/sites?q=skyline' });
      expect(byName.statusCode).toBe(200);
      expect(byName.json().meta.total).toBe(1);

      const paged = await app.inject({
        method: 'GET',
        url: '/api/v1/sites?page=1&limit=2&sort=siteCode&order=asc',
      });
      expect(paged.statusCode).toBe(200);
      expect(paged.json().data).toHaveLength(2);
      expect(paged.json().meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });
    } finally {
      await app.close();
    }
  });
});
