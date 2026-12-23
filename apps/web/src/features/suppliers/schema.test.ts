import { describe, expect, it } from 'vitest';
import type { SupplierDto } from '@inventory/shared';
import {
  buildCreateSupplierPayload,
  buildUpdateSupplierPayload,
  getSupplierFormDefaults,
  supplierFormSchema,
} from './schema.js';

const sampleSupplier: SupplierDto = {
  id: '11111111-1111-4111-8111-111111111111',
  supplierCode: 'SUP-001',
  name: 'Apex Building Supplies',
  contactPerson: 'Ravi Kumar',
  phone: '+91 98765 43210',
  email: 'sales@apex.example',
  address: 'Industrial Area Phase 2',
  gstNumber: '27AAECA1234F1Z5',
  notes: 'Net 15',
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('supplierFormSchema & payload builders', () => {
  it('validates required code, name, phone, and optional email', () => {
    expect(supplierFormSchema.safeParse(getSupplierFormDefaults(sampleSupplier)).success).toBe(
      true,
    );

    expect(
      supplierFormSchema.safeParse({
        ...getSupplierFormDefaults(sampleSupplier),
        phone: 'abc',
      }).success,
    ).toBe(false);

    expect(
      supplierFormSchema.safeParse({
        ...getSupplierFormDefaults(sampleSupplier),
        email: 'not-an-email',
      }).success,
    ).toBe(false);

    expect(
      supplierFormSchema.safeParse({
        ...getSupplierFormDefaults(sampleSupplier),
        email: '',
      }).success,
    ).toBe(true);
  });

  it('builds create payload omitting blank optional fields', () => {
    expect(
      buildCreateSupplierPayload({
        supplierCode: '  SUP-002  ',
        name: '  Metro Cement  ',
        contactPerson: '   ',
        phone: '  +91 90000 00001  ',
        email: '',
        address: '',
        gstNumber: '',
        notes: '',
        isActive: true,
      }),
    ).toEqual({
      supplierCode: 'SUP-002',
      name: 'Metro Cement',
      phone: '+91 90000 00001',
      isActive: true,
    });
  });

  it('builds minimal PATCH payload and omits blank email/gstNumber', () => {
    expect(
      buildUpdateSupplierPayload(getSupplierFormDefaults(sampleSupplier), sampleSupplier),
    ).toBeNull();

    expect(
      buildUpdateSupplierPayload(
        {
          ...getSupplierFormDefaults(sampleSupplier),
          email: '',
          gstNumber: '',
          notes: '',
          isActive: false,
        },
        sampleSupplier,
      ),
    ).toEqual({
      notes: '',
      isActive: false,
    });
  });
});
