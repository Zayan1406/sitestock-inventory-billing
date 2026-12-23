import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { healthResponseSchema, storeStatusResponseSchema } from '@inventory/shared';
import type { DataStore } from '../../store/index.js';
import { getStoreStatus } from './system.service.js';

export async function registerSystemRoutes(
  app: FastifyInstance,
  options: { store: DataStore },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/health/live',
    {
      schema: {
        tags: ['System'],
        summary: 'Liveness check',
        response: {
          200: healthResponseSchema,
        },
      },
    },
    async () => ({
      status: 'ok' as const,
      service: '@inventory/api',
      timestamp: new Date().toISOString(),
    }),
  );

  typedApp.get(
    '/api/v1/system/store-status',
    {
      schema: {
        tags: ['System'],
        summary: 'In-memory demo data store status',
        description:
          'Returns summary metadata and collection counts only. Never exposes raw internal store structures.',
        response: {
          200: storeStatusResponseSchema,
        },
      },
    },
    async () => getStoreStatus(options.store),
  );
}
