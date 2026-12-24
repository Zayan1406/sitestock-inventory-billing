import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  createStockTransferSchema,
  idempotencyKeySchema,
  listStockBalancesQuerySchema,
  listStockMovementsQuerySchema,
  listStockTransfersQuerySchema,
  paginatedStockBalancesResponseSchema,
  paginatedStockMovementsResponseSchema,
  paginatedStockTransfersResponseSchema,
  stockAdjustmentRequestSchema,
  stockBalanceSchema,
  stockInRequestSchema,
  stockMovementSchema,
  stockOutRequestSchema,
  stockAlertsResponseSchema,
  stockTransactionResponseSchema,
  stockTransferSchema,
  stockTransferTransactionResponseSchema,
  uuidParamSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import type { DataStore } from '../../store/index.js';
import {
  assertLocationFilterScope,
  assertSiteIdAccess,
  assertSiteLocationAccess,
  createRequirePermissions,
  resolveLocationReadScope,
} from '../auth/auth.middleware.js';
import {
  getStockBalanceById,
  getStockMovementById,
  listStockBalances,
  listStockMovements,
  postStockAdjustment,
  postStockIn,
  postStockOut,
} from './inventory.service.js';
import { computeStockAlerts } from './stock-alerts.service.js';
import {
  getStockTransferById,
  listStockTransfers,
  postStockTransfer,
} from './transfers.service.js';

export function resolveIdempotencyKey(request: FastifyRequest, bodyKey?: string): string {
  const rawHeader = request.headers['idempotency-key'];
  const headerValue = typeof rawHeader === 'string' ? rawHeader.trim() : undefined;
  const trimmedBodyKey = bodyKey?.trim();

  if (headerValue && trimmedBodyKey && headerValue !== trimmedBodyKey) {
    throw new AppError(
      400,
      'IDEMPOTENCY_KEY_MISMATCH',
      'Idempotency-Key header and body idempotencyKey must match when both are provided',
    );
  }

  const candidate = headerValue || trimmedBodyKey;
  if (!candidate) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'An idempotency key is required via Idempotency-Key header or request body',
    );
  }

  const parsed = idempotencyKeySchema.safeParse(candidate);
  if (!parsed.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid idempotency key format');
  }

  return parsed.data;
}

