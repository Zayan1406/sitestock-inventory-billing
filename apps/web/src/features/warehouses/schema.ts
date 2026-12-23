import { z } from 'zod';
import {
  phoneSchema,
  type CreateWarehouseInput,
  type UpdateWarehouseInput,
  type WarehouseDto,
} from '@inventory/shared';

export const warehouseFormSchema = z.object({
  warehouseCode: z
    .string()
    .trim()
    .min(1, 'Warehouse code is required')
    .max(50, 'Warehouse code must be 50 characters or fewer'),
  name: z
    .string()
    .trim()
    .min(1, 'Warehouse name is required')
    .max(150, 'Warehouse name must be 150 characters or fewer'),
  address: z
    .string()
    .trim()
    .min(1, 'Warehouse address is required')
    .max(300, 'Warehouse address must be 300 characters or fewer'),
  city: z.string().trim().max(100, 'City must be 100 characters or fewer'),
  state: z.string().trim().max(100, 'State must be 100 characters or fewer'),
  pincode: z.string().trim().max(20, 'Pincode must be 20 characters or fewer'),
  contactPerson: z.string().trim().max(100, 'Contact person must be 100 characters or fewer'),
  phone: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || phoneSchema.safeParse(value).success,
      'Must be a valid phone number (7 to 20 characters using digits, spaces, +, -, ., or parentheses)',
    ),
  description: z.string().trim().max(500, 'Description must be 500 characters or fewer'),
  isActive: z.boolean(),
});

export type WarehouseFormValues = z.infer<typeof warehouseFormSchema>;

export function getWarehouseFormDefaults(warehouse?: WarehouseDto): WarehouseFormValues {
  if (!warehouse) {
    return {
      warehouseCode: '',
      name: '',
      address: '',
      city: '',
      state: '',
      pincode: '',
      contactPerson: '',
      phone: '',
      description: '',
      isActive: true,
    };
  }
  return {
    warehouseCode: warehouse.warehouseCode,
    name: warehouse.name,
    address: warehouse.address,
    city: warehouse.city ?? '',
    state: warehouse.state ?? '',
    pincode: warehouse.pincode ?? '',
    contactPerson: warehouse.contactPerson ?? '',
    phone: warehouse.phone ?? '',
    description: warehouse.description ?? '',
    isActive: warehouse.isActive,
  };
}

export function buildCreateWarehousePayload(values: WarehouseFormValues): CreateWarehouseInput {
  const city = values.city.trim();
  const state = values.state.trim();
  const pincode = values.pincode.trim();
  const contactPerson = values.contactPerson.trim();
  const phone = values.phone.trim();
  const description = values.description.trim();

  return {
    warehouseCode: values.warehouseCode.trim(),
    name: values.name.trim(),
    address: values.address.trim(),
    ...(city ? { city } : {}),
    ...(state ? { state } : {}),
    ...(pincode ? { pincode } : {}),
    ...(contactPerson ? { contactPerson } : {}),
    ...(phone ? { phone } : {}),
    ...(description ? { description } : {}),
    isActive: values.isActive,
  };
}

/**
 * Returns only changed fields for PATCH /api/v1/warehouses/:id, or null if nothing changed.
 * Blank phone is omitted because backend phoneSchema rejects empty strings.
 */
export function buildUpdateWarehousePayload(
  values: WarehouseFormValues,
  original: WarehouseDto,
): UpdateWarehouseInput | null {
  const payload: UpdateWarehouseInput = {};
  const warehouseCode = values.warehouseCode.trim();
  const name = values.name.trim();
  const address = values.address.trim();
  const city = values.city.trim();
  const state = values.state.trim();
  const pincode = values.pincode.trim();
  const contactPerson = values.contactPerson.trim();
  const phone = values.phone.trim();
  const description = values.description.trim();

  if (warehouseCode !== original.warehouseCode) payload.warehouseCode = warehouseCode;
  if (name !== original.name) payload.name = name;
  if (address !== original.address) payload.address = address;
  if (city !== (original.city ?? '')) payload.city = city;
  if (state !== (original.state ?? '')) payload.state = state;
  if (pincode !== (original.pincode ?? '')) payload.pincode = pincode;
  if (contactPerson !== (original.contactPerson ?? '')) payload.contactPerson = contactPerson;
  if (phone !== '' && phone !== (original.phone ?? '')) payload.phone = phone;
  if (description !== (original.description ?? '')) payload.description = description;
  if (values.isActive !== original.isActive) payload.isActive = values.isActive;

  return Object.keys(payload).length > 0 ? payload : null;
}
