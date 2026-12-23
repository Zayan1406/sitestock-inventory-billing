import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  materialConsumptionExportQuerySchema,
  materialConsumptionReportQuerySchema,
  materialConsumptionReportResponseSchema,
  purchaseGoodsReceiptExportQuerySchema,
  purchaseGoodsReceiptReportQuerySchema,
  purchaseGoodsReceiptReportResponseSchema,
  returnsWastageExportQuerySchema,
  returnsWastageReportQuerySchema,
  returnsWastageReportResponseSchema,
  siteStockExportQuerySchema,
  siteStockReportQuerySchema,
  siteStockReportResponseSchema,
  stockMovementExportQuerySchema,
  stockMovementReportQuerySchema,
  stockMovementReportResponseSchema,
  stockSummaryExportQuerySchema,
  stockSummaryReportQuerySchema,
  stockSummaryReportResponseSchema,
  warehouseStockExportQuerySchema,
  warehouseStockReportQuerySchema,
  warehouseStockReportResponseSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import {
  assertLocationFilterScope,
  assertSiteIdAccess,
  assertSiteLocationAccess,
  createRequirePermissions,
  resolveLocationReadScope,
  resolveSiteScope,
} from '../auth/auth.middleware.js';
import {
  exportMaterialConsumptionReport,
  exportPurchasesGrnReport,
  exportReturnsWastageReport,
  exportSiteStockReport,
  exportStockMovementsReport,
  exportStockSummaryReport,
  exportWarehouseStockReport,
  type ExportResult,
} from './reports-export.service.js';
import {
  getMaterialConsumptionReport,
  getPurchaseGoodsReceiptReport,
  getReturnsWastageReport,
  getSiteStockReport,
  getStockMovementReport,
  getStockSummaryReport,
  getWarehouseStockReport,
} from './reports.service.js';

function sendExport(reply: FastifyReply, result: ExportResult) {
  return reply
    .header('Content-Type', result.contentType)
    .header('Content-Disposition', `attachment; filename="${result.filename}"`)
    .header('X-Content-Type-Options', 'nosniff')
    .header('Cache-Control', 'no-store')
    .send(result.buffer);
}

