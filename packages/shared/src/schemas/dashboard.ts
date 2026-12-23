import { z } from 'zod';
import { paginationQuerySchema, decimalStringSchema, uuidSchema } from './common.js';
import { paginationMetaSchema } from './categories.js';
import { locationTypeSchema } from './inventory.js';
import { materialUnitSchema } from './materials.js';
import { moneyStringSchema, purchaseOrderSchema } from './purchase-orders.js';
import { goodsReceiptSchema } from './goods-receipts.js';
import { materialConsumptionSchema } from './consumptions.js';
import { materialReturnSchema } from './returns.js';
import { materialWastageSchema } from './wastages.js';
import { siteStatusSchema } from './sites.js';

export const unitQuantityTotalSchema = z.object({
  unit: materialUnitSchema,
  totalQuantity: decimalStringSchema,
});

export const locationRefSchema = z.object({
  locationType: locationTypeSchema,
  locationId: uuidSchema,
  locationCode: z.string(),
  locationName: z.string(),
});

export const lowStockLocationSchema = locationRefSchema.extend({
  availableQty: decimalStringSchema,
  unit: materialUnitSchema,
});

export const lowStockItemSchema = z.object({
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  unit: materialUnitSchema,
  availableQty: decimalStringSchema,
  reorderLevel: decimalStringSchema,
  locations: z.array(lowStockLocationSchema),
});

export const dashboardSummaryResponseSchema = z.object({
  inventoryOverview: z.object({
    totalActiveMaterials: z.number().int().nonnegative(),
    totalActiveSuppliers: z.number().int().nonnegative(),
    totalActiveWarehouses: z.number().int().nonnegative(),
    totalActiveSites: z.number().int().nonnegative(),
    trackedStockBalances: z.number().int().nonnegative(),
    stockTotalsByUnit: z.array(unitQuantityTotalSchema),
    totalInventoryValue: moneyStringSchema.nullable(),
    valuationComplete: z.boolean(),
  }),
  lowStockSummary: z.object({
    totalLowStockMaterials: z.number().int().nonnegative(),
    items: z.array(lowStockItemSchema),
  }),
});

export type DashboardSummaryResponse = z.infer<typeof dashboardSummaryResponseSchema>;

export const locationMaterialStockSchema = z.object({
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  unit: materialUnitSchema,
  onHandQty: decimalStringSchema,
  avgUnitCost: decimalStringSchema,
  inventoryValue: moneyStringSchema.nullable(),
});

export const warehouseStockQuerySchema = z.object({
  warehouseId: uuidSchema.optional(),
});

export const warehouseStockEntrySchema = z.object({
  warehouseId: uuidSchema,
  warehouseCode: z.string(),
  warehouseName: z.string(),
  city: z.string().optional(),
  isActive: z.boolean(),
  distinctMaterialCount: z.number().int().nonnegative(),
  totalsByUnit: z.array(unitQuantityTotalSchema),
  inventoryValue: moneyStringSchema.nullable(),
  valuationComplete: z.boolean(),
  materials: z.array(locationMaterialStockSchema),
});

export const warehouseStockResponseSchema = z.object({
  data: z.array(warehouseStockEntrySchema),
});

export type WarehouseStockResponse = z.infer<typeof warehouseStockResponseSchema>;

export const siteStockQuerySchema = z.object({
  siteId: uuidSchema.optional(),
});

export const siteStockEntrySchema = z.object({
  siteId: uuidSchema,
  siteCode: z.string(),
  siteName: z.string(),
  city: z.string().optional(),
  status: siteStatusSchema,
  distinctMaterialCount: z.number().int().nonnegative(),
  totalsByUnit: z.array(unitQuantityTotalSchema),
  inventoryValue: moneyStringSchema.nullable(),
  valuationComplete: z.boolean(),
  materials: z.array(locationMaterialStockSchema),
});

export const siteStockResponseSchema = z.object({
  data: z.array(siteStockEntrySchema),
});

export type SiteStockResponse = z.infer<typeof siteStockResponseSchema>;

export const recentLimitQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(5),
});

export const purchaseSummaryResponseSchema = z.object({
  totalPurchaseOrders: z.number().int().nonnegative(),
  draftPurchaseOrders: z.number().int().nonnegative(),
  orderedPurchaseOrders: z.number().int().nonnegative(),
  partiallyReceivedPurchaseOrders: z.number().int().nonnegative(),
  receivedPurchaseOrders: z.number().int().nonnegative(),
  cancelledPurchaseOrders: z.number().int().nonnegative(),
  totalGoodsReceipts: z.number().int().nonnegative(),
  recentPurchaseOrders: z.array(purchaseOrderSchema),
  recentGoodsReceipts: z.array(goodsReceiptSchema),
});

export type PurchaseSummaryResponse = z.infer<typeof purchaseSummaryResponseSchema>;

export const usageSummaryQuerySchema = z.object({
  siteId: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(5),
});

export const materialUsageTotalSchema = z.object({
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  unit: materialUnitSchema,
  totalQuantity: decimalStringSchema,
});

export const siteUsageSummarySchema = z.object({
  siteId: uuidSchema,
  siteCode: z.string(),
  siteName: z.string(),
  consumptionCount: z.number().int().nonnegative(),
  returnCount: z.number().int().nonnegative(),
  wastageCount: z.number().int().nonnegative(),
  consumedTotalsByUnit: z.array(unitQuantityTotalSchema),
  returnedTotalsByUnit: z.array(unitQuantityTotalSchema),
  wastedTotalsByUnit: z.array(unitQuantityTotalSchema),
});

export const usageSummaryResponseSchema = z.object({
  totalConsumptions: z.number().int().nonnegative(),
  totalReturns: z.number().int().nonnegative(),
  totalWastages: z.number().int().nonnegative(),
  consumedByMaterial: z.array(materialUsageTotalSchema),
  returnedByMaterial: z.array(materialUsageTotalSchema),
  wastedByMaterial: z.array(materialUsageTotalSchema),
  siteUsage: z.array(siteUsageSummarySchema),
  recentConsumptions: z.array(materialConsumptionSchema),
  recentReturns: z.array(materialReturnSchema),
  recentWastages: z.array(materialWastageSchema),
});

export type UsageSummaryResponse = z.infer<typeof usageSummaryResponseSchema>;

export const recentActivityQuerySchema = paginationQuerySchema.omit({
  sort: true,
  order: true,
  q: true,
});

export const recentActivityItemSchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  activityType: z.string(),
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  quantity: decimalStringSchema,
  unit: materialUnitSchema,
  sourceLocation: locationRefSchema.nullable(),
  destinationLocation: locationRefSchema.nullable(),
  referenceNumber: z.string().nullable(),
  referenceType: z.string(),
  referenceId: z.string(),
});

export type RecentActivityItemDto = z.infer<typeof recentActivityItemSchema>;

export const paginatedRecentActivityResponseSchema = z.object({
  data: z.array(recentActivityItemSchema),
  meta: paginationMetaSchema,
});
