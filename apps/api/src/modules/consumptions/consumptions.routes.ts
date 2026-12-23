import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  createMaterialConsumptionSchema,
  listMaterialConsumptionsQuerySchema,
  materialConsumptionDetailSchema,
  materialConsumptionTransactionResponseSchema,
  paginatedMaterialConsumptionsResponseSchema,
  uuidParamSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import {
  assertSiteIdAccess,
  createRequirePermissions,
  resolveSiteScope,
} from '../auth/auth.middleware.js';
import { resolveIdempotencyKey } from '../inventory/inventory.routes.js';
import {
  getMaterialConsumptionDetail,
  listMaterialConsumptions,
  postMaterialConsumption,
} from './consumptions.service.js';

export async function registerConsumptionRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [PERMISSIONS.STOCK_READ]);
  const canWrite = createRequirePermissions(options.store, options.env, [PERMISSIONS.STOCK_ISSUE]);

  typedApp.post(
    '/api/v1/inventory/consumptions',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Material Consumptions'],
        summary: 'Record atomic material consumption at an ACTIVE construction site',
        body: createMaterialConsumptionSchema,
        response: {
          200: materialConsumptionTransactionResponseSchema,
          201: materialConsumptionTransactionResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      assertSiteIdAccess(request, request.body.siteId);
      const idempotencyKey = resolveIdempotencyKey(request, request.body.idempotencyKey);
      const result = await postMaterialConsumption(options.store, request.body, idempotencyKey);
      return reply.status(result.idempotentReplay ? 200 : 201).send(result);
    },
  );

  typedApp.get(
    '/api/v1/inventory/consumptions',
    {
      onRequest: canRead,
      schema: {
        tags: ['Material Consumptions'],
        summary: 'List material consumption records with filters, search, sorting, and pagination',
        querystring: listMaterialConsumptionsQuerySchema,
        response: {
          200: paginatedMaterialConsumptionsResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveSiteScope(request);
      if (request.query.siteId) {
        assertSiteIdAccess(request, request.query.siteId);
      }
      return listMaterialConsumptions(options.store, request.query, {
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/inventory/consumptions/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Material Consumptions'],
        summary: 'Get material consumption details with snapshots and linked stock movements',
        params: uuidParamSchema,
        response: {
          200: materialConsumptionDetailSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveSiteScope(request);
      const detail = getMaterialConsumptionDetail(options.store, request.params.id);
      if (!scope.hasAllSitesScope) {
        assertSiteIdAccess(request, detail.siteId);
      }
      return detail;
    },
  );
}
