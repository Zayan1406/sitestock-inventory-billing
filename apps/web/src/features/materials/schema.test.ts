import { describe, expect, it } from 'vitest';
import type { MaterialDto } from '@inventory/shared';
import {
  buildCreateMaterialPayload,
  buildUpdateMaterialPayload,
  getMaterialFormDefaults,
  materialFormSchema,
} from './schema.js';

const categoryId = '11111111-1111-4111-8111-111111111111';
const nextCategoryId = '22222222-2222-4222-8222-222222222222';

const sampleMaterial: MaterialDto = {
  id: '33333333-3333-4333-8333-333333333333',
  materialCode: 'CEM-OPC-53',
  name: 'OPC 53 Grade Cement',
  categoryId,
  unit: 'bag',
  description: '50kg bag',
  reorderLevel: '50.0000',
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('materialFormSchema & payload builders', () => {
  it('validates required fields, UUID categoryId, and supported units', () => {
    const valid = materialFormSchema.safeParse({
      materialCode: '  STL-TMT-12  ',
      name: '  TMT Rebar 12mm  ',
      categoryId,
      unit: 'metric_tonne',
      description: 'Fe-500D',
      reorderLevel: '2.5000',
      isActive: true,
    });
    expect(valid.success).toBe(true);

    expect(
      materialFormSchema.safeParse({
        materialCode: '',
        name: 'Cement',
        categoryId,
        unit: 'bag',
        description: '',
        reorderLevel: '',
        isActive: true,
      }).success,
    ).toBe(false);

    expect(
      materialFormSchema.safeParse({
        materialCode: 'MAT-1',
        name: 'Cement',
        categoryId: 'not-a-uuid',
        unit: 'bag',
        description: '',
        reorderLevel: '',
        isActive: true,
      }).success,
    ).toBe(false);

    expect(
      materialFormSchema.safeParse({
        materialCode: 'MAT-1',
        name: 'Cement',
        categoryId,
        unit: 'pound',
        description: '',
        reorderLevel: '',
        isActive: true,
      }).success,
    ).toBe(false);
  });

  it('validates reorderLevel as non-negative decimal with up to 4 decimals', () => {
    const base = {
      materialCode: 'MAT-1',
      name: 'Sand',
      categoryId,
      unit: 'cft' as const,
      description: '',
      isActive: true,
    };

    expect(materialFormSchema.safeParse({ ...base, reorderLevel: '' }).success).toBe(true);
    expect(materialFormSchema.safeParse({ ...base, reorderLevel: '0' }).success).toBe(true);
    expect(materialFormSchema.safeParse({ ...base, reorderLevel: '125.1234' }).success).toBe(true);
    expect(materialFormSchema.safeParse({ ...base, reorderLevel: '-5' }).success).toBe(false);
    expect(materialFormSchema.safeParse({ ...base, reorderLevel: '1.12345' }).success).toBe(false);
    expect(materialFormSchema.safeParse({ ...base, reorderLevel: 'abc' }).success).toBe(false);
  });

  it('builds create payload omitting optional blank fields', () => {
    expect(
      buildCreateMaterialPayload({
        materialCode: '  AGG-20  ',
        name: '  Aggregate 20mm  ',
        categoryId,
        unit: 'm3',
        description: '   ',
        reorderLevel: '',
        isActive: true,
      }),
    ).toEqual({
      materialCode: 'AGG-20',
      name: 'Aggregate 20mm',
      categoryId,
      unit: 'm3',
      isActive: true,
    });
  });

  it('builds minimal update payload and omits empty reorderLevel', () => {
    expect(
      buildUpdateMaterialPayload(getMaterialFormDefaults(sampleMaterial), sampleMaterial),
    ).toBeNull();

    expect(
      buildUpdateMaterialPayload(
        {
          ...getMaterialFormDefaults(sampleMaterial),
          categoryId: nextCategoryId,
          description: '',
          reorderLevel: '',
          isActive: false,
        },
        sampleMaterial,
      ),
    ).toEqual({
      categoryId: nextCategoryId,
      description: '',
      isActive: false,
    });
  });
});
