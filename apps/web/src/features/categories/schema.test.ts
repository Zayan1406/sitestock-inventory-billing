import { describe, expect, it } from 'vitest';
import type { CategoryDto } from '@inventory/shared';
import {
  buildCreateCategoryPayload,
  buildUpdateCategoryPayload,
  categoryFormSchema,
  getCategoryFormDefaults,
} from './schema.js';

const sampleCategory: CategoryDto = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Cement & Binders',
  description: 'OPC and PPC cement grades',
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('categoryFormSchema & payload builders', () => {
  it('validates required category name and trims whitespace', () => {
    const missing = categoryFormSchema.safeParse({ name: '   ', description: '', isActive: true });
    expect(missing.success).toBe(false);

    const valid = categoryFormSchema.safeParse({
      name: '  Steel & Reinforcement  ',
      description: '  TMT bars  ',
      isActive: true,
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.name).toBe('Steel & Reinforcement');
      expect(valid.data.description).toBe('TMT bars');
    }
  });

  it('rejects overly long category name and description', () => {
    expect(
      categoryFormSchema.safeParse({ name: 'a'.repeat(101), description: '', isActive: true })
        .success,
    ).toBe(false);
    expect(
      categoryFormSchema.safeParse({ name: 'Valid', description: 'b'.repeat(501), isActive: true })
        .success,
    ).toBe(false);
  });

  it('omits blank description when building create payload', () => {
    const payload = buildCreateCategoryPayload({
      name: '  Aggregates  ',
      description: '   ',
      isActive: false,
    });
    expect(payload).toEqual({ name: 'Aggregates', isActive: false });
  });

  it('builds minimal update payload and clears description when emptied', () => {
    expect(
      buildUpdateCategoryPayload(getCategoryFormDefaults(sampleCategory), sampleCategory),
    ).toBeNull();

    expect(
      buildUpdateCategoryPayload(
        { name: 'Cement & Binders', description: '', isActive: false },
        sampleCategory,
      ),
    ).toEqual({ description: '', isActive: false });
  });
});
