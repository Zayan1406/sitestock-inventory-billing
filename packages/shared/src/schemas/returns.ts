import { z } from 'zod';
import { RETURN_REASONS } from '../constants/enums.js';
import { isoDateSchema, paginationQuerySchema, uuidSchema } from './common.js';
import { paginationMetaSchema } from './categories.js';
import {
  idempotencyKeySchema,
  positiveDecimalStringSchema,
  stockMovementSchema,
} from './inventory.js';
import { materialUnitSchema } from './materials.js';

export const returnReasonSchema = z.enum(RETURN_REASONS);
export const materialReturnStatusSchema = z.literal('COMPLETED');

export const materialReturnItemInputSchema = z.object({
  materialId: uuidSchema,
  unit: materialUnitSchema.optional(),
  returnedQuantity: positiveDecimalStringSchema,
});

export type MaterialReturnItemInput = z.infer<typeof materialReturnItemInputSchema>;

export const materialReturnItemSchema = z.object({
  id: uuidSchema,
  materialId: uuidSchema,
  materialCodeSnapshot: z.string(),
  materialNameSnapshot: z.string(),
  unit: materialUnitSchema,
  returnedQuantity: positiveDecimalStringSchema,
  movementId: uuidSchema,
  destinationMovementId: uuidSchema,
});

export type MaterialReturnItemDto = z.infer<typeof materialReturnItemSchema>;

export const materialReturnSchema = z.object({
  id: uuidSchema,
  returnNumber: z.string(),
  sourceSiteId: uuidSchema,
  destinationWarehouseId: uuidSchema,
  returnDate: isoDateSchema,
  reason: returnReasonSchema,
  notes: z.string().optional(),
  status: materialReturnStatusSchema,
  idempotencyKey: z.string(),
  items: z.array(materialReturnItemSchema).min(1),
  createdAt: z.string(),
  actorId: z.string().optional(),
});

export type MaterialReturnDto = z.infer<typeof materialReturnSchema>;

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

export const createMaterialReturnSchema = z.object({
  sourceSiteId: uuidSchema,
  destinationWarehouseId: uuidSchema,
  returnDate: isoDateSchema,
  reason: returnReasonSchema,
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(materialReturnItemInputSchema)
    .min(1, 'At least one return item is required')
    .refine(
      hasUniqueMaterialIds,
      'Duplicate materialId values are not allowed in the same return record',
    ),
  idempotencyKey: idempotencyKeySchema.optional(),
  actorId: z.string().trim().min(1).max(100).optional(),
});

export type CreateMaterialReturnRequest = z.infer<typeof createMaterialReturnSchema>;

export const materialReturnDetailSchema = materialReturnSchema.extend({
  movements: z.array(stockMovementSchema),
});

export type MaterialReturnDetailDto = z.infer<typeof materialReturnDetailSchema>;

export const materialReturnTransactionResponseSchema = z.object({
  materialReturn: materialReturnSchema,
  movements: z.array(stockMovementSchema),
  idempotentReplay: z.boolean(),
});

export type MaterialReturnTransactionResponse = z.infer<
  typeof materialReturnTransactionResponseSchema
>;

export const MATERIAL_RETURN_SORT_FIELDS = ['returnDate', 'returnNumber', 'createdAt'] as const;

export const listMaterialReturnsQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(MATERIAL_RETURN_SORT_FIELDS).optional(),
  siteId: uuidSchema.optional(),
  warehouseId: uuidSchema.optional(),
  materialId: uuidSchema.optional(),
  reason: returnReasonSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});

export type ListMaterialReturnsQuery = z.infer<typeof listMaterialReturnsQuerySchema>;

export const paginatedMaterialReturnsResponseSchema = z.object({
  data: z.array(materialReturnSchema),
  meta: paginationMetaSchema,
});
