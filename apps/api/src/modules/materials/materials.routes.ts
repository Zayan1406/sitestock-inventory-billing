import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  createMaterialSchema,
  listMaterialsQuerySchema,
  materialSchema,
  paginatedMaterialsResponseSchema,
  updateMaterialSchema,
  uuidParamSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import { createRequirePermissions } from '../auth/auth.middleware.js';
import {
  createMaterial,
  deleteMaterial,
  getMaterialById,
  listMaterials,
  updateMaterial,
} from './materials.service.js';

export async function registerMaterialRoutes(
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
    '/api/v1/materials',
    {
      onRequest: canRead,
      schema: {
        tags: ['Materials'],
        summary: 'List materials with search, filtering, and pagination',
        querystring: listMaterialsQuerySchema,
        response: {
          200: paginatedMaterialsResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => listMaterials(options.store, request.query),
  );

  typedApp.get(
    '/api/v1/materials/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Materials'],
        summary: 'Get material by ID',
        params: uuidParamSchema,
        response: {
          200: materialSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => getMaterialById(options.store, request.params.id),
  );

  typedApp.post(
    '/api/v1/materials',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Materials'],
        summary: 'Create material',
        body: createMaterialSchema,
        response: {
          201: materialSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const created = createMaterial(options.store, request.body);
      return reply.status(201).send(created);
    },
  );

  typedApp.patch(
    '/api/v1/materials/:id',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Materials'],
        summary: 'Update material',
        params: uuidParamSchema,
        body: updateMaterialSchema,
        response: {
          200: materialSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) => updateMaterial(options.store, request.params.id, request.body),
  );

  typedApp.delete(
    '/api/v1/materials/:id',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Materials'],
        summary: 'Delete unused material',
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
      deleteMaterial(options.store, request.params.id);
      return reply.status(204).send();
    },
  );
}
