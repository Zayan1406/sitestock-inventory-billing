import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { AppError } from '../lib/errors.js';

interface ValidationIssueLike {
  instancePath?: string;
  message?: string;
}

const STATIC_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

export interface ErrorHandlerOptions {
  staticRoot?: string | null;
}

export function registerErrorHandler(
  app: FastifyInstance,
  options: ErrorHandlerOptions = {},
): void {
  const resolvedRoot = options.staticRoot ? path.resolve(options.staticRoot) : null;
  const indexPath = resolvedRoot ? path.join(resolvedRoot, 'index.html') : null;

  app.setNotFoundHandler((request, reply) => {
    const urlPath = (request.url.split('?')[0] ?? '/').trim();
    if (
      resolvedRoot &&
      indexPath &&
      request.method === 'GET' &&
      !urlPath.startsWith('/api/') &&
      !urlPath.startsWith('/health/')
    ) {
      let safeDecoded: string;
      try {
        safeDecoded = decodeURIComponent(urlPath);
      } catch {
        safeDecoded = '/';
      }
      const safeRel = path.normalize(safeDecoded).replace(/^(\.\.(\/|\\|$))+/, '');
      const candidate = path.resolve(
        resolvedRoot,
        `.${safeRel.startsWith('/') ? '' : '/'}${safeRel}`,
      );
      if (
        candidate.startsWith(resolvedRoot + path.sep) &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile()
      ) {
        const ext = path.extname(candidate).toLowerCase();
        void reply
          .header('Content-Type', STATIC_MIME_TYPES[ext] ?? 'application/octet-stream')
          .header(
            'Cache-Control',
            ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
          )
          .send(fs.readFileSync(candidate));
        return;
      }

      if (fs.existsSync(indexPath)) {
        void reply
          .header('Content-Type', 'text/html; charset=utf-8')
          .header('Cache-Control', 'no-cache')
          .send(fs.readFileSync(indexPath));
        return;
      }
    }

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
