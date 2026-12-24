import { z } from 'zod';
import { STOCK_DIRECTIONS, STOCK_MOVEMENT_TYPES } from '../constants/enums.js';
import { LOCATION_TYPES } from '../constants/units.js';
import {
  decimalStringSchema,
  isoDateSchema,
  paginationQuerySchema,
  signedDecimalStringSchema,
  uuidSchema,
} from './common.js';
import { paginationMetaSchema } from './categories.js';
import { materialUnitSchema } from './materials.js';

export const locationTypeSchema = z.enum(LOCATION_TYPES);
export const stockMovementTypeSchema = z.enum(STOCK_MOVEMENT_TYPES);
export const stockDirectionSchema = z.enum(STOCK_DIRECTIONS);

export const positiveDecimalStringSchema = decimalStringSchema.refine(
  (value) => !/^0+(\.0+)?$/.test(value),
  'Quantity must be greater than zero',
);

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(1, 'Idempotency key is required')
  .max(128, 'Idempotency key cannot exceed 128 characters');

export const stockBalanceSchema = z.object({
  id: uuidSchema,
  locationType: locationTypeSchema,
  locationId: uuidSchema,
  materialId: uuidSchema,
  unit: materialUnitSchema,
  onHandQty: decimalStringSchema,
  avgUnitCost: decimalStringSchema,
  version: z.number().int().min(1),
  updatedAt: z.string(),
});

export type StockBalanceDto = z.infer<typeof stockBalanceSchema>;

export const stockMovementSchema = z.object({
  id: uuidSchema,
  locationType: locationTypeSchema,
  locationId: uuidSchema,
  materialId: uuidSchema,
  movementType: stockMovementTypeSchema,
  direction: stockDirectionSchema,
  unit: materialUnitSchema,
  quantity: positiveDecimalStringSchema,
  quantityDelta: signedDecimalStringSchema,
  unitCost: decimalStringSchema,
  referenceType: z.string(),
  referenceId: z.string(),
  referenceNumber: z.string().optional(),
  reason: z.string(),
  note: z.string(),
  idempotencyKey: z.string().optional(),
  actorId: z.string().optional(),
  createdAt: z.string(),
});

export type StockMovementDto = z.infer<typeof stockMovementSchema>;

export const stockInRequestSchema = z.object({
  materialId: uuidSchema,
  locationType: locationTypeSchema,
  locationId: uuidSchema,
  quantity: positiveDecimalStringSchema,
  unitCost: decimalStringSchema.optional(),
  referenceNumber: z.string().trim().min(1).max(80).optional(),
  reason: z.string().trim().min(1, 'Reason is required').max(300),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: idempotencyKeySchema.optional(),
  actorId: z.string().trim().min(1).max(100).optional(),
});

export type StockInRequest = z.infer<typeof stockInRequestSchema>;

export const stockOutRequestSchema = z.object({
  materialId: uuidSchema,
  locationType: locationTypeSchema,
  locationId: uuidSchema,
  quantity: positiveDecimalStringSchema,
  referenceNumber: z.string().trim().min(1).max(80).optional(),
  reason: z.string().trim().min(1, 'Reason is required').max(300),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: idempotencyKeySchema.optional(),
  actorId: z.string().trim().min(1).max(100).optional(),
});

export type StockOutRequest = z.infer<typeof stockOutRequestSchema>;

export const stockAdjustmentRequestSchema = z.object({
  materialId: uuidSchema,
  locationType: locationTypeSchema,
  locationId: uuidSchema,
  direction: stockDirectionSchema,
  quantity: positiveDecimalStringSchema,
  unitCost: decimalStringSchema.optional(),
  referenceNumber: z.string().trim().min(1).max(80).optional(),
  reason: z.string().trim().min(1, 'Adjustment reason is required').max(300),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: idempotencyKeySchema.optional(),
  actorId: z.string().trim().min(1).max(100).optional(),
});

export type StockAdjustmentRequest = z.infer<typeof stockAdjustmentRequestSchema>;

export const stockTransactionResponseSchema = z.object({
  balance: stockBalanceSchema,
  movement: stockMovementSchema,
  idempotentReplay: z.boolean(),
});

export type StockTransactionResponse = z.infer<typeof stockTransactionResponseSchema>;

export const STOCK_BALANCE_SORT_FIELDS = ['updatedAt', 'onHandQty'] as const;

export const listStockBalancesQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(STOCK_BALANCE_SORT_FIELDS).optional(),
  materialId: uuidSchema.optional(),
  locationType: locationTypeSchema.optional(),
  warehouseId: uuidSchema.optional(),
  siteId: uuidSchema.optional(),
});

export type ListStockBalancesQuery = z.infer<typeof listStockBalancesQuerySchema>;

export const paginatedStockBalancesResponseSchema = z.object({
  data: z.array(stockBalanceSchema),
  meta: paginationMetaSchema,
});

export const STOCK_MOVEMENT_SORT_FIELDS = ['createdAt', 'quantity'] as const;

export const listStockMovementsQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(STOCK_MOVEMENT_SORT_FIELDS).optional(),
  materialId: uuidSchema.optional(),
  locationType: locationTypeSchema.optional(),
  warehouseId: uuidSchema.optional(),
  siteId: uuidSchema.optional(),
  movementType: stockMovementTypeSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});

export type ListStockMovementsQuery = z.infer<typeof listStockMovementsQuerySchema>;

export const paginatedStockMovementsResponseSchema = z.object({
  data: z.array(stockMovementSchema),
  meta: paginationMetaSchema,
});

export const STOCK_ALERT_SEVERITIES = ['OUT_OF_STOCK', 'CRITICAL_10_PERCENT', 'LOW_STOCK'] as const;

export const stockAlertSeveritySchema = z.enum(STOCK_ALERT_SEVERITIES);
export type StockAlertSeverity = (typeof STOCK_ALERT_SEVERITIES)[number];

export const stockAlertLocationSchema = z.object({
  locationType: locationTypeSchema,
  locationId: uuidSchema,
  locationCode: z.string(),
  locationName: z.string(),
  onHandQty: decimalStringSchema,
});

export const stockAlertSchema = z.object({
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  unit: materialUnitSchema,
  onHandQty: decimalStringSchema,
  referenceQty: decimalStringSchema,
  reorderLevel: decimalStringSchema.optional(),
  percentRemaining: z.number().min(0).max(100),
  severity: stockAlertSeveritySchema,
  message: z.string(),
  locations: z.array(stockAlertLocationSchema),
});

export type StockAlertDto = z.infer<typeof stockAlertSchema>;

export const stockAlertsResponseSchema = z.object({
  thresholdPercent: z.number().int().positive(),
  counts: z.object({
    total: z.number().int().nonnegative(),
    outOfStock: z.number().int().nonnegative(),
    criticalTenPercent: z.number().int().nonnegative(),
    lowStock: z.number().int().nonnegative(),
  }),
  alerts: z.array(stockAlertSchema),
});

export type StockAlertsResponse = z.infer<typeof stockAlertsResponseSchema>;

export const stockDeductionSummarySchema = z.object({
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  unit: materialUnitSchema,
  deductedQty: positiveDecimalStringSchema,
  previousQty: decimalStringSchema,
  remainingQty: decimalStringSchema,
  locationType: locationTypeSchema,
  locationId: uuidSchema,
  locationName: z.string(),
  percentRemaining: z.number().min(0).max(100),
});

export type StockDeductionSummaryDto = z.infer<typeof stockDeductionSummarySchema>;
