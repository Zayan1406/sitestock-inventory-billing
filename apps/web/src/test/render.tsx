import type { ReactNode } from 'react';
import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { ROLE_PERMISSIONS, type AuthSessionResponse, type UserRole } from '@inventory/shared';
import { AuthProvider } from '../features/auth/AuthProvider.js';

export function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: 0,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export function buildMockAuthSession(
  role: UserRole = 'ADMIN',
  overrides?: Partial<AuthSessionResponse['user']>,
): AuthSessionResponse {
  const emailByRole: Record<UserRole, string> = {
    ADMIN: 'admin@sitestock.test',
    INVENTORY_MANAGER: 'inv@sitestock.test',
    WAREHOUSE_MANAGER: 'wh@sitestock.test',
    SITE_SUPERVISOR: 'site@sitestock.test',
    VIEWER: 'viewer@sitestock.test',
  };
  return {
    user: {
      id: '99999999-9999-4999-8999-999999999999',
      name: `Test ${role}`,
      email: emailByRole[role],
      role,
      assignedSiteIds: [],
      isActive: true,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      ...overrides,
    },
    permissions: [...ROLE_PERMISSIONS[role]],
    sessionExpiresAt: '2026-12-23T08:00:00.000Z',
  };
}

export function renderWithProviders(
  ui: ReactNode,
  options?: { initialEntries?: string[]; queryClient?: QueryClient; withAuth?: boolean },
) {
  const queryClient = options?.queryClient ?? createTestQueryClient();
  const content = options?.withAuth ? <AuthProvider>{ui}</AuthProvider> : ui;
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={options?.initialEntries ?? ['/']}>{content}</MemoryRouter>
      </QueryClientProvider>,
    ),
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
