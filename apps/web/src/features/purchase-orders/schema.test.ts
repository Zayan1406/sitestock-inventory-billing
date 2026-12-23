import { describe, expect, it } from 'vitest';
import type { PurchaseOrderDto } from '@inventory/shared';
import {
  buildCreatePurchaseOrderPayload,
  buildUpdatePurchaseOrderPayload,
  canCancelPurchaseOrder,
  canEditPurchaseOrder,
  canOrderPurchaseOrder,
  canReceiveAgainstPurchaseOrder,
  getPurchaseOrderFormDefaults,
  purchaseOrderFormSchema,
} from './schema.js';

const supplierId = '11111111-1111-4111-8111-111111111111';
const warehouseId = '22222222-2222-4222-8222-222222222222';
const matA = '33333333-3333-4333-8333-333333333333';
const matB = '44444444-4444-4444-8444-444444444444';

const samplePo: PurchaseOrderDto = {
  id: '55555555-5555-4555-8555-555555555555',
  poNumber: 'PO-000001',
  supplierId,
  destinationLocationType: 'WAREHOUSE',
  destinationLocationId: warehouseId,
  orderDate: '2026-12-10',
  expectedDeliveryDate: '2026-12-20',
  status: 'DRAFT',
  currencyCode: 'INR',
  notes: 'Urgent',
  items: [
    {
      id: '66666666-6666-4666-8666-666666666666',
      materialId: matA,
      materialCodeSnapshot: 'CEM-OPC-53',
      materialNameSnapshot: 'OPC 53 Cement',
      unit: 'bag',
      orderedQuantity: '100.0000',
      receivedQuantity: '0.0000',
      remainingQuantity: '100.0000',
      unitCost: '400.0000',
      lineTotal: '40000.00',
    },
  ],
  subtotal: '40000.00',
  createdAt: '2026-12-10T10:00:00.000Z',
  updatedAt: '2026-12-10T10:00:00.000Z',
};

describe('purchaseOrderFormSchema & lifecycle rules', () => {
  it('enforces PO status-based action guards accurately', () => {
    expect(canEditPurchaseOrder('DRAFT')).toBe(true);
    expect(canEditPurchaseOrder('ORDERED')).toBe(false);
    expect(canEditPurchaseOrder('PARTIALLY_RECEIVED')).toBe(false);
    expect(canEditPurchaseOrder('RECEIVED')).toBe(false);
    expect(canEditPurchaseOrder('CANCELLED')).toBe(false);

    expect(canOrderPurchaseOrder('DRAFT')).toBe(true);
    expect(canOrderPurchaseOrder('ORDERED')).toBe(false);

    expect(canCancelPurchaseOrder('DRAFT', 0)).toBe(true);
    expect(canCancelPurchaseOrder('ORDERED', 0)).toBe(true);
    expect(canCancelPurchaseOrder('ORDERED', 1)).toBe(false);
    expect(canCancelPurchaseOrder('PARTIALLY_RECEIVED', 0)).toBe(false);
    expect(canCancelPurchaseOrder('RECEIVED', 0)).toBe(false);
    expect(canCancelPurchaseOrder('CANCELLED', 0)).toBe(false);

    expect(canReceiveAgainstPurchaseOrder('DRAFT')).toBe(false);
    expect(canReceiveAgainstPurchaseOrder('ORDERED')).toBe(true);
    expect(canReceiveAgainstPurchaseOrder('PARTIALLY_RECEIVED')).toBe(true);
    expect(canReceiveAgainstPurchaseOrder('RECEIVED')).toBe(false);
    expect(canReceiveAgainstPurchaseOrder('CANCELLED')).toBe(false);
  });

  it('validates positive quantities, non-negative costs, unique materials, and delivery dates', () => {
    const base = getPurchaseOrderFormDefaults(samplePo);
    expect(purchaseOrderFormSchema.safeParse(base).success).toBe(true);

    // Duplicate material
    expect(
      purchaseOrderFormSchema.safeParse({
        ...base,
        items: [
          ...base.items,
          { materialId: matA, unit: 'bag', orderedQuantity: '5', unitCost: '100' },
        ],
      }).success,
    ).toBe(false);

    // Zero quantity
    expect(
      purchaseOrderFormSchema.safeParse({
        ...base,
        items: [{ materialId: matA, unit: 'bag', orderedQuantity: '0', unitCost: '100' }],
      }).success,
    ).toBe(false);

    // Negative unit cost
    expect(
      purchaseOrderFormSchema.safeParse({
        ...base,
        items: [{ materialId: matA, unit: 'bag', orderedQuantity: '5', unitCost: '-1' }],
      }).success,
    ).toBe(false);

    // Invalid date range
    expect(
      purchaseOrderFormSchema.safeParse({
        ...base,
        expectedDeliveryDate: '2026-12-01',
      }).success,
    ).toBe(false);

    // Multi-item valid
    expect(
      purchaseOrderFormSchema.safeParse({
        ...base,
        items: [
          ...base.items,
          { materialId: matB, unit: 'metric_tonne', orderedQuantity: '2.5', unitCost: '62000.00' },
        ],
      }).success,
    ).toBe(true);
  });

  it('builds create and update payloads cleanly', () => {
    const created = buildCreatePurchaseOrderPayload({
      supplierId,
      destinationLocationType: 'WAREHOUSE',
      destinationLocationId: warehouseId,
      orderDate: '2026-12-10',
      expectedDeliveryDate: '',
      currencyCode: 'INR',
      notes: '   ',
      items: [{ materialId: matA, unit: 'bag', orderedQuantity: '10', unitCost: '400' }],
    });
    expect(created).toEqual({
      supplierId,
      destinationLocationType: 'WAREHOUSE',
      destinationLocationId: warehouseId,
      orderDate: '2026-12-10',
      currencyCode: 'INR',
      items: [{ materialId: matA, unit: 'bag', orderedQuantity: '10', unitCost: '400' }],
    });

    const updated = buildUpdatePurchaseOrderPayload(
      {
        ...getPurchaseOrderFormDefaults(samplePo),
        expectedDeliveryDate: '',
        notes: 'Updated note',
      },
      samplePo,
    );
    expect(updated.expectedDeliveryDate).toBeUndefined();
    expect(updated.notes).toBe('Updated note');
    expect(updated.items).toHaveLength(1);
  });
});
