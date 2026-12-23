import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  apiErrorSchema,
  categorySchema,
  createCategorySchema,
  listCategoriesQuerySchema,
  paginatedCategoriesResponseSchema,
  updateCategorySchema,
  uuidParamSchema,
} from '@inventory/shared';
import { PERMISSIONS } from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import { createRequirePermissions } from '../auth/auth.middleware.js';
import {
  createCategory,
  deleteCategory,
  getCategoryById,
  listCategories,
  updateCategory,
} from './categories.service.js';
import { z } from 'zod';

export async function registerCategoryRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.MATERIALS_READ,
  ]);
  const canWrite = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.MATERIALS_WRITE,
  ]);

  typedApp.get(
    '/api/v1/categories',
    {
      onRequest: canRead,
      schema: {
        tags: ['Material Categories'],
        summary: 'List material categories',
        querystring: listCategoriesQuerySchema,
        response: {
          200: paginatedCategoriesResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => listCategories(options.store, request.query),
  );

  typedApp.get(
    '/api/v1/categories/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Material Categories'],
        summary: 'Get material category by ID',
        params: uuidParamSchema,
        response: {
          200: categorySchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => getCategoryById(options.store, request.params.id),
  );

  typedApp.post(
    '/api/v1/categories',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Material Categories'],
        summary: 'Create material category',
        body: createCategorySchema,
        response: {
          201: categorySchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const created = createCategory(options.store, request.body);
      return reply.status(201).send(created);
    },
  );

  typedApp.patch(
    '/api/v1/categories/:id',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Material Categories'],
        summary: 'Update material category',
        params: uuidParamSchema,
        body: updateCategorySchema,
        response: {
          200: categorySchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) => updateCategory(options.store, request.params.id, request.body),
  );

  typedApp.delete(
    '/api/v1/categories/:id',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Material Categories'],
        summary: 'Delete unused material category',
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
      deleteCategory(options.store, request.params.id);
      return reply.status(204).send();
    },
  );
}