export async function registerReportRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [PERMISSIONS.REPORTS_READ]);
  const canReadWarehouseOnly = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.REPORTS_READ,
    PERMISSIONS.WAREHOUSES_READ,
  ]);
  const canReadSites = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.REPORTS_READ,
    PERMISSIONS.SCOPE_ALL_SITES,
  ]);
  const canExport = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.REPORTS_EXPORT,
    PERMISSIONS.WAREHOUSES_READ,
  ]);
  const canExportSites = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.REPORTS_EXPORT,
    PERMISSIONS.SCOPE_ALL_SITES,
  ]);

  typedApp.get(
    '/api/v1/reports/stock-summary',
    {
      onRequest: canReadSites,
      schema: {
        tags: ['Reports'],
        summary: 'Stock summary report grouped by material and unit with exact valuation',
        querystring: stockSummaryReportQuerySchema,
        response: {
          200: stockSummaryReportResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => getStockSummaryReport(options.store, request.query),
  );

  typedApp.get(
    '/api/v1/reports/warehouse-stock',
    {
      onRequest: canReadWarehouseOnly,
      schema: {
        tags: ['Reports'],
        summary: 'Warehouse stock report grouped by warehouse and material',
        querystring: warehouseStockReportQuerySchema,
        response: {
          200: warehouseStockReportResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => getWarehouseStockReport(options.store, request.query),
  );

  typedApp.get(
    '/api/v1/reports/site-stock',
    {
      onRequest: canRead,
      schema: {
        tags: ['Reports'],
        summary: 'Construction site stock report grouped by site and material',
        querystring: siteStockReportQuerySchema,
        response: {
          200: siteStockReportResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveSiteScope(request);
      if (request.query.siteId) {
        assertSiteIdAccess(request, request.query.siteId);
      }
      return getSiteStockReport(options.store, request.query, {
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/reports/material-consumption',
    {
      onRequest: canRead,
      schema: {
        tags: ['Reports'],
        summary: 'Material consumption report grouped by site and material with date filtering',
        querystring: materialConsumptionReportQuerySchema,
        response: {
          200: materialConsumptionReportResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveSiteScope(request);
      if (request.query.siteId) {
        assertSiteIdAccess(request, request.query.siteId);
      }
      return getMaterialConsumptionReport(options.store, request.query, {
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/reports/returns-wastage',
    {
      onRequest: canRead,
      schema: {
        tags: ['Reports'],
        summary: 'Returns and wastage report broken down by material and site',
        querystring: returnsWastageReportQuerySchema,
        response: {
          200: returnsWastageReportResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveSiteScope(request);
      if (request.query.siteId) {
        assertSiteIdAccess(request, request.query.siteId);
      }
      if (!scope.hasAllSitesScope && request.query.warehouseId) {
        assertSiteLocationAccess(request, true);
      }
      return getReturnsWastageReport(options.store, request.query, {
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/reports/purchases-goods-receipts',
    {
      onRequest: canRead,
      schema: {
        tags: ['Reports'],
        summary:
          'Purchase orders and goods receipts report with ordered, received, remaining, and supplier summary',
        querystring: purchaseGoodsReceiptReportQuerySchema,
        response: {
          200: purchaseGoodsReceiptReportResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveLocationReadScope(request);
      return getPurchaseGoodsReceiptReport(options.store, request.query, {
        warehouseOnly: scope.warehouseOnly,
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/reports/stock-movements',
    {
      onRequest: canRead,
      schema: {
        tags: ['Reports'],
        summary:
          'Deduplicated stock movement report (paired transfers and returns counted once each)',
        querystring: stockMovementReportQuerySchema,
        response: {
          200: stockMovementReportResponseSchema,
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
      if (
        scope.warehouseOnly &&
        (request.query.activityType === 'RETURN' || request.query.activityType === 'WASTAGE')
      ) {
        assertSiteLocationAccess(request, true);
      }
      return getStockMovementReport(options.store, request.query, {
        warehouseOnly: scope.warehouseOnly,
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  // ---------------------------------------------------------------------------
  // CSV & Excel (.xlsx) Export Endpoints (export all matching filtered records)
  // ---------------------------------------------------------------------------

  typedApp.get(
    '/api/v1/reports/stock-summary/export',
    {
      onRequest: canExportSites,
      schema: {
        tags: ['Reports'],
        summary: 'Export full filtered stock summary report as CSV or Excel (.xlsx)',
        querystring: stockSummaryExportQuerySchema,
        response: {
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const { format, ...filters } = request.query;
      return sendExport(reply, await exportStockSummaryReport(options.store, filters, format));
    },
  );

  typedApp.get(
    '/api/v1/reports/warehouse-stock/export',
    {
      onRequest: canExport,
      schema: {
        tags: ['Reports'],
        summary: 'Export full filtered warehouse stock report as CSV or Excel (.xlsx)',
        querystring: warehouseStockExportQuerySchema,
        response: {
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const { format, ...filters } = request.query;
      return sendExport(reply, await exportWarehouseStockReport(options.store, filters, format));
    },
  );

  typedApp.get(
    '/api/v1/reports/site-stock/export',
    {
      onRequest: canExportSites,
      schema: {
        tags: ['Reports'],
        summary: 'Export full filtered site stock report as CSV or Excel (.xlsx)',
        querystring: siteStockExportQuerySchema,
        response: {
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const { format, ...filters } = request.query;
      return sendExport(reply, await exportSiteStockReport(options.store, filters, format));
    },
  );

  typedApp.get(
    '/api/v1/reports/material-consumption/export',
    {
      onRequest: canExportSites,
      schema: {
        tags: ['Reports'],
        summary: 'Export full filtered material consumption report as CSV or Excel (.xlsx)',
        querystring: materialConsumptionExportQuerySchema,
        response: {
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const { format, ...filters } = request.query;
      return sendExport(
        reply,
        await exportMaterialConsumptionReport(options.store, filters, format),
      );
    },
  );

  typedApp.get(
    '/api/v1/reports/returns-wastage/export',
    {
      onRequest: canExportSites,
      schema: {
        tags: ['Reports'],
        summary: 'Export full filtered returns and wastage report as CSV or Excel (.xlsx)',
        querystring: returnsWastageExportQuerySchema,
        response: {
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const { format, ...filters } = request.query;
      return sendExport(reply, await exportReturnsWastageReport(options.store, filters, format));
    },
  );

  typedApp.get(
    '/api/v1/reports/purchases-goods-receipts/export',
    {
      onRequest: canExport,
      schema: {
        tags: ['Reports'],
        summary: 'Export full filtered purchase and GRN report as CSV or Excel (.xlsx)',
        querystring: purchaseGoodsReceiptExportQuerySchema,
        response: {
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const scope = resolveLocationReadScope(request);
      const { format, ...filters } = request.query;
      return sendExport(
        reply,
        await exportPurchasesGrnReport(options.store, filters, format, {
          warehouseOnly: scope.warehouseOnly,
        }),
      );
    },
  );

  typedApp.get(
    '/api/v1/reports/stock-movements/export',
    {
      onRequest: canExport,
      schema: {
        tags: ['Reports'],
        summary: 'Export full filtered deduplicated stock movements report as CSV or Excel (.xlsx)',
        querystring: stockMovementExportQuerySchema,
        response: {
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const scope = resolveLocationReadScope(request);
      if (scope.warehouseOnly) {
        assertSiteLocationAccess(
          request,
          request.query.locationType === 'SITE' ||
            Boolean(request.query.siteId) ||
            request.query.activityType === 'RETURN' ||
            request.query.activityType === 'WASTAGE',
        );
      }
      const { format, ...filters } = request.query;
      return sendExport(
        reply,
        await exportStockMovementsReport(options.store, filters, format, {
          warehouseOnly: scope.warehouseOnly,
        }),
      );
    },
  );
}
