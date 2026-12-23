import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  apiErrorSchema,
  authSessionResponseSchema,
  loginRequestSchema,
  logoutResponseSchema,
} from '@inventory/shared';
import type { ApiEnv } from '../../config/env.js';
import type { DataStore } from '../../store/index.js';
import { clearSessionCookie, createRequireAuth, setSessionCookie } from './auth.middleware.js';
import { buildAuthSessionResponse, loginWithPassword, logoutByToken } from './auth.service.js';

export async function registerAuthRoutes(
  app: FastifyInstance,
  options: { store: DataStore; env: ApiEnv },
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const requireAuth = createRequireAuth(options.store, options.env);

  typedApp.post(
    '/api/v1/auth/login',
    {
      config: {
        rateLimit: {
          max: options.env.LOGIN_RATE_LIMIT_MAX,
          timeWindow: options.env.LOGIN_RATE_LIMIT_WINDOW_MS,
        },
      },
      schema: {
        tags: ['Auth'],
        summary: 'Authenticate with email and password and start an HttpOnly cookie session',
        body: loginRequestSchema,
        response: {
          200: authSessionResponseSchema,
          400: apiErrorSchema,
          401: apiErrorSchema,
          403: apiErrorSchema,
          429: apiErrorSchema,
        },
      },
    },
    async (request, reply) => {
      const { rawToken, response } = await loginWithPassword(
        options.store,
        options.env,
        request.body,
      );
      setSessionCookie(reply, options.env, rawToken, response.sessionExpiresAt);
      return response;
    },
  );

  typedApp.post(
    '/api/v1/auth/logout',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Invalidate the current in-memory session and clear the session cookie',
        response: {
          200: logoutResponseSchema,
        },
      },
    },
    async (request, reply) => {
      logoutByToken(options.store, request.cookies[options.env.SESSION_COOKIE_NAME]);
      clearSessionCookie(reply, options.env);
      return { success: true as const };
    },
  );

  typedApp.get(
    '/api/v1/auth/me',
    {
      onRequest: requireAuth,
      schema: {
        tags: ['Auth'],
        summary: 'Get the currently authenticated user profile and role permissions',
        response: {
          200: authSessionResponseSchema,
          401: apiErrorSchema,
        },
      },
    },
    async (request) => buildAuthSessionResponse(request.authUser!, request.authSession!.expiresAt),
  );
}
