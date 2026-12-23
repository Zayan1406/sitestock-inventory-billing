import { z } from 'zod';
import { paginationQuerySchema, phoneSchema, uuidSchema } from './common.js';
import { booleanQuerySchema, paginationMetaSchema } from './categories.js';

export const supplierSchema = z.object({
  id: uuidSchema,
  supplierCode: z.string(),
  name: z.string(),
  contactPerson: z.string().optional(),
  phone: z.string(),
  email: z.string().optional(),
  address: z.string().optional(),
  gstNumber: z.string().optional(),
  notes: z.string().optional(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type SupplierDto = z.infer<typeof supplierSchema>;

export const createSupplierSchema = z.object({
  supplierCode: z.string().trim().min(1, 'Supplier code is required').max(50),
  name: z.string().trim().min(1, 'Supplier name is required').max(150),
  contactPerson: z.string().trim().max(100).optional(),
  phone: phoneSchema,
  email: z.string().trim().email('Invalid email address').max(150).optional(),
  address: z.string().trim().max(300).optional(),
  gstNumber: z.string().trim().min(1).max(32).optional(),
  notes: z.string().trim().max(500).optional(),
  isActive: z.boolean().default(true),
});

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;

export const updateSupplierSchema = z
  .object({
    supplierCode: z.string().trim().min(1, 'Supplier code cannot be empty').max(50).optional(),
    name: z.string().trim().min(1, 'Supplier name cannot be empty').max(150).optional(),
    contactPerson: z.string().trim().max(100).optional(),
    phone: phoneSchema.optional(),
    email: z.string().trim().email('Invalid email address').max(150).optional(),
    address: z.string().trim().max(300).optional(),
    gstNumber: z.string().trim().min(1).max(32).optional(),
    notes: z.string().trim().max(500).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'At least one field must be provided for update',
  });

export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

export const SUPPLIER_SORT_FIELDS = ['name', 'supplierCode', 'createdAt', 'updatedAt'] as const;

export const listSuppliersQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(SUPPLIER_SORT_FIELDS).optional(),
  isActive: booleanQuerySchema.optional(),
});

export type ListSuppliersQuery = z.infer<typeof listSuppliersQuerySchema>;

export const paginatedSuppliersResponseSchema = z.object({
  data: z.array(supplierSchema),
  meta: paginationMetaSchema,
});
