import { z } from 'zod';
import { paginationQuerySchema, phoneSchema, uuidSchema } from './common.js';
import { booleanQuerySchema, paginationMetaSchema } from './categories.js';

export const warehouseSchema = z.object({
  id: uuidSchema,
  warehouseCode: z.string(),
  name: z.string(),
  address: z.string(),
  city: z.string().optional(),
  state: z.string().optional(),
  pincode: z.string().optional(),
  contactPerson: z.string().optional(),
  phone: z.string().optional(),
  description: z.string().optional(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type WarehouseDto = z.infer<typeof warehouseSchema>;

export const createWarehouseSchema = z.object({
  warehouseCode: z.string().trim().min(1, 'Warehouse code is required').max(50),
  name: z.string().trim().min(1, 'Warehouse name is required').max(150),
  address: z.string().trim().min(1, 'Warehouse address is required').max(300),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  pincode: z.string().trim().max(20).optional(),
  contactPerson: z.string().trim().max(100).optional(),
  phone: phoneSchema.optional(),
  description: z.string().trim().max(500).optional(),
  isActive: z.boolean().default(true),
});

export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;

export const updateWarehouseSchema = z
  .object({
    warehouseCode: z.string().trim().min(1, 'Warehouse code cannot be empty').max(50).optional(),
    name: z.string().trim().min(1, 'Warehouse name cannot be empty').max(150).optional(),
    address: z.string().trim().min(1, 'Warehouse address cannot be empty').max(300).optional(),
    city: z.string().trim().max(100).optional(),
    state: z.string().trim().max(100).optional(),
    pincode: z.string().trim().max(20).optional(),
    contactPerson: z.string().trim().max(100).optional(),
    phone: phoneSchema.optional(),
    description: z.string().trim().max(500).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'At least one field must be provided for update',
  });

export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>;

export const WAREHOUSE_SORT_FIELDS = ['name', 'warehouseCode', 'createdAt', 'updatedAt'] as const;

export const listWarehousesQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(WAREHOUSE_SORT_FIELDS).optional(),
  isActive: booleanQuerySchema.optional(),
});

export type ListWarehousesQuery = z.infer<typeof listWarehousesQuerySchema>;

export const paginatedWarehousesResponseSchema = z.object({
  data: z.array(warehouseSchema),
  meta: paginationMetaSchema,
});
