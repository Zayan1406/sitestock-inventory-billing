import { z } from 'zod';
import { WASTAGE_REASONS } from '../constants/enums.js';
import { isoDateSchema, paginationQuerySchema, uuidSchema } from './common.js';
import { paginationMetaSchema } from './categories.js';
import {
  idempotencyKeySchema,
  positiveDecimalStringSchema,
  stockMovementSchema,
} from './inventory.js';
import { materialUnitSchema } from './materials.js';

export const wastageReasonSchema = z.enum(WASTAGE_REASONS);
export const materialWastageStatusSchema = z.literal('COMPLETED');

export const materialWastageItemInputSchema = z.object({
  materialId: uuidSchema,
  unit: materialUnitSchema.optional(),
  wastedQuantity: positiveDecimalStringSchema,
  reason: z.string().trim().min(1).max(300).optional(),
});

export type MaterialWastageItemInput = z.infer<typeof materialWastageItemInputSchema>;

export const materialWastageItemSchema = z.object({
  id: uuidSchema,
  materialId: uuidSchema,
  materialCodeSnapshot: z.string(),
  materialNameSnapshot: z.string(),
  unit: materialUnitSchema,
  wastedQuantity: positiveDecimalStringSchema,
  reason: z.string().optional(),
  movementId: uuidSchema,
});

export type MaterialWastageItemDto = z.infer<typeof materialWastageItemSchema>;

export const materialWastageSchema = z.object({
  id: uuidSchema,
  wastageNumber: z.string(),
  siteId: uuidSchema,
  wastageDate: isoDateSchema,
  reason: wastageReasonSchema,
  description: z.string().optional(),
  notes: z.string().optional(),
  status: materialWastageStatusSchema,
  idempotencyKey: z.string(),
  items: z.array(materialWastageItemSchema).min(1),
  createdAt: z.string(),
  actorId: z.string().optional(),
});

export type MaterialWastageDto = z.infer<typeof materialWastageSchema>;

function hasUniqueMaterialIds(items: readonly { materialId: string }[]): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.materialId)) {
      return false;
    }
    seen.add(item.materialId);
  }
  return true;
}

export const createMaterialWastageSchema = z.object({
  siteId: uuidSchema,
  wastageDate: isoDateSchema,
  reason: wastageReasonSchema,
  description: z.string().trim().min(1).max(300).optional(),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(materialWastageItemInputSchema)
    .min(1, 'At least one wastage item is required')
    .refine(
      hasUniqueMaterialIds,
      'Duplicate materialId values are not allowed in the same wastage record',
    ),
  idempotencyKey: idempotencyKeySchema.optional(),
  actorId: z.string().trim().min(1).max(100).optional(),
});

export type CreateMaterialWastageRequest = z.infer<typeof createMaterialWastageSchema>;

export const materialWastageDetailSchema = materialWastageSchema.extend({
  movements: z.array(stockMovementSchema),
});

export type MaterialWastageDetailDto = z.infer<typeof materialWastageDetailSchema>;

export const materialWastageTransactionResponseSchema = z.object({
  wastage: materialWastageSchema,
  movements: z.array(stockMovementSchema),
  idempotentReplay: z.boolean(),
});

export type MaterialWastageTransactionResponse = z.infer<
  typeof materialWastageTransactionResponseSchema
>;

export const MATERIAL_WASTAGE_SORT_FIELDS = ['wastageDate', 'wastageNumber', 'createdAt'] as const;

export const listMaterialWastagesQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(MATERIAL_WASTAGE_SORT_FIELDS).optional(),
  siteId: uuidSchema.optional(),
  materialId: uuidSchema.optional(),
  reason: wastageReasonSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});

export type ListMaterialWastagesQuery = z.infer<typeof listMaterialWastagesQuerySchema>;

export const paginatedMaterialWastagesResponseSchema = z.object({
  data: z.array(materialWastageSchema),
  meta: paginationMetaSchema,
});
