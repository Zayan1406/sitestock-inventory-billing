import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  createPurchaseOrderSchema,
  listPurchaseOrdersQuerySchema,
  paginatedPurchaseOrdersResponseSchema,
  purchaseOrderDetailSchema,
  purchaseOrderSchema,
  updatePurchaseOrderSchema,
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
import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  getPurchaseOrderDetail,
  listPurchaseOrders,
  markPurchaseOrderOrdered,
  updatePurchaseOrder,
  type PurchaseOrderReceiptGuard,
} from './purchase-orders.service.js';

export interface PurchaseOrderRoutesOptions {
  store: DataStore;
  env: ApiEnv;
  receiptGuards?: readonly PurchaseOrderReceiptGuard[];
}

export async function registerPurchaseOrderRoutes(
  app: FastifyInstance,
  options: PurchaseOrderRoutesOptions,
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [PERMISSIONS.PO_READ]);
  const canCreate = createRequirePermissions(options.store, options.env, [PERMISSIONS.PO_CREATE]);
  const canApprove = createRequirePermissions(options.store, options.env, [PERMISSIONS.PO_APPROVE]);

  typedApp.post(
    '/api/v1/purchase-orders',
    {
      onRequest: canCreate,
      schema: {
        tags: ['Purchase Orders'],
        summary: 'Create a DRAFT purchase order (does not affect stock)',
        body: createPurchaseOrderSchema,
        response: {
          201: purchaseOrderSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      assertSiteLocationAccess(request, request.body.destinationLocationType === 'SITE');
      const created = createPurchaseOrder(options.store, request.body);
      return reply.status(201).send(created);
    },
  );

  typedApp.get(
    '/api/v1/purchase-orders',
    {
      onRequest: canRead,
      schema: {
        tags: ['Purchase Orders'],
        summary: 'List purchase orders with filters, search, sorting, and pagination',
        querystring: listPurchaseOrdersQuerySchema,
        response: {
          200: paginatedPurchaseOrdersResponseSchema,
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
      return listPurchaseOrders(options.store, request.query, {
        warehouseOnly: scope.warehouseOnly,
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/purchase-orders/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Purchase Orders'],
        summary: 'Get purchase order details, receiving progress, and receipt history',
        params: uuidParamSchema,
        response: {
          200: purchaseOrderDetailSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      const detail = getPurchaseOrderDetail(options.store, request.params.id);
      if (scope.warehouseOnly) {
        assertSiteLocationAccess(request, detail.destinationLocationType === 'SITE');
      } else if (scope.allowedSiteIds) {
        if (detail.destinationLocationType !== 'SITE') {
          assertSiteLocationAccess(request, true);
        }
        assertSiteIdAccess(request, detail.destinationLocationId);
      }
      return detail;
    },
  );

  typedApp.patch(
    '/api/v1/purchase-orders/:id',
    {
      onRequest: canCreate,
      schema: {
        tags: ['Purchase Orders'],
        summary: 'Update a DRAFT purchase order',
        params: uuidParamSchema,
        body: updatePurchaseOrderSchema,
        response: {
          200: purchaseOrderSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) => updatePurchaseOrder(options.store, request.params.id, request.body),
  );

  typedApp.post(
    '/api/v1/purchase-orders/:id/order',
    {
      onRequest: canApprove,
      schema: {
        tags: ['Purchase Orders'],
        summary: 'Transition a DRAFT purchase order to ORDERED',
        params: uuidParamSchema,
        response: {
          200: purchaseOrderSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) => markPurchaseOrderOrdered(options.store, request.params.id),
  );

  typedApp.post(
    '/api/v1/purchase-orders/:id/cancel',
    {
      onRequest: canApprove,
      schema: {
        tags: ['Purchase Orders'],
        summary: 'Cancel a DRAFT or unreceived ORDERED purchase order',
        params: uuidParamSchema,
        response: {
          200: purchaseOrderSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) => cancelPurchaseOrder(options.store, request.params.id, options.receiptGuards),
  );
}
