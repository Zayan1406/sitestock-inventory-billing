import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  PERMISSIONS,
  apiErrorSchema,
  createSiteSchema,
  listSitesQuerySchema,
  paginatedSitesResponseSchema,
  siteSchema,
  updateSiteSchema,
  uuidParamSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import {
  assertSiteIdAccess,
  createRequirePermissions,
  resolveSiteScope,
} from '../auth/auth.middleware.js';
import { createSite, deleteSite, getSiteById, listSites, updateSite } from './sites.service.js';

export async function registerSiteRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const canRead = createRequirePermissions(options.store, options.env, [PERMISSIONS.SITES_READ]);
  const canWrite = createRequirePermissions(options.store, options.env, [
    PERMISSIONS.SITES_WRITE,
    PERMISSIONS.SCOPE_ALL_SITES,
  ]);

  typedApp.get(
    '/api/v1/sites',
    {
      onRequest: canRead,
      schema: {
        tags: ['Construction Sites'],
        summary: 'List construction sites with search, status filtering, and pagination',
        querystring: listSitesQuerySchema,
        response: {
          200: paginatedSitesResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => {
      const scope = resolveSiteScope(request);
      return listSites(options.store, request.query, {
        ...(scope.allowedSiteIds ? { allowedSiteIds: scope.allowedSiteIds } : {}),
      });
    },
  );

  typedApp.get(
    '/api/v1/sites/:id',
    {
      onRequest: canRead,
      schema: {
        tags: ['Construction Sites'],
        summary: 'Get construction site by ID',
        params: uuidParamSchema,
        response: {
          200: siteSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => {
      resolveSiteScope(request);
      assertSiteIdAccess(request, request.params.id);
      return getSiteById(options.store, request.params.id);
    },
  );

  typedApp.post(
    '/api/v1/sites',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Construction Sites'],
        summary: 'Create construction site',
        body: createSiteSchema,
        response: {
          201: siteSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const created = createSite(options.store, request.body);
      return reply.status(201).send(created);
    },
  );

  typedApp.patch(
    '/api/v1/sites/:id',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Construction Sites'],
        summary: 'Update construction site',
        params: uuidParamSchema,
        body: updateSiteSchema,
        response: {
          200: siteSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) => updateSite(options.store, request.params.id, request.body),
  );

  typedApp.delete(
    '/api/v1/sites/:id',
    {
      onRequest: canWrite,
      schema: {
        tags: ['Construction Sites'],
        summary: 'Delete unused construction site',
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
      deleteSite(options.store, request.params.id);
      return reply.status(204).send();
    },
  );
}
