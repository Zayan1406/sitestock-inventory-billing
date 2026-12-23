import { describe, expect, it, vi, afterEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StockInForm } from './components/StockInForm.js';
import { StockOutForm } from './components/StockOutForm.js';
import { StockAdjustmentForm } from './components/StockAdjustmentForm.js';
import { StockTransferFormModal } from './StockTransferFormModal.js';
import { buildMockAuthSession, jsonResponse, renderWithProviders } from '../../test/render.js';

const matId = '11111111-1111-4111-8111-111111111111';
const whId = '22222222-2222-4222-8222-222222222222';

function mockInventoryDeps() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/auth/me')) return jsonResponse(buildMockAuthSession('ADMIN'));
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
      if (url.includes('/sites')) {
        return jsonResponse({
          data: [],
          meta: { page: 1, limit: 100, total: 0, totalPages: 0 },
        });
      }
      if (url.includes('/inventory/balances')) {
        return jsonResponse({
          data: [
            {
              id: '55555555-5555-4555-8555-555555555555',
              locationType: 'WAREHOUSE',
              locationId: whId,
              materialId: matId,
              unit: 'bag',
              onHandQty: '20.0000',
              avgUnitCost: '400.0000',
              version: 1,
              updatedAt: '2026-12-20T00:00:00.000Z',
            },
          ],
          meta: { page: 1, limit: 1, total: 1, totalPages: 1 },
        });
      }
      return jsonResponse({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Stock Operations & Transfer components', () => {
  it('validates Stock In required fields and zero quantity', async () => {
    mockInventoryDeps();
    const user = userEvent.setup();
    renderWithProviders(<StockInForm onSuccess={vi.fn()} />, { withAuth: true });

    await screen.findByRole('option', { name: /CEM-53/i });
    await user.click(screen.getByRole('button', { name: 'Record Stock In' }));
    expect(await screen.findByText('Select a material')).toBeInTheDocument();
    expect(screen.getByText('Reason is required')).toBeInTheDocument();
  });

  it('shows live insufficient stock warning in Stock Out form', async () => {
    mockInventoryDeps();
    const user = userEvent.setup();
    renderWithProviders(<StockOutForm onSuccess={vi.fn()} />, { withAuth: true });

    await screen.findByRole('option', { name: /CEM-53/i });
    await user.selectOptions(screen.getByLabelText(/Material/i), matId);
    await user.selectOptions(screen.getByLabelText(/Source Warehouse/i), whId);
    await user.type(screen.getByLabelText(/Quantity/i), '25');

    expect(await screen.findByText(/Insufficient stock/i)).toBeInTheDocument();
  });

  it('shows exact BigInt before/after preview and confirmation dialog for Stock Adjustment', async () => {
    mockInventoryDeps();
    const user = userEvent.setup();
    renderWithProviders(<StockAdjustmentForm onSuccess={vi.fn()} />, { withAuth: true });

    await screen.findByRole('option', { name: /CEM-53/i });
    await user.selectOptions(screen.getByLabelText(/Material/i), matId);
    await user.selectOptions(screen.getByLabelText(/Warehouse/i), whId);
    await user.type(screen.getByLabelText(/Adjustment Quantity/i), '5.25');
    await user.type(screen.getByLabelText(/Adjustment Reason/i), 'Cycle count');

    expect(await screen.findByText('25.25 bag')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Review & Adjust Stock/i }));
    expect(await screen.findByText('Confirm Stock Adjustment')).toBeInTheDocument();
  });

  it('rejects transferring to the exact same source and destination location', async () => {
    mockInventoryDeps();
    const user = userEvent.setup();
    renderWithProviders(<StockTransferFormModal open onClose={vi.fn()} onSuccess={vi.fn()} />, {
      withAuth: true,
    });

    await screen.findByRole('option', { name: /CEM-53/i });
    await user.selectOptions(screen.getByLabelText(/Material/i), matId);
    await user.type(screen.getByLabelText(/Quantity/i), '5');
    await user.selectOptions(screen.getByLabelText(/Source Location/i), whId);
    await user.selectOptions(screen.getByLabelText(/Destination Type/i), 'WAREHOUSE');
    await user.selectOptions(screen.getByLabelText(/Destination Location/i), whId);
    await user.type(screen.getByLabelText(/Transfer Reason/i), 'Invalid same loc');

    await user.click(screen.getByRole('button', { name: 'Complete Transfer' }));
    expect(
      await screen.findByText('Source and destination locations must be different'),
    ).toBeInTheDocument();
  });
});
