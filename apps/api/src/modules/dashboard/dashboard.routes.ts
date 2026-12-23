import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  dashboardSummaryResponseSchema,
  paginatedRecentActivityResponseSchema,
  purchaseSummaryResponseSchema,
  recentActivityQuerySchema,
  recentLimitQuerySchema,
  siteStockQuerySchema,
  siteStockResponseSchema,
  usageSummaryQuerySchema,
  usageSummaryResponseSchema,
  warehouseStockQuerySchema,
  warehouseStockResponseSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import { createRequirePermissions, resolveLocationReadScope } from '../auth/auth.middleware.js';
import {
  getDashboardPurchaseSummary,
  getDashboardRecentActivity,
  getDashboardSiteStock,
  getDashboardSummary,
  getDashboardUsageSummary,
  getDashboardWarehouseStock,
} from './dashboard.service.js';

export async function registerDashboardRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.WAREHOUSES_READ,
  ]);
  const canReadSites = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.SCOPE_ALL_SITES,
  ]);

  typedApp.get(
    '/api/v1/dashboard/summary',
    {
      onRequest: canReadSites,
      schema: {
        tags: ['Dashboard'],
        summary: 'Inventory overview and low-stock summary',
        response: {
          200: dashboardSummaryResponseSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async () => getDashboardSummary(options.store),
  );

  typedApp.get(
    '/api/v1/dashboard/warehouse-stock',
    {
      onRequest: canRead,
      schema: {
        tags: ['Dashboard'],
        summary: 'Warehouse-wise stock balances, unit totals, and valuation',
        querystring: warehouseStockQuerySchema,
        response: {
          200: warehouseStockResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => getDashboardWarehouseStock(options.store, request.query.warehouseId),
  );

  typedApp.get(
    '/api/v1/dashboard/site-stock',
    {
      onRequest: canReadSites,
      schema: {
        tags: ['Dashboard'],
        summary: 'Construction site-wise stock balances, unit totals, and valuation',
        querystring: siteStockQuerySchema,
        response: {
          200: siteStockResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => getDashboardSiteStock(options.store, request.query.siteId),
  );

  typedApp.get(
    '/api/v1/dashboard/purchase-summary',
    {
      onRequest: canRead,
      schema: {
        tags: ['Dashboard'],
        summary: 'Purchase order status counts, GRN count, and recent procurement documents',
        querystring: recentLimitQuerySchema,
        response: {
          200: purchaseSummaryResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      return getDashboardPurchaseSummary(options.store, request.query.limit, {
        warehouseOnly: scope.warehouseOnly,
      });
    },
  );

  typedApp.get(
    '/api/v1/dashboard/usage-summary',
    {
      onRequest: canReadSites,
      schema: {
        tags: ['Dashboard'],
        summary: 'Consumption, return, and wastage totals grouped by material, unit, and site',
        querystring: usageSummaryQuerySchema,
        response: {
          200: usageSummaryResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) =>
      getDashboardUsageSummary(options.store, {
        siteId: request.query.siteId,
        limit: request.query.limit,
      }),
  );

  typedApp.get(
    '/api/v1/dashboard/recent-activity',
    {
      onRequest: canRead,
      schema: {
        tags: ['Dashboard'],
        summary: 'Paginated chronological inventory activity (paired transfers/returns combined)',
        querystring: recentActivityQuerySchema,
        response: {
          200: paginatedRecentActivityResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      return getDashboardRecentActivity(options.store, request.query.page, request.query.limit, {
        warehouseOnly: scope.warehouseOnly,
      });
    },
  );
}
