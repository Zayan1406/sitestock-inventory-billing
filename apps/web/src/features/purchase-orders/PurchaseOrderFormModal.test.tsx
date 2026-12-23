import { describe, expect, it, vi, afterEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PurchaseOrderFormModal } from './PurchaseOrderFormModal.js';
import { buildMockAuthSession, jsonResponse, renderWithProviders } from '../../test/render.js';

const supplierId = '11111111-1111-4111-8111-111111111111';
const warehouseId = '22222222-2222-4222-8222-222222222222';
const materialId = '33333333-3333-4333-8333-333333333333';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PurchaseOrderFormModal', () => {
  it('validates header & duplicate lines and calculates exact BigInt subtotal preview', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/auth/me')) return jsonResponse(buildMockAuthSession('ADMIN'));
        if (url.includes('/suppliers')) {
          return jsonResponse({
            data: [
              {
                id: supplierId,
                supplierCode: 'SUP-1',
                name: 'Apex Supplies',
                phone: '9876543210',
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
                id: warehouseId,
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
        return jsonResponse({
          data: [
            {
              id: materialId,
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
      }),
    );

    const user = userEvent.setup();
    renderWithProviders(<PurchaseOrderFormModal open onClose={vi.fn()} onSuccess={vi.fn()} />, {
      withAuth: true,
    });

    await screen.findByRole('option', { name: /SUP-1/i });

    // Submit empty
    await user.click(screen.getByRole('button', { name: 'Create Draft PO' }));
    expect(await screen.findByText('Select a supplier')).toBeInTheDocument();

    // Select supplier, warehouse, material, qty, cost -> verify BigInt preview
    await user.selectOptions(screen.getByLabelText(/Supplier/i), supplierId);
    await user.selectOptions(screen.getByLabelText(/Destination Warehouse/i), warehouseId);
    await user.selectOptions(screen.getByLabelText(/Material/i), materialId);
    await user.type(screen.getByPlaceholderText('0.0000'), '3');
    await user.type(screen.getByPlaceholderText('0.00'), '100.335');

    expect(screen.getAllByText('₹301.01').length).toBeGreaterThanOrEqual(1);

    // Add duplicate line
    await user.click(screen.getByRole('button', { name: 'Add Line' }));
    const materialSelects = screen.getAllByLabelText(/Material/i);
    expect(materialSelects).toHaveLength(2);
    await user.selectOptions(materialSelects[1]!, materialId);
    const qtyInputs = screen.getAllByPlaceholderText('0.0000');
    const costInputs = screen.getAllByPlaceholderText('0.00');
    await user.type(qtyInputs[1]!, '1');
    await user.type(costInputs[1]!, '100');

    await user.click(screen.getByRole('button', { name: 'Create Draft PO' }));
    expect(
      await screen.findByText('Each material can only appear once in a purchase order'),
    ).toBeInTheDocument();
  });
});
