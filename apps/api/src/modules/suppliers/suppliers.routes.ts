import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  createSupplierSchema,
  listSuppliersQuerySchema,
  paginatedSuppliersResponseSchema,
  supplierSchema,
  updateSupplierSchema,
  uuidParamSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import { createRequirePermissions } from '../auth/auth.middleware.js';
import {
  createSupplier,
  deleteSupplier,
  getSupplierById,
  listSuppliers,
  updateSupplier,
  type SupplierReferenceGuard,
} from './suppliers.service.js';

export interface SupplierRoutesOptions {
  store: DataStore;
  env: ApiEnv;
  referenceGuards?: readonly SupplierReferenceGuard[];
}

export async function registerSupplierRoutes(
  app: FastifyInstance,
  options: SupplierRoutesOptions,
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [PERMISSIONS.VENDORS_READ]);
  const canWrite = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.VENDORS_WRITE,
  ]);

  typedApp.get(
    '/api/v1/suppliers',
    {
      onRequest: canRead,
      schema: {
        tags: ['Suppliers'],
        summary: 'List suppliers with search, filtering, and pagination',
        querystring: listSuppliersQuerySchema,
        response: {
          200: paginatedSuppliersResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => listSuppliers(options.store, request.query),
  );

  typedApp.get(
    '/api/v1/suppliers/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Suppliers'],
        summary: 'Get supplier by ID',
        params: uuidParamSchema,
        response: {
          200: supplierSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => getSupplierById(options.store, request.params.id),
  );

  typedApp.post(
    '/api/v1/suppliers',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Suppliers'],
        summary: 'Create supplier',
        body: createSupplierSchema,
        response: {
          201: supplierSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const created = createSupplier(options.store, request.body);
      return reply.status(201).send(created);
    },
  );

  typedApp.patch(
    '/api/v1/suppliers/:id',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Suppliers'],
        summary: 'Update supplier',
        params: uuidParamSchema,
        body: updateSupplierSchema,
        response: {
          200: supplierSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) => updateSupplier(options.store, request.params.id, request.body),
  );

  typedApp.delete(
    '/api/v1/suppliers/:id',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Suppliers'],
        summary: 'Delete unused supplier',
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
      deleteSupplier(options.store, request.params.id, options.referenceGuards);
      return reply.status(204).send();
    },
  );
}
