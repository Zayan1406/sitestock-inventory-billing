import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  createMaterialWastageSchema,
  listMaterialWastagesQuerySchema,
  materialWastageDetailSchema,
  materialWastageTransactionResponseSchema,
  paginatedMaterialWastagesResponseSchema,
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
  getMaterialWastageDetail,
  listMaterialWastages,
  postMaterialWastage,
} from './wastages.service.js';

export async function registerWastageRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [PERMISSIONS.STOCK_READ]);
  const canWrite = createRequirePermissions(options.store, options.env, [PERMISSIONS.STOCK_ISSUE]);

  typedApp.post(
    '/api/v1/inventory/wastages',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Material Wastage'],
        summary: 'Record atomic material wastage at an ACTIVE construction site',
        body: createMaterialWastageSchema,
        response: {
          200: materialWastageTransactionResponseSchema,
          201: materialWastageTransactionResponseSchema,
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
      const result = await postMaterialWastage(options.store, request.body, idempotencyKey);
      return reply.status(result.idempotentReplay ? 200 : 201).send(result);
    },
  );

  typedApp.get(
    '/api/v1/inventory/wastages',
    {
      onRequest: canRead,
      schema: {
        tags: ['Material Wastage'],
        summary: 'List material wastage records with filters, search, sorting, and pagination',
        querystring: listMaterialWastagesQuerySchema,
        response: {
          200: paginatedMaterialWastagesResponseSchema,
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
      return listMaterialWastages(options.store, request.query, {
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/inventory/wastages/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Material Wastage'],
        summary: 'Get material wastage details with item snapshots and linked stock movements',
        params: uuidParamSchema,
        response: {
          200: materialWastageDetailSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveSiteScope(request);
      const detail = getMaterialWastageDetail(options.store, request.params.id);
      if (!scope.hasAllSitesScope) {
        assertSiteIdAccess(request, detail.siteId);
      }
      return detail;
    },
  );
}
