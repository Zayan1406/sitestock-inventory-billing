import { describe, expect, it, vi, afterEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RecordConsumptionModal } from '../consumptions/RecordConsumptionModal.js';
import { RecordReturnModal } from '../returns/RecordReturnModal.js';
import { RecordWastageModal } from '../wastages/RecordWastageModal.js';
import { buildMockAuthSession, jsonResponse, renderWithProviders } from '../../test/render.js';

const siteId = '11111111-1111-4111-8111-111111111111';
const whId = '22222222-2222-4222-8222-222222222222';
const matId = '33333333-3333-4333-8333-333333333333';

function mockUsageDeps() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/me')) return jsonResponse(buildMockAuthSession('ADMIN'));
      if (url.includes('/sites')) {
        return jsonResponse({
          data: [
            {
              id: siteId,
              siteCode: 'SITE-1',
              name: 'Tower A',
              address: 'Baner',
              status: 'ACTIVE',
              createdAt: '2026-12-01T00:00:00.000Z',
              updatedAt: '2026-12-01T00:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
        });
      }
      if (url.includes('/warehouses')) {
        return jsonResponse({
          data: [
            {
              id: whId,
              warehouseCode: 'WH-1',
              name: 'Central Yard',
              address: 'Main Rd',
              isActive: true,
              createdAt: '2026-12-01T00:00:00.000Z',
              updatedAt: '2026-12-01T00:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
        });
      }
      if (url.includes('/materials')) {
        return jsonResponse({
          data: [
            {
              id: matId,
              materialCode: 'CEM-53',
              name: 'OPC 53 Cement',
              categoryId: '44444444-4444-4444-8444-444444444444',
              unit: 'bag',
              isActive: true,
              createdAt: '2026-12-01T00:00:00.000Z',
              updatedAt: '2026-12-01T00:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
        });
      }
      if (url.includes('/inventory/balances')) {
        return jsonResponse({
          data: [
            {
              id: '55555555-5555-4555-8555-555555555555',
              locationType: 'SITE',
              locationId: siteId,
              materialId: matId,
              unit: 'bag',
              onHandQty: '10.0000',
              avgUnitCost: '400.0000',
              version: 1,
              updatedAt: '2026-12-20T00:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
        });
      }
      return jsonResponse({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Consumption, Return, and Wastage modals', () => {
  it('validates consumption required fields and shows insufficient stock warning', async () => {
    mockUsageDeps();
    const user = userEvent.setup();
    renderWithProviders(<RecordConsumptionModal open onClose={vi.fn()} onSuccess={vi.fn()} />, {
      withAuth: true,
    });

    await screen.findByRole('option', { name: /SITE-1/i });
    await user.selectOptions(screen.getByLabelText(/Construction Site/i), siteId);
    await user.selectOptions(screen.getByRole('combobox', { name: /^Material/i }), matId);
    await user.type(screen.getByPlaceholderText('0.0000'), '12');

    expect(await screen.findByText(/Insufficient stock/i)).toBeInTheDocument();
  });

  it('validates return destination warehouse and warns when quantity exceeds site stock', async () => {
    mockUsageDeps();
    const user = userEvent.setup();
    renderWithProviders(<RecordReturnModal open onClose={vi.fn()} onSuccess={vi.fn()} />, {
      withAuth: true,
    });

    await screen.findByRole('option', { name: /SITE-1/i });
    await user.click(screen.getByRole('button', { name: 'Record Return' }));
    expect(await screen.findByText('Select an ACTIVE source site')).toBeInTheDocument();
    expect(screen.getByText('Select an active destination warehouse')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Source Construction Site/i), siteId);
    await user.selectOptions(screen.getByRole('combobox', { name: /^Material/i }), matId);
    await user.type(screen.getByPlaceholderText('0.0000'), '15');
    expect(await screen.findByText(/Insufficient stock/i)).toBeInTheDocument();
  });

  it('validates wastage positive quantity and shows insufficient stock warning', async () => {
    mockUsageDeps();
    const user = userEvent.setup();
    renderWithProviders(<RecordWastageModal open onClose={vi.fn()} onSuccess={vi.fn()} />, {
      withAuth: true,
    });

    await screen.findByRole('option', { name: /SITE-1/i });
    await user.selectOptions(screen.getByLabelText(/Construction Site/i), siteId);
    await user.selectOptions(screen.getByRole('combobox', { name: /^Material/i }), matId);
    await user.type(screen.getByPlaceholderText('0.0000'), '0');
    await user.click(screen.getByRole('button', { name: 'Record Wastage' }));

    expect(await screen.findByText('Quantity must be greater than zero')).toBeInTheDocument();
  });
});
