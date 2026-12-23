import { createRequire } from 'node:module';
import type { FastifyServerOptions } from 'fastify';
import type { ApiEnv } from '../config/env.js';

const require = createRequire(import.meta.url);

function hasPinoPretty(): boolean {
  try {
    require.resolve('pino-pretty');
    return true;
  } catch {
    return false;
  }
}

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

  if (env.NODE_ENV === 'development' && hasPinoPretty()) {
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
