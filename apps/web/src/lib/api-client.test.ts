import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  ApiClientError,
  buildUrl,
  createApiClient,
  registerUnauthorizedHandler,
} from './api-client.js';

describe('api-client', () => {
  it('builds URLs with normalized base path and defined query params', () => {
    expect(buildUrl('/api/v1/', '/dashboard/summary')).toBe('/api/v1/dashboard/summary');
    expect(
      buildUrl('/api/v1', '/dashboard/recent-activity', {
        page: 2,
        limit: 10,
        warehouseId: undefined,
        empty: '',
      }),
    ).toBe('/api/v1/dashboard/recent-activity?page=2&limit=10');
  });

  it('validates successful JSON responses against Zod schemas', async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ ok: true, count: 4 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });

    const client = createApiClient('/api/v1', fakeFetch);
    const result = await client.get('/test', z.object({ ok: z.boolean(), count: z.number() }));
    expect(result).toEqual({ ok: true, count: 4 });
  });

  it('parses standard backend error envelopes into ApiClientError', async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'NOT_FOUND',
            message: 'Warehouse not found',
            requestId: 'req-123',
          },
        }),
        { status: 404, headers: { 'content-type': 'application/json' } },
      );

    const client = createApiClient('/api/v1', fakeFetch);
    await expect(client.get('/missing', z.object({}))).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 404,
      code: 'NOT_FOUND',
      message: 'Warehouse not found',
      requestId: 'req-123',
    });
  });

  it('wraps network failures in ApiClientError with NETWORK_ERROR code', async () => {
    const fakeFetch: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };

    const client = createApiClient('/api/v1', fakeFetch);
    await expect(client.get('/dashboard/summary', z.object({}))).rejects.toBeInstanceOf(
      ApiClientError,
    );
  });

  it('sends JSON bodies for POST and PATCH requests and validates responses', async () => {
    const captured: Array<{ method: string; url: string; body: string | null }> = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      captured.push({
        method: init?.method ?? 'GET',
        url: String(input),
        body: typeof init?.body === 'string' ? init.body : null,
      });
      return new Response(JSON.stringify({ id: 'abc', name: 'Updated' }), {
        status: init?.method === 'POST' ? 201 : 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const client = createApiClient('/api/v1', fakeFetch);
    const schema = z.object({ id: z.string(), name: z.string() });

    const created = await client.post('/categories', { name: 'Steel' }, schema);
    const updated = await client.patch('/categories/abc', { name: 'Updated' }, schema);

    expect(created).toEqual({ id: 'abc', name: 'Updated' });
    expect(updated).toEqual({ id: 'abc', name: 'Updated' });
    expect(captured).toEqual([
      { method: 'POST', url: '/api/v1/categories', body: JSON.stringify({ name: 'Steel' }) },
      {
        method: 'PATCH',
        url: '/api/v1/categories/abc',
        body: JSON.stringify({ name: 'Updated' }),
      },
    ]);
  });

  it('handles 204 No Content responses cleanly on DELETE', async () => {
    let seenMethod: string | undefined;
    const fakeFetch: typeof fetch = async (_input, init) => {
      seenMethod = init?.method;
      return new Response(null, { status: 204 });
    };

    const client = createApiClient('/api/v1', fakeFetch);
    await expect(client.delete('/categories/abc')).resolves.toBeUndefined();
    expect(seenMethod).toBe('DELETE');
  });

  it('preserves conflict error codes and messages on mutating requests', async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          error: {
            code: 'CATEGORY_IN_USE',
            message: 'Cannot delete category because it is referenced by existing materials',
          },
        }),
        { status: 409, headers: { 'content-type': 'application/json' } },
      );

    const client = createApiClient('/api/v1', fakeFetch);
    await expect(client.delete('/categories/abc')).rejects.toMatchObject({
      status: 409,
      code: 'CATEGORY_IN_USE',
    });
  });

  it('always sends credentials: include and notifies unauthorized handler only on protected 401s', async () => {
    const credentialsSeen: Array<RequestCredentials | undefined> = [];
    const onUnauthorized = vi.fn();
    const unregister = registerUnauthorizedHandler(onUnauthorized);

    try {
      const fakeFetch: typeof fetch = async (_input, init) => {
        credentialsSeen.push(init?.credentials);
        return new Response(
          JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } }),
          { status: 401, headers: { 'content-type': 'application/json' } },
        );
      };

      const client = createApiClient('/api/v1', fakeFetch);
      await expect(client.get('/auth/me', z.object({}))).rejects.toMatchObject({ status: 401 });
      await expect(client.post('/auth/login', {}, z.object({}))).rejects.toMatchObject({
        status: 401,
      });
      await expect(client.get('/materials', z.object({}))).rejects.toMatchObject({ status: 401 });

      expect(credentialsSeen).toEqual(['include', 'include', 'include']);
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
      expect(onUnauthorized).toHaveBeenCalledWith('/materials');
    } finally {
      unregister();
    }
  });
});
