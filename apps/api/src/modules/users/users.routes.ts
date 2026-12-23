import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  apiErrorSchema,
  createUserSchema,
  listUsersQuerySchema,
  paginatedUsersResponseSchema,
  publicUserSchema,
  updateUserSchema,
  updateUserStatusSchema,
  uuidParamSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import { createRequireRoles } from '../auth/auth.middleware.js';
import {
  createUserAccount,
  getUserAccountById,
  listUserAccounts,
  updateUserAccount,
  updateUserAccountStatus,
} from './users.service.js';

export async function registerUserRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireAdmin = createRequireRoles(options.store, options.env, ['ADMIN']);

  typedApp.post(
    '/api/v1/users',
    {
      onRequest: requireAdmin,
      schema: {
        tags: ['Users'],
        summary: 'Create a new user account (ADMIN only)',
        body: createUserSchema,
        response: {
          201: publicUserSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const created = await createUserAccount(options.store, request.body);
      return reply.status(201).send(created);
    },
  );

  typedApp.get(
    '/api/v1/users',
    {
      onRequest: requireAdmin,
      schema: {
        tags: ['Users'],
        summary: 'List user accounts with filters and pagination (ADMIN only)',
        querystring: listUsersQuerySchema,
        response: {
          200: paginatedUsersResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
        },
      },
    },
    async (request) => listUserAccounts(options.store, request.query),
  );

  typedApp.get(
    '/api/v1/users/:id',
    {
      onRequest: requireAdmin,
      schema: {
        tags: ['Users'],
        summary: 'Get user account details by ID (ADMIN only)',
        params: uuidParamSchema,
        response: {
          200: publicUserSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
        },
      },
    },
    async (request) => getUserAccountById(options.store, request.params.id),
  );

  typedApp.patch(
    '/api/v1/users/:id',
    {
      onRequest: requireAdmin,
      schema: {
        tags: ['Users'],
        summary: 'Update user profile, role, or password (ADMIN only)',
        params: uuidParamSchema,
        body: updateUserSchema,
        response: {
          200: publicUserSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) => updateUserAccount(options.store, request.params.id, request.body),
  );

  typedApp.patch(
    '/api/v1/users/:id/status',
    {
      onRequest: requireAdmin,
      schema: {
        tags: ['Users'],
        summary: 'Activate or deactivate a user account (ADMIN only)',
        params: uuidParamSchema,
        body: updateUserStatusSchema,
        response: {
          200: publicUserSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          404: apiErrorSchema,
          409: apiErrorSchema,
        },
      },
    },
    async (request) =>
      updateUserAccountStatus(options.store, request.params.id, request.body.isActive),
  );
}
