import type { z } from 'zod';
import { apiErrorSchema } from '@inventory/shared';
import { parseWebEnv } from './env.js';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | undefined;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    status: number,
    code: string,
    message: string,
    options?: {
      requestId?: string | undefined;
      details?: Record<string, unknown> | undefined;
    },
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.requestId = options?.requestId;
    this.details = options?.details;
  }
}

type UnauthorizedHandler = (path: string) => void;

let unauthorizedHandler: UnauthorizedHandler | null = null;

/**
 * Registers a single app-level callback invoked when a protected endpoint returns 401.
 * Auth bootstrap (/auth/me), login (/auth/login), and logout (/auth/logout) are excluded
 * so credential failures and unauthenticated startups never cause redirect loops.
 */
export function registerUnauthorizedHandler(handler: UnauthorizedHandler | null): () => void {
  unauthorizedHandler = handler;
  return () => {
    if (unauthorizedHandler === handler) {
      unauthorizedHandler = null;
    }
  };
}

export function notifyUnauthorized(path: string): void {
  if (path.includes('/auth/login') || path.includes('/auth/logout') || path.includes('/auth/me')) {
    return;
  }
  unauthorizedHandler?.(path);
}

export function formatApiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) {
    if (error.status === 0) {
      return 'Unable to reach the inventory API server. Please check your connection and try again.';
    }
    if (error.status === 403) {
      if (error.code === 'SITE_SCOPE_RESTRICTED') {
        return (
          error.message ||
          'Access is restricted to your assigned construction sites. Contact an administrator if you need access to this site.'
        );
      }
      return error.message || 'You do not have permission to perform this action.';
    }
    if (error.status >= 500) {
      return error.message || 'A server error occurred. Please try again.';
    }
    return error.message || fallback;
  }
  return error instanceof Error ? error.message : fallback;
}

export type QueryParamValue = string | number | boolean | undefined;

export function buildUrl(
  baseUrl: string,
  path: string,
  params?: Record<string, QueryParamValue>,
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const fullPath = `${normalizedBase}${normalizedPath}`;

  if (!params) {
    return fullPath;
  }

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `${fullPath}?${qs}` : fullPath;
}

export function createApiClient(
  baseUrl: string,
  fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
) {
  async function request<TSchema extends z.ZodTypeAny>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    options?: {
      params?: Record<string, QueryParamValue> | undefined;
      body?: unknown;
      schema?: TSchema | undefined;
      headers?: Record<string, string> | undefined;
    },
  ): Promise<z.infer<TSchema>> {
    const url = buildUrl(baseUrl, path, options?.params);
    const headers: Record<string, string> = { Accept: 'application/json', ...options?.headers };
    const init: RequestInit = { method, headers, credentials: 'include' };

    if (options?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }

    let response: Response;
    try {
      response = await fetchImpl(url, init);
    } catch {
      throw new ApiClientError(
        0,
        'NETWORK_ERROR',
        'Unable to reach the inventory API server. Ensure the backend service is running.',
      );
    }

    if (response.status === 204) {
      return undefined as z.infer<TSchema>;
    }

    const contentType = response.headers.get('content-type') ?? '';
    const payload: unknown = contentType.includes('application/json')
      ? await response.json()
      : undefined;

    if (!response.ok) {
      if (response.status === 401) {
        notifyUnauthorized(path);
      }
      const parsedError = apiErrorSchema.safeParse(payload);
      if (parsedError.success) {
        throw new ApiClientError(
          response.status,
          parsedError.data.error.code,
          parsedError.data.error.message,
          {
            requestId: parsedError.data.error.requestId,
            details: parsedError.data.error.details,
          },
        );
      }
      throw new ApiClientError(
        response.status,
        'HTTP_ERROR',
        `Request failed with status ${response.status}`,
      );
    }

    if (!options?.schema) {
      return undefined as z.infer<TSchema>;
    }

    return options.schema.parse(payload);
  }

  return {
    get<TSchema extends z.ZodTypeAny>(
      path: string,
      schema: TSchema,
      params?: Record<string, QueryParamValue>,
    ): Promise<z.infer<TSchema>> {
      return request('GET', path, { schema, params });
    },

    post<TSchema extends z.ZodTypeAny>(
      path: string,
      body: unknown,
      schema: TSchema,
      headers?: Record<string, string>,
    ): Promise<z.infer<TSchema>> {
      return request('POST', path, { body, schema, headers });
    },

    patch<TSchema extends z.ZodTypeAny>(
      path: string,
      body: unknown,
      schema: TSchema,
    ): Promise<z.infer<TSchema>> {
      return request('PATCH', path, { body, schema });
    },

    async delete(path: string): Promise<void> {
      await request('DELETE', path);
    },
  };
}

const defaultEnv = parseWebEnv(import.meta.env);
export const apiClient = createApiClient(defaultEnv.VITE_API_BASE_URL);
export const configuredApiBaseUrl = defaultEnv.VITE_API_BASE_URL;
