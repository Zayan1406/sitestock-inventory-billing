import type { FastifyInstance } from 'fastify';
import { AppError } from '../lib/errors.js';

interface ValidationIssueLike {
  instancePath?: string;
  message?: string;
}

export function registerErrorHandler(app: FastifyInstance): void {
  app.setNotFoundHandler((request, reply) => {
    void reply.status(404).send({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: `Route ${request.method} ${request.url} not found`,
        requestId: request.id,
      },
    });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      const payload = {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
          requestId: request.id,
        },
      };
      void reply.status(error.statusCode).send(payload);
      return;
    }

    const maybeValidationError = error as {
      validation?: ValidationIssueLike[];
      statusCode?: number;
      code?: string;
    };

    if (Array.isArray(maybeValidationError.validation)) {
      void reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: {
            issues: maybeValidationError.validation.map((issue) => ({
              path: issue.instancePath ?? '',
              message: issue.message ?? 'Invalid value',
            })),
          },
          requestId: request.id,
        },
      });
      return;
    }

    request.log.error({ err: error }, 'Unhandled request error');
    void reply.status(500).send({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred',
        requestId: request.id,
      },
    });
  });
}
