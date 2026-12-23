import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppRoutes } from '../../app/App.js';
import { RecordConsumptionModal } from '../consumptions/RecordConsumptionModal.js';
import { RecordReturnModal } from '../returns/RecordReturnModal.js';
import { RecordWastageModal } from '../wastages/RecordWastageModal.js';
import { StockTransferFormModal } from '../inventory/StockTransferFormModal.js';
import { buildMockAuthSession, jsonResponse, renderWithProviders } from '../../test/render.js';

const SITE_A_ID = '11111111-1111-4111-8111-111111111111';
const SITE_B_ID = '22222222-2222-4222-8222-222222222222';
const MAT_ID = '33333333-3333-4333-8333-333333333333';
const CAT_ID = '44444444-4444-4444-8444-444444444444';

const SITE_A = {
  id: SITE_A_ID,
  siteCode: 'SITE-A',
  name: 'Alpha Tower',
  address: 'Baner Road',
  status: 'ACTIVE',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const SITE_B = {
  id: SITE_B_ID,
  siteCode: 'SITE-B',
  name: 'Beta Heights',
  address: 'Wakad',
  status: 'ACTIVE',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const MATERIAL = {
  id: MAT_ID,
  materialCode: 'CEM-53',
  name: 'OPC 53 Cement',
  categoryId: CAT_ID,
  unit: 'bag',
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const STORE_STATUS = {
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
    sites: 2,
    stockBalances: 2,
    stockMovements: 2,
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

describe('Site Supervisor Frontend Navigation and Assigned-Site Experience', () => {
  it('shows clear empty states and skips site/warehouse fetches when SITE_SUPERVISOR has no assigned sites', async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('/auth/me')) {
          return jsonResponse(buildMockAuthSession('SITE_SUPERVISOR', { assignedSiteIds: [] }));
        }
        if (url.includes('/system/store-status')) return jsonResponse(STORE_STATUS);
        if (url.includes('/materials')) {
          return jsonResponse({
            data: [MATERIAL],
            meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
          });
        }
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    const sitesView = renderWithProviders(<AppRoutes />, { initialEntries: ['/sites'] });
    expect(
      await screen.findByRole('heading', { name: 'No construction sites assigned' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Ask an administrator to assign/i)).toBeInTheDocument();
    expect(
      screen.getByText('No construction sites assigned', { selector: 'p' }),
    ).toBeInTheDocument();
    sitesView.unmount();

    // Ensure /sites and /warehouses were never called for an unassigned supervisor
    expect(requestedUrls.some((u) => u.includes('/api/v1/sites'))).toBe(false);
    expect(requestedUrls.some((u) => u.includes('/api/v1/warehouses'))).toBe(false);

    // Direct navigation to restricted routes still shows Access denied
    const reportsView = renderWithProviders(<AppRoutes />, { initialEntries: ['/reports'] });
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    reportsView.unmount();

    const purchasesView = renderWithProviders(<AppRoutes />, { initialEntries: ['/purchases'] });
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    purchasesView.unmount();

    const warehousesView = renderWithProviders(<AppRoutes />, { initialEntries: ['/warehouses'] });
    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    warehousesView.unmount();
  });

  it('preselects the single assigned site in Sites and Consumption, hides Stock Overview tab, and passes assigned siteId', async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('/auth/me')) {
          return jsonResponse(
            buildMockAuthSession('SITE_SUPERVISOR', { assignedSiteIds: [SITE_A_ID] }),
          );
        }
        if (url.includes('/system/store-status')) return jsonResponse(STORE_STATUS);
        if (url.includes('/sites')) {
          return jsonResponse({
            data: [SITE_A],
            meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
          });
        }
        if (url.includes('/materials')) {
          return jsonResponse({
            data: [MATERIAL],
            meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
          });
        }
        if (url.includes('/inventory/balances')) {
          return jsonResponse({
            data: [
              {
                id: '55555555-5555-4555-8555-555555555555',
                locationType: 'SITE',
                locationId: SITE_A_ID,
                materialId: MAT_ID,
                unit: 'bag',
                onHandQty: '25.0000',
                avgUnitCost: '400.0000',
                version: 1,
                updatedAt: '2026-12-20T00:00:00.000Z',
              },
            ],
            meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
          });
        }
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    renderWithProviders(<AppRoutes />, { initialEntries: ['/sites'] });
    expect(
      await screen.findByRole('heading', { name: 'Assigned Construction Sites' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stock Overview' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Site' })).not.toBeInTheDocument();
    expect(await screen.findByText('Alpha Tower')).toBeInTheDocument();
    expect(screen.getByText('1 assigned construction site')).toBeInTheDocument();

    renderWithProviders(<AppRoutes />, { initialEntries: ['/inventory/consumption'] });
    await waitFor(() => {
      const siteSelect = screen.getByLabelText('Filter by site') as HTMLSelectElement;
      expect(siteSelect.value).toBe(SITE_A_ID);
      expect(siteSelect).toBeDisabled();
    });
    expect(
      requestedUrls.some(
        (u) => u.includes('/inventory/consumptions') && u.includes(`siteId=${SITE_A_ID}`),
      ),
    ).toBe(true);
    expect(requestedUrls.some((u) => u.includes('/api/v1/warehouses'))).toBe(false);
  });

  it('requires explicit site selection when multiple sites are assigned in Consumption, Wastage, and Site-to-Site Transfer modals', async () => {
    const submittedBodies: Array<{ url: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === 'POST') {
          submittedBodies.push({
            url,
            body: JSON.parse(String(init.body)) as Record<string, unknown>,
          });
          if (url.includes('/inventory/consumptions')) {
            return jsonResponse(
              {
                consumption: {
                  id: '66666666-6666-4666-8666-666666666666',
                  consumptionNumber: 'CON-000001',
                  siteId: SITE_B_ID,
                  consumptionDate: '2026-12-23',
                  status: 'COMPLETED',
                  idempotencyKey: 'con-test-key',
                  items: [
                    {
                      id: '77777777-7777-4777-8777-777777777777',
                      materialId: MAT_ID,
                      materialCodeSnapshot: 'CEM-53',
                      materialNameSnapshot: 'OPC 53 Cement',
                      unit: 'bag',
                      consumedQuantity: '3.0000',
                      movementId: '88888888-8888-4888-8888-888888888888',
                    },
                  ],
                  createdAt: '2026-12-23T01:00:00.000Z',
                },
                movements: [],
                balances: [],
                idempotentReplay: false,
              },
              201,
            );
          }
          if (url.includes('/inventory/wastages')) {
            return jsonResponse(
              {
                wastage: {
                  id: '66666666-6666-4666-8666-666666666667',
                  wastageNumber: 'WAS-000001',
                  siteId: SITE_A_ID,
                  wastageDate: '2026-12-23',
                  reason: 'DAMAGED',
                  status: 'COMPLETED',
                  idempotencyKey: 'was-test-key',
                  items: [
                    {
                      id: '77777777-7777-4777-8777-777777777778',
                      materialId: MAT_ID,
                      materialCodeSnapshot: 'CEM-53',
                      materialNameSnapshot: 'OPC 53 Cement',
                      unit: 'bag',
                      wastedQuantity: '2.0000',
                      movementId: '88888888-8888-4888-8888-888888888889',
                    },
                  ],
                  createdAt: '2026-12-23T01:00:00.000Z',
                },
                movements: [],
                balances: [],
                idempotentReplay: false,
              },
              201,
            );
          }
          if (url.includes('/inventory/transfers')) {
            return jsonResponse(
              {
                transfer: {
                  id: '66666666-6666-4666-8666-666666666668',
                  transferNumber: 'TRF-000001',
                  materialId: MAT_ID,
                  quantity: '4.0000',
                  unit: 'bag',
                  sourceLocationType: 'SITE',
                  sourceLocationId: SITE_A_ID,
                  destinationLocationType: 'SITE',
                  destinationLocationId: SITE_B_ID,
                  reason: 'Crew reallocation',
                  status: 'COMPLETED',
                  transferOutMovementId: '88888888-8888-4888-8888-888888888890',
                  transferInMovementId: '88888888-8888-4888-8888-888888888891',
                  idempotencyKey: 'trf-1',
                  createdAt: '2026-12-23T01:00:00.000Z',
                },
                transferOutMovement: {
                  id: '88888888-8888-4888-8888-888888888890',
                  materialId: MAT_ID,
                  locationType: 'SITE',
                  locationId: SITE_A_ID,
                  movementType: 'TRANSFER_OUT',
                  direction: 'OUT',
                  quantity: '4.0000',
                  quantityDelta: '-4.0000',
                  unit: 'bag',
                  unitCost: '400.0000',
                  referenceType: 'TRANSFER',
                  referenceId: '66666666-6666-4666-8666-666666666668',
                  reason: 'Crew reallocation',
                  note: '',
                  createdAt: '2026-12-23T01:00:00.000Z',
                },
                transferInMovement: {
                  id: '88888888-8888-4888-8888-888888888891',
                  materialId: MAT_ID,
                  locationType: 'SITE',
                  locationId: SITE_B_ID,
                  movementType: 'TRANSFER_IN',
                  direction: 'IN',
                  quantity: '4.0000',
                  quantityDelta: '4.0000',
                  unit: 'bag',
                  unitCost: '400.0000',
                  referenceType: 'TRANSFER',
                  referenceId: '66666666-6666-4666-8666-666666666668',
                  reason: 'Crew reallocation',
                  note: '',
                  createdAt: '2026-12-23T01:00:00.000Z',
                },
                sourceBalance: {
                  id: '55555555-5555-4555-8555-555555555555',
                  locationType: 'SITE',
                  locationId: SITE_A_ID,
                  materialId: MAT_ID,
                  unit: 'bag',
                  onHandQty: '21.0000',
                  avgUnitCost: '400.0000',
                  version: 2,
                  updatedAt: '2026-12-23T01:00:00.000Z',
                },
                destinationBalance: {
                  id: '55555555-5555-4555-8555-555555555556',
                  locationType: 'SITE',
                  locationId: SITE_B_ID,
                  materialId: MAT_ID,
                  unit: 'bag',
                  onHandQty: '14.0000',
                  avgUnitCost: '400.0000',
                  version: 2,
                  updatedAt: '2026-12-23T01:00:00.000Z',
                },
                idempotentReplay: false,
              },
              201,
            );
          }
        }
        if (url.includes('/auth/me')) {
          return jsonResponse(
            buildMockAuthSession('SITE_SUPERVISOR', {
              assignedSiteIds: [SITE_A_ID, SITE_B_ID],
            }),
          );
        }
        if (url.includes('/sites')) {
          return jsonResponse({
            data: [SITE_A, SITE_B],
            meta: { page: 1, limit: 100, total: 2, totalPages: 1 },
          });
        }
        if (url.includes('/materials')) {
          return jsonResponse({
            data: [MATERIAL],
            meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
          });
        }
        if (url.includes('/inventory/balances')) {
          return jsonResponse({
            data: [
              {
                id: '55555555-5555-4555-8555-555555555555',
                locationType: 'SITE',
                locationId: SITE_A_ID,
                materialId: MAT_ID,
                unit: 'bag',
                onHandQty: '25.0000',
                avgUnitCost: '400.0000',
                version: 1,
                updatedAt: '2026-12-20T00:00:00.000Z',
              },
            ],
            meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
          });
        }
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    const user = userEvent.setup();

    // 1. Consumption modal requires explicit site selection when multiple sites assigned
    const conSuccess = vi.fn();
    const conView = renderWithProviders(
      <RecordConsumptionModal open onClose={vi.fn()} onSuccess={conSuccess} />,
      { withAuth: true },
    );
    await screen.findByRole('option', { name: /SITE-B/i });
    expect((screen.getByLabelText(/Construction Site/i) as HTMLSelectElement).value).toBe('');
    await user.click(screen.getByRole('button', { name: 'Record Consumption' }));
    expect(await screen.findByText('Select an ACTIVE construction site')).toBeInTheDocument();
    expect(submittedBodies).toHaveLength(0);

    await user.selectOptions(screen.getByLabelText(/Construction Site/i), SITE_B_ID);
    await user.selectOptions(screen.getByRole('combobox', { name: /^Material/i }), MAT_ID);
    await user.type(screen.getByPlaceholderText('0.0000'), '3');
    await user.click(screen.getByRole('button', { name: 'Record Consumption' }));
    await waitFor(() => expect(conSuccess).toHaveBeenCalledTimes(1));
    expect(submittedBodies[0]?.body.siteId).toBe(SITE_B_ID);
    conView.unmount();

    // 2. Wastage modal requires explicit site selection when multiple sites assigned
    const wasSuccess = vi.fn();
    const wasView = renderWithProviders(
      <RecordWastageModal open onClose={vi.fn()} onSuccess={wasSuccess} />,
      { withAuth: true },
    );
    await screen.findByRole('option', { name: /SITE-A/i });
    expect((screen.getByLabelText(/Construction Site/i) as HTMLSelectElement).value).toBe('');
    await user.click(screen.getByRole('button', { name: 'Record Wastage' }));
    expect(await screen.findByText('Select an ACTIVE construction site')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Construction Site/i), SITE_A_ID);
    await user.selectOptions(screen.getByRole('combobox', { name: /^Material/i }), MAT_ID);
    await user.type(screen.getByPlaceholderText('0.0000'), '2');
    await user.click(screen.getByRole('button', { name: 'Record Wastage' }));
    await waitFor(() => expect(wasSuccess).toHaveBeenCalledTimes(1));
    expect(submittedBodies[1]?.body.siteId).toBe(SITE_A_ID);
    wasView.unmount();

    // 3. Transfer modal locks types to SITE (no WAREHOUSE option) and submits assigned site-to-site transfer
    const trfSuccess = vi.fn();
    renderWithProviders(<StockTransferFormModal open onClose={vi.fn()} onSuccess={trfSuccess} />, {
      withAuth: true,
    });
    await screen.findByRole('option', { name: /CEM-53/i });
    const srcType = screen.getByLabelText(/Source Type/i) as HTMLSelectElement;
    const dstType = screen.getByLabelText(/Destination Type/i) as HTMLSelectElement;
    expect(srcType.value).toBe('SITE');
    expect(srcType).toBeDisabled();
    expect(dstType.value).toBe('SITE');
    expect(dstType).toBeDisabled();
    expect(screen.queryByRole('option', { name: 'Warehouse' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Material/i), MAT_ID);
    await user.type(screen.getByLabelText(/Quantity/i), '4');
    await user.selectOptions(screen.getByLabelText(/Source Location/i), SITE_A_ID);
    await user.selectOptions(screen.getByLabelText(/Destination Location/i), SITE_B_ID);
    await user.type(screen.getByLabelText(/Transfer Reason/i), 'Crew reallocation');
    await user.click(screen.getByRole('button', { name: 'Complete Transfer' }));

    await waitFor(() => expect(trfSuccess).toHaveBeenCalledTimes(1));
    expect(submittedBodies[2]?.body).toMatchObject({
      sourceLocationType: 'SITE',
      sourceLocationId: SITE_A_ID,
      destinationLocationType: 'SITE',
      destinationLocationId: SITE_B_ID,
    });
  });

  it('prevents warehouse-destination returns for SITE_SUPERVISOR on Returns page and modal', async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes('/auth/me')) {
          return jsonResponse(
            buildMockAuthSession('SITE_SUPERVISOR', { assignedSiteIds: [SITE_A_ID] }),
          );
        }
        if (url.includes('/system/store-status')) return jsonResponse(STORE_STATUS);
        if (url.includes('/sites')) {
          return jsonResponse({
            data: [SITE_A],
            meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
          });
        }
        if (url.includes('/materials')) {
          return jsonResponse({
            data: [MATERIAL],
            meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
          });
        }
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    const view = renderWithProviders(<AppRoutes />, { initialEntries: ['/inventory/returns'] });
    expect(
      await screen.findByText(/Recording a new return to a warehouse requires warehouse access/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record Return' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Filter by warehouse')).not.toBeInTheDocument();
    expect(requestedUrls.some((u) => u.includes('/api/v1/warehouses'))).toBe(false);
    view.unmount();

    // Direct modal render also blocks submission when user lacks warehouse permission
    renderWithProviders(<RecordReturnModal open onClose={vi.fn()} onSuccess={vi.fn()} />, {
      withAuth: true,
    });
    expect(
      await screen.findByText(/Your role does not have permission to access warehouses/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record Return' })).toBeDisabled();
  });

  it('displays understandable guidance for 403 SITE_SCOPE_RESTRICTED responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) {
          return jsonResponse(
            buildMockAuthSession('SITE_SUPERVISOR', { assignedSiteIds: [SITE_A_ID] }),
          );
        }
        if (url.includes('/system/store-status')) return jsonResponse(STORE_STATUS);
        if (url.includes('/inventory/consumptions')) {
          return jsonResponse(
            {
              error: {
                code: 'SITE_SCOPE_RESTRICTED',
                message: 'Access to construction site data is restricted to assigned sites.',
              },
            },
            403,
          );
        }
        if (url.includes('/sites')) {
          return jsonResponse({
            data: [SITE_A],
            meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
          });
        }
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    renderWithProviders(<AppRoutes />, { initialEntries: ['/inventory/consumption'] });
    expect(
      await screen.findByText(
        /Access to construction site data is restricted to assigned sites.*Contact an administrator/i,
      ),
    ).toBeInTheDocument();
  });

  it('preserves WAREHOUSE_MANAGER warehouse-only navigation and hides site-only pages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) {
          return jsonResponse(buildMockAuthSession('WAREHOUSE_MANAGER'));
        }
        if (url.includes('/system/store-status')) return jsonResponse(STORE_STATUS);
        return jsonResponse(EMPTY_PAGE);
      }),
    );

    renderWithProviders(<AppRoutes />, { initialEntries: ['/warehouses'] });
    expect(await screen.findByRole('link', { name: 'Warehouses' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Stock In' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Stock Out' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reports' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Sites' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Material Consumption' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Material Returns' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Material Wastage' })).not.toBeInTheDocument();
  });
});
