import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  createWarehouseSchema,
  listWarehousesQuerySchema,
  paginatedWarehousesResponseSchema,
  updateWarehouseSchema,
  uuidParamSchema,
  warehouseSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import { createRequirePermissions } from '../auth/auth.middleware.js';
import {
  createWarehouse,
  deleteWarehouse,
  getWarehouseById,
  listWarehouses,
  updateWarehouse,
} from './warehouses.service.js';

export async function registerWarehouseRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.WAREHOUSES_READ,
  ]);
  const canWrite = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.WAREHOUSES_WRITE,
  ]);

  typedApp.get(
    '/api/v1/warehouses',
    {
      onRequest: canRead,
      schema: {
        tags: ['Warehouses'],
        summary: 'List warehouses with search, filtering, and pagination',
        querystring: listWarehousesQuerySchema,
        response: {
          200: paginatedWarehousesResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => listWarehouses(options.store, request.query),
  );

  typedApp.get(
    '/api/v1/warehouses/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Warehouses'],
        summary: 'Get warehouse by ID',
        params: uuidParamSchema,
        response: {
          200: warehouseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => getWarehouseById(options.store, request.params.id),
  );

  typedApp.post(
    '/api/v1/warehouses',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Warehouses'],
        summary: 'Create warehouse',
        body: createWarehouseSchema,
        response: {
          201: warehouseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const created = createWarehouse(options.store, request.body);
      return reply.status(201).send(created);
    },
  );

  typedApp.patch(
    '/api/v1/warehouses/:id',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Warehouses'],
        summary: 'Update warehouse',
        params: uuidParamSchema,
        body: updateWarehouseSchema,
        response: {
          200: warehouseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) => updateWarehouse(options.store, request.params.id, request.body),
  );

  typedApp.delete(
    '/api/v1/warehouses/:id',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Warehouses'],
        summary: 'Delete unused warehouse',
        params: uuidParamSchema,
        response: {
          204: z.undefined(),
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      deleteWarehouse(options.store, request.params.id);
      return reply.status(204).send();
    },
  );
}
