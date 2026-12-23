import { parseApiEnv } from './config/env.js';
import { buildApp } from './app.js';

async function main() {
  const env = parseApiEnv({
    ...process.env,
    API_PORT: process.env.PORT ?? process.env.API_PORT,
  });
  const app = await buildApp(env);

  await app.listen({
    host: env.API_HOST,
    port: env.API_PORT,
  });

  app.log.warn(
    'Running with demo IN-MEMORY storage. Data is shared across users in this process and LOST on restart.',
  );
}

main().catch((error: unknown) => {
  console.error('Failed to start API server:', error);
  process.exit(1);
});
