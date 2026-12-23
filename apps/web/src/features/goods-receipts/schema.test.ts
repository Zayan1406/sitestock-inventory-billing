import { describe, expect, it } from 'vitest';
import type { PurchaseOrderItemDto } from '@inventory/shared';
import {
  buildGoodsReceiptPayload,
  resolveSubmissionIdempotencyKey,
  validateGoodsReceiptDraft,
} from './schema.js';

const poItems: PurchaseOrderItemDto[] = [
  {
    id: '66666666-6666-4666-8666-666666666666',
    materialId: '33333333-3333-4333-8333-333333333333',
    materialCodeSnapshot: 'CEM-OPC-53',
    materialNameSnapshot: 'OPC 53 Cement',
    unit: 'bag',
    orderedQuantity: '100.0000',
    receivedQuantity: '40.0000',
    remainingQuantity: '60.0000',
    unitCost: '400.0000',
    lineTotal: '40000.00',
  },
];

describe('goods receipt validation & idempotency retry logic', () => {
  it('rejects empty receipts, zero/negative quantities, and over-receiving', () => {
    const empty = validateGoodsReceiptDraft({
      purchaseOrderId: '55555555-5555-4555-8555-555555555555',
      receivedDate: '2026-12-20',
      deliveryNoteNumber: '',
      notes: '',
      poItems,
      quantitiesByPoItemId: {},
    });
    expect(empty.valid).toBe(false);
    expect(empty.headerErrors.items).toBeTruthy();

    const zero = validateGoodsReceiptDraft({
      purchaseOrderId: '55555555-5555-4555-8555-555555555555',
      receivedDate: '2026-12-20',
      deliveryNoteNumber: '',
      notes: '',
      poItems,
      quantitiesByPoItemId: { [poItems[0]!.id]: '0' },
    });
    expect(zero.valid).toBe(false);
    expect(zero.lineErrors[poItems[0]!.id]).toContain('greater than zero');

    const over = validateGoodsReceiptDraft({
      purchaseOrderId: '55555555-5555-4555-8555-555555555555',
      receivedDate: '2026-12-20',
      deliveryNoteNumber: '',
      notes: '',
      poItems,
      quantitiesByPoItemId: { [poItems[0]!.id]: '60.0001' },
    });
    expect(over.valid).toBe(false);
    expect(over.lineErrors[poItems[0]!.id]).toContain('remaining quantity');

    const valid = validateGoodsReceiptDraft({
      purchaseOrderId: '55555555-5555-4555-8555-555555555555',
      receivedDate: '2026-12-20',
      deliveryNoteNumber: 'DN-100',
      notes: 'Truck 1',
      poItems,
      quantitiesByPoItemId: { [poItems[0]!.id]: '60.0000' },
    });
    expect(valid.valid).toBe(true);
    expect(
      buildGoodsReceiptPayload({
        purchaseOrderId: '55555555-5555-4555-8555-555555555555',
        receivedDate: '2026-12-20',
        deliveryNoteNumber: 'DN-100',
        notes: 'Truck 1',
        selectedItems: valid.selectedItems,
      }),
    ).toEqual({
      purchaseOrderId: '55555555-5555-4555-8555-555555555555',
      receivedDate: '2026-12-20',
      deliveryNoteNumber: 'DN-100',
      notes: 'Truck 1',
      items: [
        {
          purchaseOrderItemId: poItems[0]!.id,
          unit: 'bag',
          receivedQuantity: '60.0000',
        },
      ],
    });
  });

  it('reuses Idempotency-Key for identical retries and rotates key when payload changes', () => {
    let counter = 0;
    const nextKey = () => `grn-key-${++counter}`;

    const payloadA = { purchaseOrderId: 'po-1', items: [{ qty: '10' }] };
    const payloadB = { purchaseOrderId: 'po-1', items: [{ qty: '15' }] };

    const first = resolveSubmissionIdempotencyKey(null, payloadA, 'grn', nextKey);
    const retrySame = resolveSubmissionIdempotencyKey(first, payloadA, 'grn', nextKey);
    const edited = resolveSubmissionIdempotencyKey(retrySame, payloadB, 'grn', nextKey);

    expect(first.key).toBe('grn-key-1');
    expect(retrySame.key).toBe('grn-key-1');
    expect(edited.key).toBe('grn-key-2');
  });
});
