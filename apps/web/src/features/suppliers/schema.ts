import { z } from 'zod';
import {
  phoneSchema,
  type CreateSupplierInput,
  type SupplierDto,
  type UpdateSupplierInput,
} from '@inventory/shared';

export const supplierFormSchema = z.object({
  supplierCode: z
    .string()
    .trim()
    .min(1, 'Supplier code is required')
    .max(50, 'Supplier code must be 50 characters or fewer'),
  name: z
    .string()
    .trim()
    .min(1, 'Supplier name is required')
    .max(150, 'Supplier name must be 150 characters or fewer'),
  contactPerson: z.string().trim().max(100, 'Contact person must be 100 characters or fewer'),
  phone: phoneSchema,
  email: z
    .string()
    .trim()
    .max(150, 'Email must be 150 characters or fewer')
    .refine(
      (value) => value === '' || z.string().email().safeParse(value).success,
      'Invalid email address',
    ),
  address: z.string().trim().max(300, 'Address must be 300 characters or fewer'),
  gstNumber: z.string().trim().max(32, 'GST number must be 32 characters or fewer'),
  notes: z.string().trim().max(500, 'Notes must be 500 characters or fewer'),
  isActive: z.boolean(),
});

export type SupplierFormValues = z.infer<typeof supplierFormSchema>;

export function getSupplierFormDefaults(supplier?: SupplierDto): SupplierFormValues {
  if (!supplier) {
    return {
      supplierCode: '',
      name: '',
      contactPerson: '',
      phone: '',
      email: '',
      address: '',
      gstNumber: '',
      notes: '',
      isActive: true,
    };
  }
  return {
    supplierCode: supplier.supplierCode,
    name: supplier.name,
    contactPerson: supplier.contactPerson ?? '',
    phone: supplier.phone,
    email: supplier.email ?? '',
    address: supplier.address ?? '',
    gstNumber: supplier.gstNumber ?? '',
    notes: supplier.notes ?? '',
    isActive: supplier.isActive,
  };
}

export function buildCreateSupplierPayload(values: SupplierFormValues): CreateSupplierInput {
  const contactPerson = values.contactPerson.trim();
  const email = values.email.trim();
  const address = values.address.trim();
  const gstNumber = values.gstNumber.trim();
  const notes = values.notes.trim();

  return {
    supplierCode: values.supplierCode.trim(),
    name: values.name.trim(),
    ...(contactPerson ? { contactPerson } : {}),
    phone: values.phone.trim(),
    ...(email ? { email } : {}),
    ...(address ? { address } : {}),
    ...(gstNumber ? { gstNumber } : {}),
    ...(notes ? { notes } : {}),
    isActive: values.isActive,
  };
}

/**
 * Returns only changed fields for PATCH /api/v1/suppliers/:id, or null if nothing changed.
 * Blank email and gstNumber are omitted because backend validation forbids empty strings for them.
 */
export function buildUpdateSupplierPayload(
  values: SupplierFormValues,
  original: SupplierDto,
): UpdateSupplierInput | null {
  const payload: UpdateSupplierInput = {};
  const supplierCode = values.supplierCode.trim();
  const name = values.name.trim();
  const contactPerson = values.contactPerson.trim();
  const phone = values.phone.trim();
  const email = values.email.trim();
  const address = values.address.trim();
  const gstNumber = values.gstNumber.trim();
  const notes = values.notes.trim();

  if (supplierCode !== original.supplierCode) payload.supplierCode = supplierCode;
  if (name !== original.name) payload.name = name;
  if (contactPerson !== (original.contactPerson ?? '')) payload.contactPerson = contactPerson;
  if (phone !== original.phone) payload.phone = phone;
  if (email !== '' && email !== (original.email ?? '')) payload.email = email;
  if (address !== (original.address ?? '')) payload.address = address;
  if (gstNumber !== '' && gstNumber !== (original.gstNumber ?? '')) payload.gstNumber = gstNumber;
  if (notes !== (original.notes ?? '')) payload.notes = notes;
  if (values.isActive !== original.isActive) payload.isActive = values.isActive;

  return Object.keys(payload).length > 0 ? payload : null;
}
