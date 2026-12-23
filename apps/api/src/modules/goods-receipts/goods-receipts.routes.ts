import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  createGoodsReceiptSchema,
  goodsReceiptSchema,
  goodsReceiptTransactionResponseSchema,
  listGoodsReceiptsQuerySchema,
  paginatedGoodsReceiptsResponseSchema,
  uuidParamSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import {
  assertLocationFilterScope,
  assertSiteIdAccess,
  assertSiteLocationAccess,
  createRequirePermissions,
  resolveLocationReadScope,
} from '../auth/auth.middleware.js';
import { resolveIdempotencyKey } from '../inventory/inventory.routes.js';
import {
  getGoodsReceiptById,
  listGoodsReceipts,
  postGoodsReceipt,
} from './goods-receipts.service.js';

export async function registerGoodsReceiptRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [PERMISSIONS.GRN_READ]);
  const canPost = createRequirePermissions(options.store, options.env, [PERMISSIONS.GRN_POST]);

  typedApp.post(
    '/api/v1/goods-receipts',
    {
      onRequest: canPost,
      schema: {
        tags: ['Goods Receipts'],
        summary: 'Post an atomic goods receipt (GRN) against an ORDERED or PARTIALLY_RECEIVED PO',
        body: createGoodsReceiptSchema,
        response: {
          200: goodsReceiptTransactionResponseSchema,
          201: goodsReceiptTransactionResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const idempotencyKey = resolveIdempotencyKey(request, request.body.idempotencyKey);
      const result = await postGoodsReceipt(options.store, request.body, idempotencyKey, (po) => {
        assertSiteLocationAccess(request, po.destinationLocationType === 'SITE');
      });
      return reply.status(result.idempotentReplay ? 200 : 201).send(result);
    },
  );

  typedApp.get(
    '/api/v1/goods-receipts',
    {
      onRequest: canRead,
      schema: {
        tags: ['Goods Receipts'],
        summary: 'List goods receipts with filters, search, sorting, and pagination',
        querystring: listGoodsReceiptsQuerySchema,
        response: {
          200: paginatedGoodsReceiptsResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      assertLocationFilterScope(request, scope, {
        locationType: request.query.destinationLocationType,
        warehouseId: request.query.destinationWarehouseId,
        siteId: request.query.destinationSiteId,
      });
      return listGoodsReceipts(options.store, request.query, {
        warehouseOnly: scope.warehouseOnly,
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/goods-receipts/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Goods Receipts'],
        summary: 'Get goods receipt details by ID',
        params: uuidParamSchema,
        response: {
          200: goodsReceiptSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      const grn = getGoodsReceiptById(options.store, request.params.id);
      if (scope.warehouseOnly) {
        assertSiteLocationAccess(request, grn.destinationLocationType === 'SITE');
      } else if (scope.allowedSiteIds) {
        if (grn.destinationLocationType !== 'SITE') {
          assertSiteLocationAccess(request, true);
        }
        assertSiteIdAccess(request, grn.destinationLocationId);
      }
      return grn;
    },
  );
}
