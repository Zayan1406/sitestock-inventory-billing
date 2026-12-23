import type { FastifyServerOptions } from 'fastify';
import type { ApiEnv } from '../config/env.js';

export function buildLoggerOptions(
  env: Pick<ApiEnv, 'NODE_ENV' | 'LOG_LEVEL'>,
): NonNullable<FastifyServerOptions['logger']> {
  if (env.NODE_ENV === 'test') {
    return false;
  }

  const base = {
    level: env.LOG_LEVEL,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'res.headers["set-cookie"]',
        'req.body.password',
        '*.password',
        '*.passwordHash',
        '*.token',
        '*.rawToken',
        '*.sessionToken',
      ],
      censor: '[REDACTED]',
    },
  };

  if (env.NODE_ENV === 'development') {
    return {
      ...base,
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      },
    };
  }

  return base;
}