export async function registerInventoryRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [PERMISSIONS.STOCK_READ]);
  const canStockIn = createRequirePermissions(options.store, options.env, [PERMISSIONS.STOCK_IN]);
  const canIssue = createRequirePermissions(options.store, options.env, [PERMISSIONS.STOCK_ISSUE]);
  const canAdjust = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.STOCK_ADJUST,
  ]);
  const canTransfer = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.STOCK_TRANSFER,
  ]);

  typedApp.post(
    '/api/v1/inventory/stock-in',
    {
      onRequest: canStockIn,
      schema: {
        tags: ['Inventory'],
        summary: 'Post a stock-in transaction',
        body: stockInRequestSchema,
        response: {
          200: stockTransactionResponseSchema,
          201: stockTransactionResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      assertSiteLocationAccess(request, request.body.locationType === 'SITE');
      const idempotencyKey = resolveIdempotencyKey(request, request.body.idempotencyKey);
      const result = await postStockIn(options.store, request.body, idempotencyKey);
      return reply.status(result.idempotentReplay ? 200 : 201).send(result);
    },
  );

  typedApp.post(
    '/api/v1/inventory/stock-out',
    {
      onRequest: canIssue,
      schema: {
        tags: ['Inventory'],
        summary: 'Post a stock-out transaction',
        body: stockOutRequestSchema,
        response: {
          200: stockTransactionResponseSchema,
          201: stockTransactionResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      assertSiteLocationAccess(
        request,
        request.body.locationType === 'SITE',
        request.body.locationType === 'SITE' ? [request.body.locationId] : undefined,
      );
      if (request.body.locationType === 'WAREHOUSE') {
        assertSiteLocationAccess(request, true);
      }
      const idempotencyKey = resolveIdempotencyKey(request, request.body.idempotencyKey);
      const result = await postStockOut(options.store, request.body, idempotencyKey);
      return reply.status(result.idempotentReplay ? 200 : 201).send(result);
    },
  );

  typedApp.post(
    '/api/v1/inventory/adjustments',
    {
      onRequest: canAdjust,
      schema: {
        tags: ['Inventory'],
        summary: 'Post a stock adjustment transaction (increase or decrease)',
        body: stockAdjustmentRequestSchema,
        response: {
          200: stockTransactionResponseSchema,
          201: stockTransactionResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      assertSiteLocationAccess(request, request.body.locationType === 'SITE');
      const idempotencyKey = resolveIdempotencyKey(request, request.body.idempotencyKey);
      const result = await postStockAdjustment(options.store, request.body, idempotencyKey);
      return reply.status(result.idempotentReplay ? 200 : 201).send(result);
    },
  );

  typedApp.get(
    '/api/v1/inventory/balances',
    {
      onRequest: canRead,
      schema: {
        tags: ['Inventory'],
        summary: 'List stock balances with filters and pagination',
        querystring: listStockBalancesQuerySchema,
        response: {
          200: paginatedStockBalancesResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      assertLocationFilterScope(request, scope, {
        locationType: request.query.locationType,
        warehouseId: request.query.warehouseId,
        siteId: request.query.siteId,
      });
      return listStockBalances(options.store, request.query, {
        warehouseOnly: scope.warehouseOnly,
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/inventory/balances/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Inventory'],
        summary: 'Get stock balance by ID',
        params: uuidParamSchema,
        response: {
          200: stockBalanceSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      const balance = getStockBalanceById(options.store, request.params.id);
      if (scope.warehouseOnly) {
        assertSiteLocationAccess(request, balance.locationType === 'SITE');
      } else if (scope.allowedSiteIds) {
        if (balance.locationType !== 'SITE') {
          assertSiteLocationAccess(request, true);
        }
        assertSiteIdAccess(request, balance.locationId);
      }
      return balance;
    },
  );

  typedApp.get(
    '/api/v1/inventory/movements',
    {
      onRequest: canRead,
      schema: {
        tags: ['Inventory'],
        summary: 'List immutable stock movement history with filters and pagination',
        querystring: listStockMovementsQuerySchema,
        response: {
          200: paginatedStockMovementsResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      assertLocationFilterScope(request, scope, {
        locationType: request.query.locationType,
        warehouseId: request.query.warehouseId,
        siteId: request.query.siteId,
      });
      return listStockMovements(options.store, request.query, {
        warehouseOnly: scope.warehouseOnly,
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/inventory/movements/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Inventory'],
        summary: 'Get stock movement by ID',
        params: uuidParamSchema,
        response: {
          200: stockMovementSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      const movement = getStockMovementById(options.store, request.params.id);
      if (scope.warehouseOnly) {
        assertSiteLocationAccess(request, movement.locationType === 'SITE');
      } else if (scope.allowedSiteIds) {
        if (movement.locationType !== 'SITE') {
          assertSiteLocationAccess(request, true);
        }
        assertSiteIdAccess(request, movement.locationId);
      }
      return movement;
    },
  );

  typedApp.post(
    '/api/v1/inventory/transfers',
    {
      onRequest: canTransfer,
      schema: {
        tags: ['Inventory Transfers'],
        summary: 'Post an atomic stock transfer between warehouses and/or construction sites',
        body: createStockTransferSchema,
        response: {
          200: stockTransferTransactionResponseSchema,
          201: stockTransferTransactionResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const sourceIsSite = request.body.sourceLocationType === 'SITE';
      const destIsSite = request.body.destinationLocationType === 'SITE';
      if (request.authUser?.role === 'SITE_SUPERVISOR') {
        if (!sourceIsSite || !destIsSite) {
          assertSiteLocationAccess(request, true);
        }
        assertSiteLocationAccess(request, true, [
          request.body.sourceLocationId,
          request.body.destinationLocationId,
        ]);
      } else {
        assertSiteLocationAccess(request, sourceIsSite || destIsSite);
      }
      const idempotencyKey = resolveIdempotencyKey(request, request.body.idempotencyKey);
      const result = await postStockTransfer(options.store, request.body, idempotencyKey);
      return reply.status(result.idempotentReplay ? 200 : 201).send(result);
    },
  );

  typedApp.get(
    '/api/v1/inventory/transfers',
    {
      onRequest: canRead,
      schema: {
        tags: ['Inventory Transfers'],
        summary: 'List completed stock transfers with filters and pagination',
        querystring: listStockTransfersQuerySchema,
        response: {
          200: paginatedStockTransfersResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      assertLocationFilterScope(request, scope, {
        locationType: request.query.sourceLocationType,
        warehouseId: request.query.sourceWarehouseId,
        siteId: request.query.sourceSiteId,
      });
      assertLocationFilterScope(request, scope, {
        locationType: request.query.destinationLocationType,
        warehouseId: request.query.destinationWarehouseId,
        siteId: request.query.destinationSiteId,
      });
      return listStockTransfers(options.store, request.query, {
        warehouseOnly: scope.warehouseOnly,
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/inventory/transfers/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Inventory Transfers'],
        summary: 'Get completed stock transfer by ID',
        params: uuidParamSchema,
        response: {
          200: stockTransferSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      const transfer = getStockTransferById(options.store, request.params.id);
      if (scope.warehouseOnly) {
        assertSiteLocationAccess(
          request,
          transfer.sourceLocationType === 'SITE' || transfer.destinationLocationType === 'SITE',
        );
      } else if (scope.allowedSiteIds) {
        if (transfer.sourceLocationType !== 'SITE' || transfer.destinationLocationType !== 'SITE') {
          assertSiteLocationAccess(request, true);
        }
        assertSiteLocationAccess(request, true, [
          transfer.sourceLocationId,
          transfer.destinationLocationId,
        ]);
      }
      return transfer;
    },
  );

  typedApp.get(
    '/api/v1/inventory/alerts',
    {
      onRequest: canRead,
      schema: {
        tags: ['Inventory'],
        summary:
          'List critical low-stock alerts (<=10% remaining, out of stock, or below reorder level)',
        response: {
          200: stockAlertsResponseSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async () => computeStockAlerts(options.store),
  );
}
