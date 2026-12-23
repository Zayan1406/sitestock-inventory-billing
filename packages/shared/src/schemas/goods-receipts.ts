import { z } from 'zod';
import { decimalStringSchema, isoDateSchema, paginationQuerySchema, uuidSchema } from './common.js';
import { paginationMetaSchema } from './categories.js';
import {
  idempotencyKeySchema,
  locationTypeSchema,
  positiveDecimalStringSchema,
  stockBalanceSchema,
  stockMovementSchema,
} from './inventory.js';
import { materialUnitSchema } from './materials.js';
import { purchaseOrderSchema } from './purchase-orders.js';

export const goodsReceiptStatusSchema = z.literal('COMPLETED');

export const goodsReceiptItemInputSchema = z.object({
  purchaseOrderItemId: uuidSchema,
  unit: materialUnitSchema.optional(),
  receivedQuantity: positiveDecimalStringSchema,
});

export type GoodsReceiptItemInput = z.infer<typeof goodsReceiptItemInputSchema>;

export const goodsReceiptItemSchema = z.object({
  id: uuidSchema,
  purchaseOrderItemId: uuidSchema,
  materialId: uuidSchema,
  materialCodeSnapshot: z.string(),
  materialNameSnapshot: z.string(),
  unit: materialUnitSchema,
  receivedQuantity: positiveDecimalStringSchema,
  unitCostSnapshot: decimalStringSchema,
});

export type GoodsReceiptItemDto = z.infer<typeof goodsReceiptItemSchema>;

export const goodsReceiptSchema = z.object({
  id: uuidSchema,
  grnNumber: z.string(),
  purchaseOrderId: uuidSchema,
  supplierId: uuidSchema,
  destinationLocationType: locationTypeSchema,
  destinationLocationId: uuidSchema,
  receivedDate: isoDateSchema,
  deliveryNoteNumber: z.string().optional(),
  notes: z.string().optional(),
  status: goodsReceiptStatusSchema,
  idempotencyKey: z.string(),
  items: z.array(goodsReceiptItemSchema).min(1),
  createdAt: z.string(),
  actorId: z.string().optional(),
});

export type GoodsReceiptDto = z.infer<typeof goodsReceiptSchema>;

function hasUniquePoItemIds(items: readonly { purchaseOrderItemId: string }[]): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.purchaseOrderItemId)) {
      return false;
    }
    seen.add(item.purchaseOrderItemId);
  }
  return true;
}

export const createGoodsReceiptSchema = z.object({
  purchaseOrderId: uuidSchema,
  receivedDate: isoDateSchema,
  deliveryNoteNumber: z.string().trim().min(1).max(80).optional(),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(goodsReceiptItemInputSchema)
    .min(1, 'At least one goods receipt item is required')
    .refine(
      hasUniquePoItemIds,
      'Duplicate purchaseOrderItemId values are not allowed in the same GRN',
    ),
  idempotencyKey: idempotencyKeySchema.optional(),
  actorId: z.string().trim().min(1).max(100).optional(),
});

export type CreateGoodsReceiptRequest = z.infer<typeof createGoodsReceiptSchema>;

export const goodsReceiptTransactionResponseSchema = z.object({
  goodsReceipt: goodsReceiptSchema,
  purchaseOrder: purchaseOrderSchema,
  balances: z.array(stockBalanceSchema),
  movements: z.array(stockMovementSchema),
  idempotentReplay: z.boolean(),
});

export type GoodsReceiptTransactionResponse = z.infer<typeof goodsReceiptTransactionResponseSchema>;

export const GOODS_RECEIPT_SORT_FIELDS = ['receivedDate', 'grnNumber', 'createdAt'] as const;

export const listGoodsReceiptsQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(GOODS_RECEIPT_SORT_FIELDS).optional(),
  purchaseOrderId: uuidSchema.optional(),
  supplierId: uuidSchema.optional(),
  materialId: uuidSchema.optional(),
  destinationLocationType: locationTypeSchema.optional(),
  destinationWarehouseId: uuidSchema.optional(),
  destinationSiteId: uuidSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});

export type ListGoodsReceiptsQuery = z.infer<typeof listGoodsReceiptsQuerySchema>;

export const paginatedGoodsReceiptsResponseSchema = z.object({
  data: z.array(goodsReceiptSchema),
  meta: paginationMetaSchema,
});

export const purchaseOrderDetailSchema = purchaseOrderSchema.extend({
  receiptHistory: z.array(goodsReceiptSchema),
});

export type PurchaseOrderDetailDto = z.infer<typeof purchaseOrderDetailSchema>;
