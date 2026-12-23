import { z } from 'zod';
import { isoDateSchema, paginationQuerySchema, uuidSchema } from './common.js';
import { paginationMetaSchema } from './categories.js';
import {
  idempotencyKeySchema,
  locationTypeSchema,
  positiveDecimalStringSchema,
  stockBalanceSchema,
  stockMovementSchema,
} from './inventory.js';
import { materialUnitSchema } from './materials.js';

export const stockTransferStatusSchema = z.literal('COMPLETED');

export const stockTransferSchema = z.object({
  id: uuidSchema,
  transferNumber: z.string(),
  materialId: uuidSchema,
  quantity: positiveDecimalStringSchema,
  unit: materialUnitSchema,
  sourceLocationType: locationTypeSchema,
  sourceLocationId: uuidSchema,
  sourceWarehouseId: uuidSchema.optional(),
  sourceSiteId: uuidSchema.optional(),
  destinationLocationType: locationTypeSchema,
  destinationLocationId: uuidSchema,
  destinationWarehouseId: uuidSchema.optional(),
  destinationSiteId: uuidSchema.optional(),
  reason: z.string(),
  notes: z.string().optional(),
  status: stockTransferStatusSchema,
  idempotencyKey: z.string(),
  transferOutMovementId: uuidSchema,
  transferInMovementId: uuidSchema,
  createdAt: z.string(),
  actorId: z.string().optional(),
});

export type StockTransferDto = z.infer<typeof stockTransferSchema>;

export const createStockTransferSchema = z
  .object({
    materialId: uuidSchema,
    quantity: positiveDecimalStringSchema,
    sourceLocationType: locationTypeSchema,
    sourceLocationId: uuidSchema,
    destinationLocationType: locationTypeSchema,
    destinationLocationId: uuidSchema,
    reason: z.string().trim().min(1, 'Transfer reason is required').max(300),
    notes: z.string().trim().max(500).optional(),
    idempotencyKey: idempotencyKeySchema.optional(),
    actorId: z.string().trim().min(1).max(100).optional(),
  })
  .refine(
    (data) =>
      !(
        data.sourceLocationType === data.destinationLocationType &&
        data.sourceLocationId === data.destinationLocationId
      ),
    {
      message: 'Source and destination locations must be different',
      path: ['destinationLocationId'],
    },
  );

export type CreateStockTransferRequest = z.infer<typeof createStockTransferSchema>;

export const stockTransferTransactionResponseSchema = z.object({
  transfer: stockTransferSchema,
  sourceBalance: stockBalanceSchema,
  destinationBalance: stockBalanceSchema,
  transferOutMovement: stockMovementSchema,
  transferInMovement: stockMovementSchema,
  idempotentReplay: z.boolean(),
});

export type StockTransferTransactionResponse = z.infer<
  typeof stockTransferTransactionResponseSchema
>;

export const STOCK_TRANSFER_SORT_FIELDS = ['createdAt', 'transferNumber', 'quantity'] as const;

export const listStockTransfersQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(STOCK_TRANSFER_SORT_FIELDS).optional(),
  materialId: uuidSchema.optional(),
  sourceLocationType: locationTypeSchema.optional(),
  sourceWarehouseId: uuidSchema.optional(),
  sourceSiteId: uuidSchema.optional(),
  destinationLocationType: locationTypeSchema.optional(),
  destinationWarehouseId: uuidSchema.optional(),
  destinationSiteId: uuidSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});

export type ListStockTransfersQuery = z.infer<typeof listStockTransfersQuerySchema>;

export const paginatedStockTransfersResponseSchema = z.object({
  data: z.array(stockTransferSchema),
  meta: paginationMetaSchema,
});
