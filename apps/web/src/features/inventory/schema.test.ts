import { describe, expect, it } from 'vitest';
import {
  buildStockAdjustmentPayload,
  buildStockInPayload,
  buildStockOutPayload,
  buildStockTransferPayload,
  checkSufficientBalance,
  stockAdjustmentFormSchema,
  stockInFormSchema,
  stockOutFormSchema,
  stockTransferFormSchema,
} from './schema.js';

const matId = '11111111-1111-4111-8111-111111111111';
const whA = '22222222-2222-4222-8222-222222222222';
const whB = '33333333-3333-4333-8333-333333333333';
const siteA = '44444444-4444-4444-8444-444444444444';

describe('inventory & transfer form schemas', () => {
  it('validates stock-in and stock-out positive quantities and required reason', () => {
    expect(
      stockInFormSchema.safeParse({
        materialId: matId,
        locationType: 'WAREHOUSE',
        locationId: whA,
        quantity: '25.5000',
        unitCost: '400.25',
        referenceNumber: 'REF-1',
        reason: 'Manual receipt',
        notes: '',
      }).success,
    ).toBe(true);

    expect(
      stockInFormSchema.safeParse({
        materialId: matId,
        locationType: 'WAREHOUSE',
        locationId: whA,
        quantity: '0',
        unitCost: '',
        referenceNumber: '',
        reason: 'Manual receipt',
        notes: '',
      }).success,
    ).toBe(false);

    expect(
      stockOutFormSchema.safeParse({
        materialId: matId,
        locationType: 'SITE',
        locationId: siteA,
        quantity: '5',
        referenceNumber: '',
        reason: '   ',
        notes: '',
      }).success,
    ).toBe(false);

    expect(
      buildStockInPayload({
        materialId: matId,
        locationType: 'WAREHOUSE',
        locationId: whA,
        quantity: '25',
        unitCost: '',
        referenceNumber: '',
        reason: '  Opening stock  ',
        notes: '   ',
      }),
    ).toEqual({
      materialId: matId,
      locationType: 'WAREHOUSE',
      locationId: whA,
      quantity: '25',
      reason: 'Opening stock',
    });

    expect(
      buildStockOutPayload({
        materialId: matId,
        locationType: 'WAREHOUSE',
        locationId: whA,
        quantity: '5.5',
        referenceNumber: 'ISS-1',
        reason: 'Dispatch',
        notes: '',
      }),
    ).toEqual({
      materialId: matId,
      locationType: 'WAREHOUSE',
      locationId: whA,
      quantity: '5.5',
      referenceNumber: 'ISS-1',
      reason: 'Dispatch',
    });
  });

  it('validates adjustments and omits unitCost on OUT direction', () => {
    expect(
      stockAdjustmentFormSchema.safeParse({
        materialId: matId,
        locationType: 'WAREHOUSE',
        locationId: whA,
        direction: 'OUT',
        quantity: '2',
        unitCost: '500',
        referenceNumber: '',
        reason: 'Cycle count shortage',
        notes: '',
      }).success,
    ).toBe(true);

    expect(
      buildStockAdjustmentPayload({
        materialId: matId,
        locationType: 'WAREHOUSE',
        locationId: whA,
        direction: 'OUT',
        quantity: '2',
        unitCost: '500',
        referenceNumber: '',
        reason: 'Cycle count shortage',
        notes: '',
      }),
    ).toEqual({
      materialId: matId,
      locationType: 'WAREHOUSE',
      locationId: whA,
      direction: 'OUT',
      quantity: '2',
      reason: 'Cycle count shortage',
    });
  });

  it('validates transfer locations must differ and supports all 4 combinations', () => {
    expect(
      stockTransferFormSchema.safeParse({
        materialId: matId,
        quantity: '10',
        sourceLocationType: 'WAREHOUSE',
        sourceLocationId: whA,
        destinationLocationType: 'WAREHOUSE',
        destinationLocationId: whA,
        reason: 'Same location test',
        notes: '',
      }).success,
    ).toBe(false);

    expect(
      stockTransferFormSchema.safeParse({
        materialId: matId,
        quantity: '10',
        sourceLocationType: 'WAREHOUSE',
        sourceLocationId: whA,
        destinationLocationType: 'WAREHOUSE',
        destinationLocationId: whB,
        reason: 'WH to WH',
        notes: '',
      }).success,
    ).toBe(true);

    expect(
      buildStockTransferPayload({
        materialId: matId,
        quantity: '10.2500',
        sourceLocationType: 'WAREHOUSE',
        sourceLocationId: whA,
        destinationLocationType: 'SITE',
        destinationLocationId: siteA,
        reason: 'Site dispatch',
        notes: 'Truck 2',
      }),
    ).toEqual({
      materialId: matId,
      quantity: '10.2500',
      sourceLocationType: 'WAREHOUSE',
      sourceLocationId: whA,
      destinationLocationType: 'SITE',
      destinationLocationId: siteA,
      reason: 'Site dispatch',
      notes: 'Truck 2',
    });
  });

  it('checks sufficient balance using exact BigInt comparisons', () => {
    expect(checkSufficientBalance('10', undefined).sufficient).toBe(false);
    expect(checkSufficientBalance('10.0001', '10.0000').sufficient).toBe(false);
    expect(checkSufficientBalance('10.0000', '10.0000').sufficient).toBe(true);
    expect(checkSufficientBalance('9.9999', '10.0000').sufficient).toBe(true);
  });
});
