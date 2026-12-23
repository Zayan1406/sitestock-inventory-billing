import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppRoutes } from '../../app/App.js';
import {
  buildMockAuthSession,
  createTestQueryClient,
  jsonResponse,
  renderWithProviders,
} from '../../test/render.js';

const MOCK_STORE_STATUS = {
  storageMode: 'in-memory',
  persistent: false,
  demoDataLoaded: true,
  initializedAt: '2026-12-22T09:00:00.000Z',
  notice: 'Demo in-memory data store.',
  collections: {
    materialCategories: 1,
    materials: 1,
    suppliers: 1,
    warehouses: 1,
    sites: 1,
    stockBalances: 1,
    stockMovements: 1,
    stockTransfers: 0,
    purchaseOrders: 0,
    goodsReceipts: 0,
    materialConsumptions: 0,
    materialReturns: 0,
    materialWastages: 0,
    bills: 0,
    billingMachines: 0,
    printJobs: 0,
  },
};

const EMPTY_PAGE = { data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Frontend Authentication, Protected Routes & Role-Aware Navigation', () => {
  it('redirects unauthenticated users to /login, validates inputs, handles invalid credentials, and restores original URL after login', async () => {
    let authenticated = false;
    const loginPayloads: unknown[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        expect(init?.credentials).toBe('include');

        if (url.includes('/auth/me')) {
          return authenticated
            ? jsonResponse(buildMockAuthSession('ADMIN'))
            : jsonResponse(
                { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } },
                401,
              );
        }
        if (url.includes('/auth/login')) {
          const body = JSON.parse(String(init?.body)) as { email: string; password: string };
          loginPayloads.push(body);
          if (body.password === 'WrongPass!1') {
            return jsonResponse(
              { error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } },
              401,
            );
          }
          authenticated = true;
          return jsonResponse(buildMockAuthSession('ADMIN', { email: body.email }));
        }
        if (url.includes('/system/store-status')) return jsonResponse(MOCK_STORE_STATUS);
        if (url.includes('/warehouses')) return jsonResponse(EMPTY_PAGE);
        if (url.includes('/dashboard/warehouse-stock')) return jsonResponse({ data: [] });
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { initialEntries: ['/warehouses?tab=stock'] });

    // Redirected to login page (demo admin credentials are NOT shown)
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByText(/Admin@12345/)).not.toBeInTheDocument();

    // Client-side validation
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/valid email|Email is required/i)).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();

    // Show/hide password toggle
    const passwordInput = screen.getByLabelText('Password');
    expect(passwordInput).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(passwordInput).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(passwordInput).toHaveAttribute('type', 'password');

    // Invalid credentials show generic message
    await user.type(screen.getByLabelText('Email address'), 'admin@sitestock.test');
    await user.type(passwordInput, 'WrongPass!1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.');

    // Successful login restores originally requested URL (/warehouses?tab=stock)
    await user.clear(passwordInput);
    await user.type(passwordInput, 'ValidPass!1');
    await user.keyboard('{Enter}');

    expect(await screen.findByRole('heading', { name: 'Warehouses' })).toBeInTheDocument();
    expect(loginPayloads).toHaveLength(2);
  });

  it('shows network error and retry state during session check instead of falsely redirecting to login', async () => {
    let attempts = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) {
          attempts += 1;
          if (attempts === 1) {
            throw new TypeError('Network down');
          }
          return jsonResponse(buildMockAuthSession('ADMIN'));
        }
        if (url.includes('/system/store-status')) return jsonResponse(MOCK_STORE_STATUS);
        if (url.includes('/categories')) return jsonResponse(EMPTY_PAGE);
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { initialEntries: ['/inventory/categories'] });

    expect(await screen.findByText('Unable to verify authentication')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No material categories created yet')).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it('clears cached data on logout and navigates to /login', async () => {
    const queryClient = createTestQueryClient();
    let logoutCalled = false;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) return jsonResponse(buildMockAuthSession('ADMIN'));
        if (url.includes('/auth/logout')) {
          logoutCalled = true;
          return jsonResponse({ success: true });
        }
        if (url.includes('/system/store-status')) return jsonResponse(MOCK_STORE_STATUS);
        if (url.includes('/categories')) {
          return jsonResponse({
            data: [
              {
                id: '11111111-1111-4111-8111-111111111111',
                name: 'Cement',
                isActive: true,
                createdAt: '2026-12-01T00:00:00.000Z',
                updatedAt: '2026-12-01T00:00:00.000Z',
              },
            ],
            meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
          });
        }
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, {
      initialEntries: ['/inventory/categories'],
      queryClient,
    });

    expect(await screen.findByText('Cement')).toBeInTheDocument();
    expect(queryClient.getQueryCache().getAll().length).toBeGreaterThan(0);

    // Trigger logout -> clears cache & navigates to /login
    await user.click(screen.getAllByRole('button', { name: 'Sign out' })[0]!);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(logoutCalled).toBe(true);
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it('redirects to /login with expiration notice on protected 401 without looping', async () => {
    const queryClient = createTestQueryClient();
    let meCalls = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) {
          meCalls += 1;
          return jsonResponse(buildMockAuthSession('ADMIN'));
        }
        if (url.includes('/system/store-status')) return jsonResponse(MOCK_STORE_STATUS);
        if (url.includes('/categories')) {
          return jsonResponse(
            { error: { code: 'UNAUTHORIZED', message: 'Invalid or expired session' } },
            401,
          );
        }
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    renderWithProviders(<AppRoutes />, {
      initialEntries: ['/inventory/categories'],
      queryClient,
    });

    expect(
      await screen.findByText('Your session has expired. Please sign in again.'),
    ).toBeInTheDocument();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(meCalls).toBe(1);
  });

  it('enforces role-aware navigation, read-only VIEWER controls, and 403 access denied without logging out', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) return jsonResponse(buildMockAuthSession('VIEWER'));
        if (url.includes('/system/store-status')) return jsonResponse(MOCK_STORE_STATUS);
        if (url.includes('/materials')) {
          return jsonResponse({
            data: [
              {
                id: '22222222-2222-4222-8222-222222222222',
                materialCode: 'CEM-53',
                name: 'OPC 53 Cement',
                categoryId: '11111111-1111-4111-8111-111111111111',
                unit: 'bag',
                isActive: true,
                createdAt: '2026-12-01T00:00:00.000Z',
                updatedAt: '2026-12-01T00:00:00.000Z',
              },
            ],
            meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
          });
        }
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    renderWithProviders(<AppRoutes />, { initialEntries: ['/inventory/materials'] });

    expect(await screen.findByText('OPC 53 Cement')).toBeInTheDocument();
    // VIEWER cannot see mutation actions or restricted nav links
    expect(screen.queryByRole('button', { name: 'Add Material' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit OPC 53 Cement' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Construction Sites' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Material Consumption' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
    // Permitted links remain visible
    expect(screen.getByRole('link', { name: 'Warehouses' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reports' })).toBeInTheDocument();

    // Direct navigation to ADMIN-only page renders Access denied (does NOT log out)
    renderWithProviders(<AppRoutes />, { initialEntries: ['/admin/users'] });
    expect(
      await screen.findByText('User management is restricted to system administrators.'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('heading', { name: 'Sign in' })).not.toBeInTheDocument();
    });
  });

  it('shows scoped site links and hides dashboard, warehouse, purchasing, reporting, and admin links for SITE_SUPERVISOR', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) return jsonResponse(buildMockAuthSession('SITE_SUPERVISOR'));
        if (url.includes('/system/store-status')) return jsonResponse(MOCK_STORE_STATUS);
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    renderWithProviders(<AppRoutes />, { initialEntries: ['/inventory/materials'] });

    expect(await screen.findByRole('link', { name: 'Materials' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sites' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Material Consumption' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Material Returns' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Material Wastage' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Stock Transfers' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Stock History' })).toBeInTheDocument();

    expect(screen.queryByRole('link', { name: 'Home' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Stock In' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Stock Out' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Warehouses' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Suppliers' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Orders' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Reports' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Users' })).not.toBeInTheDocument();
  });

  it('shows a clear rate-limit error message for HTTP 429 on login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) {
          return jsonResponse(
            { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } },
            401,
          );
        }
        if (url.includes('/auth/login')) {
          return jsonResponse(
            {
              error: {
                code: 'RATE_LIMITED',
                message: 'Too many login attempts. Please wait 60 seconds and try again.',
              },
            },
            429,
          );
        }
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { initialEntries: ['/login'] });

    await user.type(await screen.findByLabelText('Email address'), 'admin@sitestock.test');
    await user.type(screen.getByLabelText('Password'), 'Admin!12345');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many login attempts. Please wait 60 seconds and try again.',
    );
  });

  it('does not leak the previous user route after manual logout when a different role logs in', async () => {
    let activeRole: 'ADMIN' | 'SITE_SUPERVISOR' | null = 'ADMIN';

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) {
          return activeRole
            ? jsonResponse(
                buildMockAuthSession(activeRole, {
                  assignedSiteIds:
                    activeRole === 'SITE_SUPERVISOR'
                      ? ['11111111-1111-4111-8111-111111111111']
                      : [],
                }),
              )
            : jsonResponse(
                { error: { code: 'UNAUTHORIZED', message: 'Authentication required' } },
                401,
              );
        }
        if (url.includes('/auth/logout')) {
          activeRole = null;
          return jsonResponse({ success: true });
        }
        if (url.includes('/auth/login')) {
          activeRole = 'SITE_SUPERVISOR';
          return jsonResponse(
            buildMockAuthSession('SITE_SUPERVISOR', {
              assignedSiteIds: ['11111111-1111-4111-8111-111111111111'],
            }),
          );
        }
        if (url.includes('/system/store-status')) return jsonResponse(MOCK_STORE_STATUS);
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { initialEntries: ['/admin/users'] });

    expect(await screen.findByRole('heading', { name: 'User Management' })).toBeInTheDocument();

    // Admin signs out while on /admin/users
    await user.click(screen.getAllByRole('button', { name: 'Sign out' })[0]!);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();

    // Next user (SITE_SUPERVISOR) signs in and should land on /sites, NOT /admin/users
    await user.type(screen.getByLabelText('Email address'), 'sup@qa.test');
    await user.type(screen.getByLabelText('Password'), 'TestUser@123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByRole('heading', { name: 'Assigned Construction Sites' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Access denied')).not.toBeInTheDocument();
  });
});
