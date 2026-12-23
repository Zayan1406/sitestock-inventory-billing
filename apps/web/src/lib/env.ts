import { z } from 'zod';

const apiBaseUrlSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => {
    if (value.startsWith('/')) {
      return !value.startsWith('//');
    }
    return z.string().url().safeParse(value).success;
  }, 'VITE_API_BASE_URL must be an absolute URL or a relative path starting with /');

export const webEnvSchema = z.object({
  VITE_API_BASE_URL: apiBaseUrlSchema.default('/api/v1'),
});

export type WebEnv = z.infer<typeof webEnvSchema>;

export function parseWebEnv(rawEnv: Record<string, unknown>): WebEnv {
  return webEnvSchema.parse(rawEnv);
}
