import { z } from 'zod';
import { PURCHASE_ORDER_STATUSES } from '../constants/enums.js';
import { decimalStringSchema, isoDateSchema, paginationQuerySchema, uuidSchema } from './common.js';
import { paginationMetaSchema } from './categories.js';
import { locationTypeSchema, positiveDecimalStringSchema } from './inventory.js';
import { materialUnitSchema } from './materials.js';

export const purchaseOrderStatusSchema = z.enum(PURCHASE_ORDER_STATUSES);

export const currencyCodeSchema = z
  .string()
  .trim()
  .regex(/^[A-Z]{3}$/, 'currencyCode must be a 3-letter uppercase ISO currency code');

export const moneyStringSchema = z
  .string()
  .trim()
  .regex(/^\d+\.\d{2}$/, 'Must be a valid monetary string with exactly 2 decimal places');

export const purchaseOrderItemInputSchema = z.object({
  materialId: uuidSchema,
  unit: materialUnitSchema,
  orderedQuantity: positiveDecimalStringSchema,
  unitCost: decimalStringSchema,
});

export type PurchaseOrderItemInput = z.infer<typeof purchaseOrderItemInputSchema>;

export const purchaseOrderItemSchema = z.object({
  id: uuidSchema,
  materialId: uuidSchema,
  materialCodeSnapshot: z.string(),
  materialNameSnapshot: z.string(),
  unit: materialUnitSchema,
  orderedQuantity: positiveDecimalStringSchema,
  receivedQuantity: decimalStringSchema,
  remainingQuantity: decimalStringSchema,
  unitCost: decimalStringSchema,
  lineTotal: moneyStringSchema,
});

export type PurchaseOrderItemDto = z.infer<typeof purchaseOrderItemSchema>;

export const purchaseOrderSchema = z.object({
  id: uuidSchema,
  poNumber: z.string(),
  supplierId: uuidSchema,
  destinationLocationType: locationTypeSchema,
  destinationLocationId: uuidSchema,
  orderDate: isoDateSchema,
  expectedDeliveryDate: isoDateSchema.optional(),
  status: purchaseOrderStatusSchema,
  currencyCode: currencyCodeSchema,
  notes: z.string().optional(),
  items: z.array(purchaseOrderItemSchema).min(1),
  subtotal: moneyStringSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  actorId: z.string().optional(),
});

export type PurchaseOrderDto = z.infer<typeof purchaseOrderSchema>;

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

export const createPurchaseOrderSchema = z
  .object({
    supplierId: uuidSchema,
    destinationLocationType: locationTypeSchema,
    destinationLocationId: uuidSchema,
    orderDate: isoDateSchema,
    expectedDeliveryDate: isoDateSchema.optional(),
    currencyCode: currencyCodeSchema.default('INR'),
    notes: z.string().trim().max(500).optional(),
    items: z
      .array(purchaseOrderItemInputSchema)
      .min(1, 'At least one purchase order item is required')
      .refine(hasUniqueMaterialIds, 'Duplicate materialId values are not allowed in the same PO'),
    actorId: z.string().trim().min(1).max(100).optional(),
  })
  .refine((data) => !data.expectedDeliveryDate || data.expectedDeliveryDate >= data.orderDate, {
    message: 'expectedDeliveryDate cannot be earlier than orderDate',
    path: ['expectedDeliveryDate'],
  });

export type CreatePurchaseOrderRequest = z.infer<typeof createPurchaseOrderSchema>;

export const updatePurchaseOrderSchema = z
  .object({
    supplierId: uuidSchema.optional(),
    destinationLocationType: locationTypeSchema.optional(),
    destinationLocationId: uuidSchema.optional(),
    orderDate: isoDateSchema.optional(),
    expectedDeliveryDate: isoDateSchema.optional(),
    currencyCode: currencyCodeSchema.optional(),
    notes: z.string().trim().max(500).optional(),
    items: z
      .array(purchaseOrderItemInputSchema)
      .min(1, 'At least one purchase order item is required')
      .refine(hasUniqueMaterialIds, 'Duplicate materialId values are not allowed in the same PO')
      .optional(),
    actorId: z.string().trim().min(1).max(100).optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: 'At least one field must be provided for update',
  });

export type UpdatePurchaseOrderRequest = z.infer<typeof updatePurchaseOrderSchema>;

export const PURCHASE_ORDER_SORT_FIELDS = [
  'orderDate',
  'poNumber',
  'subtotal',
  'createdAt',
] as const;

export const listPurchaseOrdersQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(PURCHASE_ORDER_SORT_FIELDS).optional(),
  supplierId: uuidSchema.optional(),
  status: purchaseOrderStatusSchema.optional(),
  destinationLocationType: locationTypeSchema.optional(),
  destinationWarehouseId: uuidSchema.optional(),
  destinationSiteId: uuidSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});

export type ListPurchaseOrdersQuery = z.infer<typeof listPurchaseOrdersQuerySchema>;

export const paginatedPurchaseOrdersResponseSchema = z.object({
  data: z.array(purchaseOrderSchema),
  meta: paginationMetaSchema,
});
