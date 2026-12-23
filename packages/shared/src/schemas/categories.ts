import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from './common.js';

export const booleanQuerySchema = z.enum(['true', 'false']).transform((value) => value === 'true');

export const categorySchema = z.object({
  id: uuidSchema,
  name: z.string(),
  description: z.string().optional(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type CategoryDto = z.infer<typeof categorySchema>;

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(100),
  description: z.string().trim().max(500).optional(),
  isActive: z.boolean().default(true),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(1, 'Category name cannot be empty').max(100).optional(),
    description: z.string().trim().max(500).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'At least one field must be provided for update',
  });

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const CATEGORY_SORT_FIELDS = ['name', 'createdAt', 'updatedAt'] as const;

export const listCategoriesQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(CATEGORY_SORT_FIELDS).optional(),
  isActive: booleanQuerySchema.optional(),
});

export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;

export const paginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(0),
});

export const paginatedCategoriesResponseSchema = z.object({
  data: z.array(categorySchema),
  meta: paginationMetaSchema,
});
