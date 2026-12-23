import { describe, expect, it } from 'vitest';
import type { CategoryDto } from '@inventory/shared';
import { createApiClient } from '../../lib/api-client.js';
import {
  createCategoryRequest,
  deleteCategoryRequest,
  fetchAllCategoriesRequest,
  listCategoriesRequest,
  updateCategoryRequest,
} from './api.js';

const catA: CategoryDto = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Aggregates',
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

const catB: CategoryDto = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Cement',
  description: 'Binders',
  isActive: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('categories API requests', () => {
  it('passes search, status, sort, and pagination params to GET /categories', async () => {
    let requestedUrl = '';
    const client = createApiClient('/api/v1', async (input) => {
      requestedUrl = String(input);
      return new Response(
        JSON.stringify({
          data: [catA],
          meta: { page: 2, limit: 10, total: 11, totalPages: 2 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await listCategoriesRequest(client, {
      page: 2,
      limit: 10,
      sort: 'name',
      order: 'asc',
      q: 'agg',
      isActive: true,
    });

    expect(requestedUrl).toBe(
      '/api/v1/categories?page=2&limit=10&sort=name&order=asc&q=agg&isActive=true',
    );
    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(11);
  });

  it('fetches all pages in fetchAllCategoriesRequest', async () => {
    const requestedPages: string[] = [];
    const client = createApiClient('/api/v1', async (input) => {
      const url = new URL(String(input), 'http://localhost');
      const page = url.searchParams.get('page') ?? '1';
      requestedPages.push(page);
      return new Response(
        JSON.stringify({
          data: page === '1' ? [catA] : [catB],
          meta: { page: Number(page), limit: 100, total: 101, totalPages: 2 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const categories = await fetchAllCategoriesRequest(client);
    expect(requestedPages).toEqual(['1', '2']);
    expect(categories.map((c) => c.id)).toEqual([catA.id, catB.id]);
  });

  it('supports create, update, and delete requests and propagates conflict errors', async () => {
    const client = createApiClient('/api/v1', async (_input, init) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify(catA), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (init?.method === 'PATCH') {
        return new Response(JSON.stringify({ ...catA, isActive: false }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(null, { status: 204 });
    });

    const created = await createCategoryRequest(client, { name: 'Aggregates', isActive: true });
    expect(created.id).toBe(catA.id);

    const updated = await updateCategoryRequest(client, catA.id, { isActive: false });
    expect(updated.isActive).toBe(false);

    await expect(deleteCategoryRequest(client, catA.id)).resolves.toBeUndefined();

    const conflictClient = createApiClient(
      '/api/v1',
      async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'DUPLICATE_CATEGORY_NAME',
              message: 'A material category named "Aggregates" already exists',
            },
          }),
          { status: 409, headers: { 'content-type': 'application/json' } },
        ),
    );
    await expect(
      createCategoryRequest(conflictClient, { name: 'Aggregates', isActive: true }),
    ).rejects.toMatchObject({ status: 409, code: 'DUPLICATE_CATEGORY_NAME' });
  });
});
