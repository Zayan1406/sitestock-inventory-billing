import { describe, expect, it } from 'vitest';
import type { SiteDto } from '@inventory/shared';
import { createApiClient } from '../../lib/api-client.js';
import {
  createSiteRequest,
  deleteSiteRequest,
  listSitesRequest,
  updateSiteRequest,
} from './api.js';

const sampleSite: SiteDto = {
  id: '33333333-3333-4333-8333-333333333333',
  siteCode: 'SITE-TOWER-A',
  name: 'Skyline Residency Tower A',
  address: 'Sector 45, Baner',
  status: 'ACTIVE',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('sites API requests', () => {
  it('passes search, status, sort, and pagination params to GET /sites', async () => {
    let requestedUrl = '';
    const client = createApiClient('/api/v1', async (input) => {
      requestedUrl = String(input);
      return new Response(
        JSON.stringify({
          data: [sampleSite],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await listSitesRequest(client, {
      page: 1,
      limit: 20,
      sort: 'status',
      order: 'asc',
      q: 'TOWER',
      status: 'ACTIVE',
    });

    expect(requestedUrl).toBe(
      '/api/v1/sites?page=1&limit=20&sort=status&order=asc&q=TOWER&status=ACTIVE',
    );
    expect(result.data[0]?.siteCode).toBe('SITE-TOWER-A');
  });

  it('supports create, update, delete, and surfaces SITE_IN_USE and INVALID_DATE_RANGE errors', async () => {
    const client = createApiClient('/api/v1', async (_input, init) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify(sampleSite), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (init?.method === 'PATCH') {
        return new Response(JSON.stringify({ ...sampleSite, status: 'ON_HOLD' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(null, { status: 204 });
    });

    await expect(
      createSiteRequest(client, {
        siteCode: 'SITE-TOWER-A',
        name: 'Skyline Residency Tower A',
        address: 'Sector 45, Baner',
        status: 'ACTIVE',
      }),
    ).resolves.toMatchObject({ id: sampleSite.id });

    await expect(
      updateSiteRequest(client, sampleSite.id, { status: 'ON_HOLD' }),
    ).resolves.toMatchObject({ status: 'ON_HOLD' });

    await expect(deleteSiteRequest(client, sampleSite.id)).resolves.toBeUndefined();

    const conflictClient = createApiClient(
      '/api/v1',
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'SITE_IN_USE',
              message: 'Cannot delete site because stock balances or movement history exist',
            },
          }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        ),
    );
    await expect(deleteSiteRequest(conflictClient, sampleSite.id)).rejects.toMatchObject({
      status: 409,
      code: 'SITE_IN_USE',
    });

    const dateErrorClient = createApiClient(
      '/api/v1',
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'INVALID_DATE_RANGE',
              message: 'expectedEndDate cannot be earlier than startDate',
            },
          }),
          { status: 400, headers: { 'content-type': 'application/json' } },
        ),
    );
    await expect(
      updateSiteRequest(dateErrorClient, sampleSite.id, { expectedEndDate: '2025-01-01' }),
    ).rejects.toMatchObject({ status: 400, code: 'INVALID_DATE_RANGE' });
  });
});
