import { z } from 'zod';
import { isoDateSchema, paginationQuerySchema, uuidSchema } from './common.js';
import { paginationMetaSchema } from './categories.js';
import {
  idempotencyKeySchema,
  positiveDecimalStringSchema,
  stockMovementSchema,
} from './inventory.js';
import { materialUnitSchema } from './materials.js';

export const materialConsumptionStatusSchema = z.literal('COMPLETED');

export const materialConsumptionItemInputSchema = z.object({
  materialId: uuidSchema,
  unit: materialUnitSchema.optional(),
  consumedQuantity: positiveDecimalStringSchema,
  reason: z.string().trim().min(1).max(300).optional(),
});

export type MaterialConsumptionItemInput = z.infer<typeof materialConsumptionItemInputSchema>;

export const materialConsumptionItemSchema = z.object({
  id: uuidSchema,
  materialId: uuidSchema,
  materialCodeSnapshot: z.string(),
  materialNameSnapshot: z.string(),
  unit: materialUnitSchema,
  consumedQuantity: positiveDecimalStringSchema,
  reason: z.string().optional(),
  movementId: uuidSchema,
});

export type MaterialConsumptionItemDto = z.infer<typeof materialConsumptionItemSchema>;

export const materialConsumptionSchema = z.object({
  id: uuidSchema,
  consumptionNumber: z.string(),
  siteId: uuidSchema,
  consumptionDate: isoDateSchema,
  workDescription: z.string().optional(),
  referenceNumber: z.string().optional(),
  notes: z.string().optional(),
  status: materialConsumptionStatusSchema,
  idempotencyKey: z.string(),
  items: z.array(materialConsumptionItemSchema).min(1),
  createdAt: z.string(),
  actorId: z.string().optional(),
});

export type MaterialConsumptionDto = z.infer<typeof materialConsumptionSchema>;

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

export const createMaterialConsumptionSchema = z.object({
  siteId: uuidSchema,
  consumptionDate: isoDateSchema,
  workDescription: z.string().trim().min(1).max(300).optional(),
  referenceNumber: z.string().trim().min(1).max(80).optional(),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(materialConsumptionItemInputSchema)
    .min(1, 'At least one consumption item is required')
    .refine(
      hasUniqueMaterialIds,
      'Duplicate materialId values are not allowed in the same consumption record',
    ),
  idempotencyKey: idempotencyKeySchema.optional(),
  actorId: z.string().trim().min(1).max(100).optional(),
});

export type CreateMaterialConsumptionRequest = z.infer<typeof createMaterialConsumptionSchema>;

export const materialConsumptionDetailSchema = materialConsumptionSchema.extend({
  movements: z.array(stockMovementSchema),
});

export type MaterialConsumptionDetailDto = z.infer<typeof materialConsumptionDetailSchema>;

export const materialConsumptionTransactionResponseSchema = z.object({
  consumption: materialConsumptionSchema,
  movements: z.array(stockMovementSchema),
  idempotentReplay: z.boolean(),
});

export type MaterialConsumptionTransactionResponse = z.infer<
  typeof materialConsumptionTransactionResponseSchema
>;

export const MATERIAL_CONSUMPTION_SORT_FIELDS = [
  'consumptionDate',
  'consumptionNumber',
  'createdAt',
] as const;

export const listMaterialConsumptionsQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(MATERIAL_CONSUMPTION_SORT_FIELDS).optional(),
  siteId: uuidSchema.optional(),
  materialId: uuidSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});

export type ListMaterialConsumptionsQuery = z.infer<typeof listMaterialConsumptionsQuerySchema>;

export const paginatedMaterialConsumptionsResponseSchema = z.object({
  data: z.array(materialConsumptionSchema),
  meta: paginationMetaSchema,
});
