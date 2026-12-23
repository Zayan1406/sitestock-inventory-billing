import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  createMaterialReturnSchema,
  listMaterialReturnsQuerySchema,
  materialReturnDetailSchema,
  materialReturnTransactionResponseSchema,
  paginatedMaterialReturnsResponseSchema,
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
  getMaterialReturnDetail,
  listMaterialReturns,
  postMaterialReturn,
} from './returns.service.js';

export async function registerReturnRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [PERMISSIONS.STOCK_READ]);
  const canWrite = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.STOCK_TRANSFER,
  ]);

  typedApp.post(
    '/api/v1/inventory/returns',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Material Returns'],
        summary: 'Record atomic return of unused materials from an ACTIVE site to a warehouse',
        body: createMaterialReturnSchema,
        response: {
          200: materialReturnTransactionResponseSchema,
          201: materialReturnTransactionResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      assertSiteIdAccess(request, request.body.sourceSiteId);
      const idempotencyKey = resolveIdempotencyKey(request, request.body.idempotencyKey);
      const result = await postMaterialReturn(options.store, request.body, idempotencyKey);
      return reply.status(result.idempotentReplay ? 200 : 201).send(result);
    },
  );

  typedApp.get(
    '/api/v1/inventory/returns',
    {
      onRequest: canRead,
      schema: {
        tags: ['Material Returns'],
        summary: 'List material return records with filters, search, sorting, and pagination',
        querystring: listMaterialReturnsQuerySchema,
        response: {
          200: paginatedMaterialReturnsResponseSchema,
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
      return listMaterialReturns(options.store, request.query, {
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/inventory/returns/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Material Returns'],
        summary: 'Get material return details with item snapshots and paired stock movements',
        params: uuidParamSchema,
        response: {
          200: materialReturnDetailSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveSiteScope(request);
      const detail = getMaterialReturnDetail(options.store, request.params.id);
      if (!scope.hasAllSitesScope) {
        assertSiteIdAccess(request, detail.sourceSiteId);
      }
      return detail;
    },
  );
}
