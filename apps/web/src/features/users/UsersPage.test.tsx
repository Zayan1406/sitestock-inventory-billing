import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PublicUserDto } from '@inventory/shared';
import { AppRoutes } from '../../app/App.js';
import { buildMockAuthSession, jsonResponse, renderWithProviders } from '../../test/render.js';
import { UsersPage } from './UsersPage.js';

const SITE_ALPHA_ID = '11111111-1111-4111-8111-111111111111';
const SITE_BETA_ID = '22222222-2222-4222-8222-222222222222';

const MOCK_SITES = [
  {
    id: SITE_ALPHA_ID,
    siteCode: 'SITE-A',
    name: 'Alpha Tower',
    address: 'North Rd',
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: SITE_BETA_ID,
    siteCode: 'SITE-B',
    name: 'Beta Bridge',
    address: 'South Rd',
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const MOCK_ADMIN: PublicUserDto = {
  id: '99999999-9999-4999-8999-999999999999',
  name: 'Primary Admin',
  email: 'admin@sitestock.test',
  role: 'ADMIN',
  assignedSiteIds: [],
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const MOCK_USER: PublicUserDto = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: 'Ravi Kumar',
  email: 'ravi@sitestock.test',
  role: 'WAREHOUSE_MANAGER',
  assignedSiteIds: [],
  isActive: true,
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: '2026-12-02T00:00:00.000Z',
};

const MOCK_SUPERVISOR: PublicUserDto = {
  id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  name: 'Suresh Site',
  email: 'suresh@sitestock.test',
  role: 'SITE_SUPERVISOR',
  assignedSiteIds: [SITE_ALPHA_ID],
  isActive: true,
  createdAt: '2026-12-03T00:00:00.000Z',
  updatedAt: '2026-12-03T00:00:00.000Z',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Admin Users Management Page', () => {
  it('lists users, shows assigned site names, hides assignment control for non-supervisors, assigns/clears sites, and surfaces conflict errors', async () => {
    const users: PublicUserDto[] = [MOCK_ADMIN, MOCK_USER, MOCK_SUPERVISOR];
    let lastPostBody: unknown;
    let lastPatchBody: unknown;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? 'GET';

        if (url.includes('/auth/me')) {
          return jsonResponse(buildMockAuthSession('ADMIN', { id: MOCK_ADMIN.id }));
        }
        if (method === 'GET' && url.includes('/sites')) {
          return jsonResponse({
            data: MOCK_SITES,
            meta: { page: 1, limit: 100, total: MOCK_SITES.length, totalPages: 1 },
          });
        }
        if (method === 'GET' && url.includes('/users')) {
          return jsonResponse({
            data: users,
            meta: { page: 1, limit: 20, total: users.length, totalPages: 1 },
          });
        }
        if (method === 'POST' && url.endsWith('/users')) {
          lastPostBody = JSON.parse(String(init?.body));
          const body = lastPostBody as {
            name: string;
            email: string;
            role: PublicUserDto['role'];
            assignedSiteIds?: string[];
            isActive: boolean;
          };
          const created: PublicUserDto = {
            id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            name: body.name,
            email: body.email,
            role: body.role,
            assignedSiteIds: body.assignedSiteIds ?? [],
            isActive: body.isActive,
            createdAt: '2026-12-22T00:00:00.000Z',
            updatedAt: '2026-12-22T00:00:00.000Z',
          };
          users.push(created);
          return jsonResponse(created, 201);
        }
        if (method === 'PATCH' && url.endsWith(`/users/${MOCK_SUPERVISOR.id}`)) {
          lastPatchBody = JSON.parse(String(init?.body));
          const updated: PublicUserDto = {
            ...MOCK_SUPERVISOR,
            ...(lastPatchBody as Partial<PublicUserDto>),
          };
          users[2] = updated;
          return jsonResponse(updated);
        }
        if (method === 'PATCH' && url.endsWith(`/users/${MOCK_ADMIN.id}/status`)) {
          return jsonResponse(
            {
              error: {
                code: 'LAST_ACTIVE_ADMIN',
                message: 'Cannot deactivate the last active administrator',
              },
            },
            409,
          );
        }
        return jsonResponse({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<UsersPage />, { withAuth: true });

    // Assigned site names displayed clearly; no passwordHash shown
    expect(await screen.findByText('Primary Admin')).toBeInTheDocument();
    expect(await screen.findByText('Alpha Tower (SITE-A)')).toBeInTheDocument();
    expect(screen.queryByText(/passwordHash/i)).not.toBeInTheDocument();

    // Create modal hides site-assignment control for VIEWER; shows it for SITE_SUPERVISOR
    await user.click(screen.getByRole('button', { name: 'Add User' }));
    expect(screen.queryByText('Assigned Construction Sites')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/^Role/i), 'SITE_SUPERVISOR');
    expect(await screen.findByText('Assigned Construction Sites')).toBeInTheDocument();

    // Weak password rejected client-side
    await user.type(screen.getByLabelText(/Full Name/i), 'Priya Nair');
    await user.type(screen.getByLabelText(/Email Address/i), 'priya@sitestock.test');
    await user.type(screen.getByLabelText(/^Password/i), 'weak');
    await user.click(screen.getByRole('button', { name: 'Create User' }));
    expect(await screen.findByText(/at least 8 characters/i)).toBeInTheDocument();

    // Assign Beta Bridge and create supervisor
    await user.click(screen.getByLabelText(/Beta Bridge/i));
    await user.clear(screen.getByLabelText(/^Password/i));
    await user.type(screen.getByLabelText(/^Password/i), 'Strong!2026');
    await user.click(screen.getByRole('button', { name: 'Create User' }));
    expect(await screen.findByRole('status')).toHaveTextContent(
      'User "Priya Nair" (priya@sitestock.test) created.',
    );
    expect((lastPostBody as { assignedSiteIds: string[] }).assignedSiteIds).toEqual([SITE_BETA_ID]);

    // Clear all site assignments on existing supervisor
    await user.click(screen.getByRole('button', { name: 'Edit Suresh Site' }));
    await user.click(await screen.findByRole('button', { name: 'Clear all' }));
    await user.click(screen.getByRole('button', { name: 'Save Changes' }));
    expect(await screen.findByRole('status')).toHaveTextContent('User "Suresh Site" updated.');
    expect(lastPatchBody).toEqual({ assignedSiteIds: [] });

    // Last active admin conflict surfaced cleanly
    const deactivateButtons = screen.getAllByRole('button', { name: 'Deactivate' });
    await user.click(deactivateButtons[0]!);
    await user.click(screen.getByRole('button', { name: 'Deactivate User' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot deactivate the last active administrator',
    );
  });

  it('prevents SITE_SUPERVISOR from accessing the Admin Users and site-assignment screen', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) {
          return jsonResponse(
            buildMockAuthSession('SITE_SUPERVISOR', { assignedSiteIds: [SITE_ALPHA_ID] }),
          );
        }
        return jsonResponse({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
      }),
    );

    renderWithProviders(<AppRoutes />, { initialEntries: ['/admin/users'] });

    expect(
      await screen.findByText('User management is restricted to system administrators.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add User' })).not.toBeInTheDocument();
  });
});
