import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { parseAllowedOrigins, type ApiEnv } from './config/env.js';
import { AppError } from './lib/errors.js';
import { buildLoggerOptions } from './lib/logger.js';
import { registerErrorHandler } from './plugins/error-handler.js';
import { registerSystemRoutes } from './modules/system/system.routes.js';
import { registerCategoryRoutes } from './modules/categories/categories.routes.js';
import { registerMaterialRoutes } from './modules/materials/materials.routes.js';
import { registerSupplierRoutes } from './modules/suppliers/suppliers.routes.js';
import { registerWarehouseRoutes } from './modules/warehouses/warehouses.routes.js';
import { registerSiteRoutes } from './modules/sites/sites.routes.js';
import { registerInventoryRoutes } from './modules/inventory/inventory.routes.js';
import { registerPurchaseOrderRoutes } from './modules/purchase-orders/purchase-orders.routes.js';
import { registerGoodsReceiptRoutes } from './modules/goods-receipts/goods-receipts.routes.js';
import { registerConsumptionRoutes } from './modules/consumptions/consumptions.routes.js';
import { registerReturnRoutes } from './modules/returns/returns.routes.js';
import { registerWastageRoutes } from './modules/wastages/wastages.routes.js';
import { registerBillingRoutes } from './modules/billing/billing.routes.js';
import { registerDashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { registerReportRoutes } from './modules/reports/reports.routes.js';
import { registerAuthRoutes } from './modules/auth/auth.routes.js';
import { ensureDemoAdminUser, ensureDemoRoleUsers } from './modules/auth/auth.service.js';
import { registerUserRoutes } from './modules/users/users.routes.js';
import { getDataStore, type DataStore } from './store/index.js';

export interface BuildAppOptions {
  store?: DataStore;
}

export async function buildApp(env: ApiEnv, options: BuildAppOptions = {}) {
  const store = options.store ?? getDataStore();
  if (env.LOAD_DEMO_DATA) {
    store.loadDemoDataOnce();
    await ensureDemoAdminUser(store, env);
    await ensureDemoRoleUsers(store, env);
  }

  const app = Fastify({
    logger: buildLoggerOptions(env),
  }).withTypeProvider<ZodTypeProvider>();

  app.decorateRequest('authUser', null);
  app.decorateRequest('authSession', null);

  const allowedOrigins = new Set(parseAllowedOrigins(env.CORS_ORIGIN));
  await app.register(cors, {
    delegator: (req, callback) => {
      const origin = req.headers.origin;
      const forwardedHost = Array.isArray(req.headers['x-forwarded-host'])
        ? req.headers['x-forwarded-host'][0]
        : req.headers['x-forwarded-host'];
      const requestHost = (forwardedHost ?? req.headers.host ?? '').split(',')[0]?.trim();

      let allowOrigin = false;
      if (!origin) {
        allowOrigin = true;
      } else if (allowedOrigins.has(origin)) {
        allowOrigin = true;
      } else if (requestHost) {
        try {
          if (new URL(origin).host === requestHost) {
            allowOrigin = true;
          }
        } catch {
          allowOrigin = false;
        }
      }

      callback(null, {
        origin: allowOrigin,
        credentials: true,
        methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Accept', 'Idempotency-Key'],
      });
    },
  });

  await app.register(cookie);
  await app.register(rateLimit, {
    global: false,
    errorResponseBuilder: (_request, context) => {
      const retryAfterSeconds = Math.max(1, Math.ceil(context.ttl / 1000));
      return new AppError(
        429,
        'RATE_LIMITED',
        `Too many login attempts. Please wait ${retryAfterSeconds} seconds and try again.`,
        { retryAfterSeconds },
      );
    },
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  const webDistDir = path.resolve(process.cwd(), 'apps/web/dist');
  const altWebDistDir = path.resolve(process.cwd(), '../web/dist');
  const staticRoot =
    env.NODE_ENV === 'test'
      ? null
      : fs.existsSync(webDistDir)
        ? webDistDir
        : fs.existsSync(altWebDistDir)
          ? altWebDistDir
          : null;
  registerErrorHandler(app, { staticRoot });

  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: {
        title: 'Construction Inventory Management API',
        description:
          'Demo foundation API backed by a centralized in-memory data store (data is lost on server restart).',
        version: '0.1.0',
      },
    },
    transform: jsonSchemaTransform,
  });

  if (env.NODE_ENV !== 'production') {
    await app.register(swaggerUi, {
      routePrefix: '/api/v1/docs',
    });
  }

  await registerSystemRoutes(app, { store });
  await registerCategoryRoutes(app, { store, env });
  await registerMaterialRoutes(app, { store, env });
  await registerSupplierRoutes(app, {
    store,
    env,
    referenceGuards: [
      (supplierId) => store.purchaseOrders.findAll((po) => po.supplierId === supplierId).length > 0,
    ],
  });
  await registerWarehouseRoutes(app, { store, env });
  await registerSiteRoutes(app, { store, env });
  await registerInventoryRoutes(app, { store, env });
  await registerPurchaseOrderRoutes(app, {
    store,
    env,
    receiptGuards: [
      (poId) => store.goodsReceipts.findAll((grn) => grn.purchaseOrderId === poId).length > 0,
    ],
  });
  await registerGoodsReceiptRoutes(app, { store, env });
  await registerConsumptionRoutes(app, { store, env });
  await registerReturnRoutes(app, { store, env });
  await registerWastageRoutes(app, { store, env });
  await registerBillingRoutes(app, { store, env });
  await registerDashboardRoutes(app, { store, env });
  await registerReportRoutes(app, { store, env });
  await registerAuthRoutes(app, { store, env });
  await registerUserRoutes(app, { store, env });

  return app;
}
