import { describe, expect, it } from 'vitest';
import { buildWastagePayload, wastageFormSchema } from './schema.js';

const siteId = '11111111-1111-4111-8111-111111111111';
const matA = '22222222-2222-4222-8222-222222222222';

describe('wastageFormSchema & payload builder', () => {
  it('validates site, wastage reason, positive quantity, and unique materials', () => {
    expect(
      wastageFormSchema.safeParse({
        siteId,
        wastageDate: '2026-12-20',
        reason: 'DAMAGED',
        description: 'Rain exposure',
        notes: '',
        items: [{ materialId: matA, unit: 'bag', wastedQuantity: '2.5000', reason: '' }],
      }).success,
    ).toBe(true);

    expect(
      wastageFormSchema.safeParse({
        siteId,
        wastageDate: '2026-12-20',
        reason: 'UNKNOWN',
        description: '',
        notes: '',
        items: [{ materialId: matA, unit: 'bag', wastedQuantity: '2', reason: '' }],
      }).success,
    ).toBe(false);

    expect(
      wastageFormSchema.safeParse({
        siteId,
        wastageDate: '2026-12-20',
        reason: 'LOST',
        description: '',
        notes: '',
        items: [{ materialId: matA, unit: 'bag', wastedQuantity: '0.0000', reason: '' }],
      }).success,
    ).toBe(false);
  });

  it('builds clean wastage payload omitting blank optional fields', () => {
    expect(
      buildWastagePayload({
        siteId,
        wastageDate: '2026-12-20',
        reason: 'BROKEN',
        description: '   ',
        notes: '',
        items: [{ materialId: matA, unit: 'piece', wastedQuantity: '14', reason: '' }],
      }),
    ).toEqual({
      siteId,
      wastageDate: '2026-12-20',
      reason: 'BROKEN',
      items: [{ materialId: matA, unit: 'piece', wastedQuantity: '14' }],
    });
  });
});
