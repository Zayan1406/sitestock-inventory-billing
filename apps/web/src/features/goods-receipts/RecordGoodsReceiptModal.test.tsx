import { describe, expect, it, vi, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RecordGoodsReceiptModal } from './RecordGoodsReceiptModal.js';
import { buildMockAuthSession, jsonResponse, renderWithProviders } from '../../test/render.js';

const poId = '55555555-5555-4555-8555-555555555555';
const poItemId = '66666666-6666-4666-8666-666666666666';
const supplierId = '11111111-1111-4111-8111-111111111111';
const warehouseId = '22222222-2222-4222-8222-222222222222';
const materialId = '33333333-3333-4333-8333-333333333333';

const mockPo = {
  id: poId,
  poNumber: 'PO-000010',
  supplierId,
  destinationLocationType: 'WAREHOUSE',
  destinationLocationId: warehouseId,
  orderDate: '2026-12-10',
  status: 'ORDERED',
  currencyCode: 'INR',
  items: [
    {
      id: poItemId,
      materialId,
      materialCodeSnapshot: 'CEM-53',
      materialNameSnapshot: 'OPC 53 Cement',
      unit: 'bag',
      orderedQuantity: '100.0000',
      receivedQuantity: '40.0000',
      remainingQuantity: '60.0000',
      unitCost: '400.0000',
      lineTotal: '40000.00',
    },
  ],
  subtotal: '40000.00',
  createdAt: '2026-12-10T00:00:00.000Z',
  updatedAt: '2026-12-10T00:00:00.000Z',
  receiptHistory: [],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('RecordGoodsReceiptModal', () => {
  it('blocks over-receiving, moves to review step, and sends Idempotency-Key header on POST', async () => {
    let sentIdempotencyKey: string | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === 'POST' && url.includes('/goods-receipts')) {
          sentIdempotencyKey = new Headers(init.headers).get('Idempotency-Key');
          return jsonResponse(
            {
              goodsReceipt: {
                id: '77777777-7777-4777-8777-777777777777',
                grnNumber: 'GRN-000001',
                purchaseOrderId: poId,
                supplierId,
                destinationLocationType: 'WAREHOUSE',
                destinationLocationId: warehouseId,
                receivedDate: '2026-12-22',
                status: 'COMPLETED',
                idempotencyKey: sentIdempotencyKey ?? 'grn-test',
                items: [
                  {
                    id: '88888888-8888-4888-8888-888888888888',
                    purchaseOrderItemId: poItemId,
                    materialId,
                    materialCodeSnapshot: 'CEM-53',
                    materialNameSnapshot: 'OPC 53 Cement',
                    unit: 'bag',
                    receivedQuantity: '25.0000',
                    unitCostSnapshot: '400.0000',
                  },
                ],
                createdAt: '2026-12-22T00:00:00.000Z',
              },
              purchaseOrder: { ...mockPo, status: 'PARTIALLY_RECEIVED' },
              balances: [],
              movements: [],
              idempotentReplay: false,
            },
            201,
          );
        }
        if (url.includes('/auth/me')) return jsonResponse(buildMockAuthSession('ADMIN'));
        if (url.includes(`/purchase-orders/${poId}`)) return jsonResponse(mockPo);
        if (url.includes('/purchase-orders')) {
          return jsonResponse({
            data: url.includes('status=ORDERED') ? [mockPo] : [],
            meta: {
              page: 1,
              limit: 100,
              total: url.includes('status=ORDERED') ? 1 : 0,
              totalPages: url.includes('status=ORDERED') ? 1 : 0,
            },
          });
        }
        return jsonResponse({ data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 0 } });
      }),
    );

    const onSuccess = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <RecordGoodsReceiptModal
        open
        initialPurchaseOrderId={poId}
        onClose={vi.fn()}
        onSuccess={onSuccess}
      />,
      { withAuth: true },
    );

    const qtyInput = await screen.findByLabelText(/Receive quantity for OPC 53 Cement/i);
    await user.type(qtyInput, '61');
    await user.click(screen.getByRole('button', { name: 'Review Receipt' }));
    expect(await screen.findByText(/Cannot exceed remaining quantity/i)).toBeInTheDocument();

    await user.clear(qtyInput);
    await user.type(qtyInput, '25');
    await user.click(screen.getByRole('button', { name: 'Review Receipt' }));
    expect(await screen.findByText('Review Goods Receipt (GRN)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirm & Post GRN' }));
    await waitFor(() => {
      expect(sentIdempotencyKey).toMatch(/^grn-/);
      expect(onSuccess).toHaveBeenCalledWith(expect.stringContaining('GRN-000001'));
    });
  });
});
