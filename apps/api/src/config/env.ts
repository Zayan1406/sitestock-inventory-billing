import { z } from 'zod';

export function parseAllowedOrigins(rawCorsOrigin: string): string[] {
  const entries = rawCorsOrigin
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  if (entries.length === 0) {
    throw new Error('CORS_ORIGIN must specify at least one explicit origin URL');
  }

  return entries.map((entry) => {
    if (entry === '*' || entry.includes('*')) {
      throw new Error('CORS_ORIGIN cannot contain wildcards when credentials are enabled');
    }
    const parsed = new URL(entry);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`CORS_ORIGIN entry must use http:// or https://: ${entry}`);
    }
    return parsed.origin;
  });
}

const corsOriginSchema = z
  .string()
  .trim()
  .min(1)
  .default('http://localhost:5173')
  .refine(
    (value) => {
      try {
        parseAllowedOrigins(value);
        return true;
      } catch {
        return false;
      }
    },
    {
      message:
        'CORS_ORIGIN must be one or more explicit comma-separated http(s) origins without wildcards',
    },
  );

export const apiEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  API_HOST: z.string().trim().min(1).default('0.0.0.0'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGIN: corsOriginSchema,
  LOAD_DEMO_DATA: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  SESSION_COOKIE_NAME: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/)
    .default('sitestock_session'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(8),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  // In-memory per-IP rate limiting for POST /api/v1/auth/login (resets on restart; single-instance only).
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1000).default(10),
  LOGIN_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(100).max(3_600_000).default(900_000),
  DEMO_ADMIN_EMAIL: z.string().trim().email().default('admin@sitestock.demo'),
  DEMO_ADMIN_PASSWORD: z.string().min(8).max(128).default('Admin@12345'),
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function parseApiEnv(rawEnv: Record<string, string | undefined>): ApiEnv {
  return apiEnvSchema.parse(rawEnv);
}
