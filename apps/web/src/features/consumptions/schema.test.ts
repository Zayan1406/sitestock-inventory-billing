import { describe, expect, it } from 'vitest';
import { buildConsumptionPayload, consumptionFormSchema } from './schema.js';

const siteId = '11111111-1111-4111-8111-111111111111';
const matA = '22222222-2222-4222-8222-222222222222';
const matB = '33333333-3333-4333-8333-333333333333';

describe('consumptionFormSchema & payload builder', () => {
  it('validates required site, unique materials, and positive decimal quantities', () => {
    expect(
      consumptionFormSchema.safeParse({
        siteId,
        consumptionDate: '2026-12-20',
        workDescription: 'Slab pour',
        referenceNumber: 'LOG-1',
        notes: '',
        items: [{ materialId: matA, unit: 'bag', consumedQuantity: '15.5000', reason: '' }],
      }).success,
    ).toBe(true);

    // Duplicate material
    expect(
      consumptionFormSchema.safeParse({
        siteId,
        consumptionDate: '2026-12-20',
        workDescription: '',
        referenceNumber: '',
        notes: '',
        items: [
          { materialId: matA, unit: 'bag', consumedQuantity: '5', reason: '' },
          { materialId: matA, unit: 'bag', consumedQuantity: '3', reason: '' },
        ],
      }).success,
    ).toBe(false);

    // Zero quantity
    expect(
      consumptionFormSchema.safeParse({
        siteId,
        consumptionDate: '2026-12-20',
        workDescription: '',
        referenceNumber: '',
        notes: '',
        items: [{ materialId: matB, unit: 'kg', consumedQuantity: '0', reason: '' }],
      }).success,
    ).toBe(false);
  });

  it('omits optional blank fields in payload', () => {
    expect(
      buildConsumptionPayload({
        siteId,
        consumptionDate: '2026-12-20',
        workDescription: '  ',
        referenceNumber: '',
        notes: '',
        items: [{ materialId: matA, unit: 'bag', consumedQuantity: '10', reason: '  ' }],
      }),
    ).toEqual({
      siteId,
      consumptionDate: '2026-12-20',
      items: [{ materialId: matA, unit: 'bag', consumedQuantity: '10' }],
    });
  });
});
