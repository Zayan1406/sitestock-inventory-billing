import { describe, expect, it } from 'vitest';
import { buildReturnPayload, returnFormSchema } from './schema.js';

const siteId = '11111111-1111-4111-8111-111111111111';
const whId = '22222222-2222-4222-8222-222222222222';
const matA = '33333333-3333-4333-8333-333333333333';

describe('returnFormSchema & payload builder', () => {
  it('validates site, warehouse, reason, unique materials, and positive quantity', () => {
    expect(
      returnFormSchema.safeParse({
        sourceSiteId: siteId,
        destinationWarehouseId: whId,
        returnDate: '2026-12-20',
        reason: 'EXCESS_MATERIAL',
        notes: 'Leftover',
        items: [{ materialId: matA, unit: 'bag', returnedQuantity: '8.0000' }],
      }).success,
    ).toBe(true);

    expect(
      returnFormSchema.safeParse({
        sourceSiteId: siteId,
        destinationWarehouseId: whId,
        returnDate: '2026-12-20',
        reason: 'INVALID_REASON',
        notes: '',
        items: [{ materialId: matA, unit: 'bag', returnedQuantity: '8' }],
      }).success,
    ).toBe(false);

    expect(
      returnFormSchema.safeParse({
        sourceSiteId: siteId,
        destinationWarehouseId: whId,
        returnDate: '2026-12-20',
        reason: 'UNUSED_MATERIAL',
        notes: '',
        items: [{ materialId: matA, unit: 'bag', returnedQuantity: '-2' }],
      }).success,
    ).toBe(false);
  });

  it('builds clean return payload omitting blank notes', () => {
    expect(
      buildReturnPayload({
        sourceSiteId: siteId,
        destinationWarehouseId: whId,
        returnDate: '2026-12-20',
        reason: 'PROJECT_COMPLETED',
        notes: '   ',
        items: [{ materialId: matA, unit: 'bag', returnedQuantity: '12.5' }],
      }),
    ).toEqual({
      sourceSiteId: siteId,
      destinationWarehouseId: whId,
      returnDate: '2026-12-20',
      reason: 'PROJECT_COMPLETED',
      items: [{ materialId: matA, unit: 'bag', returnedQuantity: '12.5' }],
    });
  });
});
