import {
  authSessionResponseSchema,
  logoutResponseSchema,
  type AuthSessionResponse,
  type LoginRequest,
} from '@inventory/shared';
import { apiClient, type createApiClient } from '../../lib/api-client.js';

type Client = ReturnType<typeof createApiClient>;

export function fetchCurrentSession(client: Client = apiClient): Promise<AuthSessionResponse> {
  return client.get('/auth/me', authSessionResponseSchema);
}

export function loginWithCredentials(
  input: LoginRequest,
  client: Client = apiClient,
): Promise<AuthSessionResponse> {
  return client.post('/auth/login', input, authSessionResponseSchema);
}

export async function logoutSession(client: Client = apiClient): Promise<void> {
  await client.post('/auth/logout', undefined, logoutResponseSchema);
}
