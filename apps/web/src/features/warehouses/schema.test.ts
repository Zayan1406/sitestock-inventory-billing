import { describe, expect, it } from 'vitest';
import type { WarehouseDto } from '@inventory/shared';
import {
  buildCreateWarehousePayload,
  buildUpdateWarehousePayload,
  getWarehouseFormDefaults,
  warehouseFormSchema,
} from './schema.js';

const sampleWarehouse: WarehouseDto = {
  id: '22222222-2222-4222-8222-222222222222',
  warehouseCode: 'WH-CENTRAL',
  name: 'Central Yard',
  address: 'Plot 12, Industrial Estate',
  city: 'Pune',
  state: 'Maharashtra',
  pincode: '411001',
  contactPerson: 'Sanjay Mehta',
  phone: '+91 98765 00001',
  description: 'Main depot',
  isActive: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};

describe('warehouseFormSchema & payload builders', () => {
  it('validates required code, name, address, and optional phone', () => {
    expect(warehouseFormSchema.safeParse(getWarehouseFormDefaults(sampleWarehouse)).success).toBe(
      true,
    );

    expect(
      warehouseFormSchema.safeParse({
        ...getWarehouseFormDefaults(sampleWarehouse),
        address: '   ',
      }).success,
    ).toBe(false);

    expect(
      warehouseFormSchema.safeParse({
        ...getWarehouseFormDefaults(sampleWarehouse),
        phone: 'invalid!',
      }).success,
    ).toBe(false);

    expect(
      warehouseFormSchema.safeParse({
        ...getWarehouseFormDefaults(sampleWarehouse),
        phone: '',
      }).success,
    ).toBe(true);
  });

  it('builds create payload omitting blank optional fields', () => {
    expect(
      buildCreateWarehousePayload({
        warehouseCode: '  WH-NORTH  ',
        name: '  North Depot  ',
        address: '  Highway Road  ',
        city: '',
        state: '',
        pincode: '',
        contactPerson: '',
        phone: '',
        description: '   ',
        isActive: true,
      }),
    ).toEqual({
      warehouseCode: 'WH-NORTH',
      name: 'North Depot',
      address: 'Highway Road',
      isActive: true,
    });
  });

  it('builds minimal PATCH payload and omits blank phone', () => {
    expect(
      buildUpdateWarehousePayload(getWarehouseFormDefaults(sampleWarehouse), sampleWarehouse),
    ).toBeNull();

    expect(
      buildUpdateWarehousePayload(
        {
          ...getWarehouseFormDefaults(sampleWarehouse),
          phone: '',
          description: '',
          isActive: false,
        },
        sampleWarehouse,
      ),
    ).toEqual({
      description: '',
      isActive: false,
    });
  });
});
