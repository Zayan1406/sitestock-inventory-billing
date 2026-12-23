import { z } from 'zod';
import { MEASUREMENT_UNITS } from '../constants/units.js';
import { decimalStringSchema, paginationQuerySchema, uuidSchema } from './common.js';
import { booleanQuerySchema, paginationMetaSchema } from './categories.js';

export const materialUnitSchema = z.enum(MEASUREMENT_UNITS);

export const materialSchema = z.object({
  id: uuidSchema,
  materialCode: z.string(),
  name: z.string(),
  categoryId: uuidSchema,
  unit: materialUnitSchema,
  description: z.string().optional(),
  reorderLevel: decimalStringSchema.optional(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type MaterialDto = z.infer<typeof materialSchema>;

export const createMaterialSchema = z.object({
  materialCode: z.string().trim().min(1, 'Material code is required').max(50),
  name: z.string().trim().min(1, 'Material name is required').max(150),
  categoryId: uuidSchema,
  unit: materialUnitSchema,
  description: z.string().trim().max(500).optional(),
  reorderLevel: decimalStringSchema.optional(),
  isActive: z.boolean().default(true),
});

export type CreateMaterialInput = z.infer<typeof createMaterialSchema>;

export const updateMaterialSchema = z
  .object({
    materialCode: z.string().trim().min(1, 'Material code cannot be empty').max(50).optional(),
    name: z.string().trim().min(1, 'Material name cannot be empty').max(150).optional(),
    categoryId: uuidSchema.optional(),
    unit: materialUnitSchema.optional(),
    description: z.string().trim().max(500).optional(),
    reorderLevel: decimalStringSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'At least one field must be provided for update',
  });

export type UpdateMaterialInput = z.infer<typeof updateMaterialSchema>;

export const MATERIAL_SORT_FIELDS = ['name', 'materialCode', 'createdAt', 'updatedAt'] as const;

export const listMaterialsQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(MATERIAL_SORT_FIELDS).optional(),
  categoryId: uuidSchema.optional(),
  isActive: booleanQuerySchema.optional(),
});

export type ListMaterialsQuery = z.infer<typeof listMaterialsQuerySchema>;

export const paginatedMaterialsResponseSchema = z.object({
  data: z.array(materialSchema),
  meta: paginationMetaSchema,
});
