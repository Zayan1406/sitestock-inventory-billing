import { z } from 'zod';
import { decimalStringSchema, isoDateSchema, paginationQuerySchema, uuidSchema } from './common.js';
import { paginationMetaSchema } from './categories.js';
import { locationRefSchema, unitQuantityTotalSchema } from './dashboard.js';
import { locationTypeSchema } from './inventory.js';
import { materialUnitSchema } from './materials.js';
import {
  currencyCodeSchema,
  moneyStringSchema,
  purchaseOrderStatusSchema,
} from './purchase-orders.js';
import { siteStatusSchema } from './sites.js';

export const REPORT_BOOLEAN_QUERY_VALUES = ['true', 'false'] as const;

const booleanFlagSchema = z
  .enum(REPORT_BOOLEAN_QUERY_VALUES)
  .transform((value) => value === 'true')
  .optional();

// ---------------------------------------------------------------------------
// 1. Stock Summary Report
// ---------------------------------------------------------------------------

export const STOCK_SUMMARY_REPORT_SORT_FIELDS = [
  'materialCode',
  'materialName',
  'totalQuantity',
] as const;

export const stockSummaryReportQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(STOCK_SUMMARY_REPORT_SORT_FIELDS).optional(),
  categoryId: uuidSchema.optional(),
  unit: materialUnitSchema.optional(),
  includeZeroStock: booleanFlagSchema,
});

export type StockSummaryReportQuery = z.infer<typeof stockSummaryReportQuerySchema>;

export const stockSummaryMaterialRowSchema = z.object({
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  categoryId: uuidSchema,
  categoryName: z.string(),
  unit: materialUnitSchema,
  isActive: z.boolean(),
  reorderLevel: decimalStringSchema.optional(),
  totalQuantity: decimalStringSchema,
  locationCount: z.number().int().nonnegative(),
  weightedAvgUnitCost: decimalStringSchema.nullable(),
  inventoryValue: moneyStringSchema.nullable(),
  valuationComplete: z.boolean(),
  isLowStock: z.boolean(),
});

export type StockSummaryMaterialRow = z.infer<typeof stockSummaryMaterialRowSchema>;

export const stockSummaryReportResponseSchema = z.object({
  summary: z.object({
    totalMaterials: z.number().int().nonnegative(),
    trackedStockBalances: z.number().int().nonnegative(),
    totalsByUnit: z.array(unitQuantityTotalSchema),
    totalInventoryValue: moneyStringSchema.nullable(),
    valuationComplete: z.boolean(),
    unavailableValuationBalanceCount: z.number().int().nonnegative(),
  }),
  data: z.array(stockSummaryMaterialRowSchema),
  meta: paginationMetaSchema,
});

export type StockSummaryReportResponse = z.infer<typeof stockSummaryReportResponseSchema>;

// ---------------------------------------------------------------------------
// 2. Warehouse Stock Report
// ---------------------------------------------------------------------------

export const warehouseStockReportQuerySchema = paginationQuerySchema.extend({
  warehouseId: uuidSchema.optional(),
  materialId: uuidSchema.optional(),
  unit: materialUnitSchema.optional(),
  includeZeroStock: booleanFlagSchema,
});

export type WarehouseStockReportQuery = z.infer<typeof warehouseStockReportQuerySchema>;

export const warehouseStockReportRowSchema = z.object({
  warehouseId: uuidSchema,
  warehouseCode: z.string(),
  warehouseName: z.string(),
  city: z.string().optional(),
  isActive: z.boolean(),
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  categoryName: z.string(),
  unit: materialUnitSchema,
  onHandQty: decimalStringSchema,
  avgUnitCost: decimalStringSchema,
  inventoryValue: moneyStringSchema.nullable(),
  valuationAvailable: z.boolean(),
  updatedAt: z.string(),
});

export type WarehouseStockReportRow = z.infer<typeof warehouseStockReportRowSchema>;

export const warehouseStockReportResponseSchema = z.object({
  summary: z.object({
    totalWarehouses: z.number().int().nonnegative(),
    totalRows: z.number().int().nonnegative(),
    totalsByUnit: z.array(unitQuantityTotalSchema),
    totalInventoryValue: moneyStringSchema.nullable(),
    valuationComplete: z.boolean(),
    unavailableValuationBalanceCount: z.number().int().nonnegative(),
  }),
  data: z.array(warehouseStockReportRowSchema),
  meta: paginationMetaSchema,
});

export type WarehouseStockReportResponse = z.infer<typeof warehouseStockReportResponseSchema>;

// ---------------------------------------------------------------------------
// 3. Site Stock Report
// ---------------------------------------------------------------------------

export const siteStockReportQuerySchema = paginationQuerySchema.extend({
  siteId: uuidSchema.optional(),
  materialId: uuidSchema.optional(),
  unit: materialUnitSchema.optional(),
  includeZeroStock: booleanFlagSchema,
});

export type SiteStockReportQuery = z.infer<typeof siteStockReportQuerySchema>;

export const siteStockReportRowSchema = z.object({
  siteId: uuidSchema,
  siteCode: z.string(),
  siteName: z.string(),
  city: z.string().optional(),
  status: siteStatusSchema,
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  categoryName: z.string(),
  unit: materialUnitSchema,
  onHandQty: decimalStringSchema,
  avgUnitCost: decimalStringSchema,
  inventoryValue: moneyStringSchema.nullable(),
  valuationAvailable: z.boolean(),
  updatedAt: z.string(),
});

export type SiteStockReportRow = z.infer<typeof siteStockReportRowSchema>;

export const siteStockReportResponseSchema = z.object({
  summary: z.object({
    totalSites: z.number().int().nonnegative(),
    totalRows: z.number().int().nonnegative(),
    totalsByUnit: z.array(unitQuantityTotalSchema),
    totalInventoryValue: moneyStringSchema.nullable(),
    valuationComplete: z.boolean(),
    unavailableValuationBalanceCount: z.number().int().nonnegative(),
  }),
  data: z.array(siteStockReportRowSchema),
  meta: paginationMetaSchema,
});

export type SiteStockReportResponse = z.infer<typeof siteStockReportResponseSchema>;

// ---------------------------------------------------------------------------
// 4. Material Consumption Report
// ---------------------------------------------------------------------------

export const materialConsumptionReportQuerySchema = paginationQuerySchema.extend({
  siteId: uuidSchema.optional(),
  materialId: uuidSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});

export type MaterialConsumptionReportQuery = z.infer<typeof materialConsumptionReportQuerySchema>;

export const consumptionByMaterialSummarySchema = z.object({
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  unit: materialUnitSchema,
  totalQuantity: decimalStringSchema,
  recordCount: z.number().int().nonnegative(),
});

export const consumptionBySiteSummarySchema = z.object({
  siteId: uuidSchema,
  siteCode: z.string(),
  siteName: z.string(),
  recordCount: z.number().int().nonnegative(),
  totalsByUnit: z.array(unitQuantityTotalSchema),
});

export const materialConsumptionReportRowSchema = z.object({
  siteId: uuidSchema,
  siteCode: z.string(),
  siteName: z.string(),
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  unit: materialUnitSchema,
  totalConsumedQuantity: decimalStringSchema,
  recordCount: z.number().int().nonnegative(),
  firstConsumptionDate: isoDateSchema,
  lastConsumptionDate: isoDateSchema,
});

export type MaterialConsumptionReportRow = z.infer<typeof materialConsumptionReportRowSchema>;

export const materialConsumptionReportResponseSchema = z.object({
  summary: z.object({
    totalRecords: z.number().int().nonnegative(),
    totalLines: z.number().int().nonnegative(),
    totalsByUnit: z.array(unitQuantityTotalSchema),
    byMaterial: z.array(consumptionByMaterialSummarySchema),
    bySite: z.array(consumptionBySiteSummarySchema),
  }),
  data: z.array(materialConsumptionReportRowSchema),
  meta: paginationMetaSchema,
});

export type MaterialConsumptionReportResponse = z.infer<
  typeof materialConsumptionReportResponseSchema
>;

// ---------------------------------------------------------------------------
// 5. Returns and Wastage Report
// ---------------------------------------------------------------------------

export const returnsWastageReportQuerySchema = paginationQuerySchema.extend({
  siteId: uuidSchema.optional(),
  warehouseId: uuidSchema.optional(),
  materialId: uuidSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});

export type ReturnsWastageReportQuery = z.infer<typeof returnsWastageReportQuerySchema>;

export const returnsWastageMaterialSummarySchema = z.object({
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  unit: materialUnitSchema,
  returnedQuantity: decimalStringSchema,
  wastedQuantity: decimalStringSchema,
  totalQuantity: decimalStringSchema,
});

export const returnsWastageSiteSummarySchema = z.object({
  siteId: uuidSchema,
  siteCode: z.string(),
  siteName: z.string(),
  returnRecordCount: z.number().int().nonnegative(),
  wastageRecordCount: z.number().int().nonnegative(),
  returnedTotalsByUnit: z.array(unitQuantityTotalSchema),
  wastedTotalsByUnit: z.array(unitQuantityTotalSchema),
});

export const returnsWastageReportRowSchema = z.object({
  siteId: uuidSchema,
  siteCode: z.string(),
  siteName: z.string(),
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  unit: materialUnitSchema,
  returnedQuantity: decimalStringSchema,
  wastedQuantity: decimalStringSchema,
  totalQuantity: decimalStringSchema,
  returnRecordCount: z.number().int().nonnegative(),
  wastageRecordCount: z.number().int().nonnegative(),
});

export type ReturnsWastageReportRow = z.infer<typeof returnsWastageReportRowSchema>;

export const returnsWastageReportResponseSchema = z.object({
  summary: z.object({
    totalReturnRecords: z.number().int().nonnegative(),
    totalWastageRecords: z.number().int().nonnegative(),
    returnedTotalsByUnit: z.array(unitQuantityTotalSchema),
    wastedTotalsByUnit: z.array(unitQuantityTotalSchema),
    byMaterial: z.array(returnsWastageMaterialSummarySchema),
    bySite: z.array(returnsWastageSiteSummarySchema),
  }),
  data: z.array(returnsWastageReportRowSchema),
  meta: paginationMetaSchema,
});

export type ReturnsWastageReportResponse = z.infer<typeof returnsWastageReportResponseSchema>;

// ---------------------------------------------------------------------------
// 6. Purchase and Goods Receipt Report
// ---------------------------------------------------------------------------

export const purchaseGoodsReceiptReportQuerySchema = paginationQuerySchema.extend({
  supplierId: uuidSchema.optional(),
  status: purchaseOrderStatusSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});

export type PurchaseGoodsReceiptReportQuery = z.infer<typeof purchaseGoodsReceiptReportQuerySchema>;

export const currencyValueTotalSchema = z.object({
  currencyCode: currencyCodeSchema,
  totalOrderedValue: moneyStringSchema,
  totalReceivedValue: moneyStringSchema,
});

export const supplierPurchaseReportSummarySchema = z.object({
  supplierId: uuidSchema,
  supplierCode: z.string(),
  supplierName: z.string(),
  purchaseOrderCount: z.number().int().nonnegative(),
  goodsReceiptCount: z.number().int().nonnegative(),
  orderedTotalsByUnit: z.array(unitQuantityTotalSchema),
  receivedTotalsByUnit: z.array(unitQuantityTotalSchema),
  remainingTotalsByUnit: z.array(unitQuantityTotalSchema),
  totalsByCurrency: z.array(currencyValueTotalSchema),
});

export const purchaseReportItemSchema = z.object({
  purchaseOrderItemId: uuidSchema,
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  unit: materialUnitSchema,
  orderedQuantity: decimalStringSchema,
  receivedQuantity: decimalStringSchema,
  remainingQuantity: decimalStringSchema,
  unitCost: decimalStringSchema,
  lineTotal: moneyStringSchema,
});

export const purchaseGoodsReceiptReportRowSchema = z.object({
  purchaseOrderId: uuidSchema,
  poNumber: z.string(),
  supplierId: uuidSchema,
  supplierCode: z.string(),
  supplierName: z.string(),
  destinationLocationType: locationTypeSchema,
  destinationLocationId: uuidSchema,
  destinationCode: z.string(),
  destinationName: z.string(),
  orderDate: isoDateSchema,
  expectedDeliveryDate: isoDateSchema.optional(),
  status: purchaseOrderStatusSchema,
  currencyCode: currencyCodeSchema,
  subtotal: moneyStringSchema,
  receivedValue: moneyStringSchema,
  goodsReceiptCount: z.number().int().nonnegative(),
  orderedTotalsByUnit: z.array(unitQuantityTotalSchema),
  receivedTotalsByUnit: z.array(unitQuantityTotalSchema),
  remainingTotalsByUnit: z.array(unitQuantityTotalSchema),
  items: z.array(purchaseReportItemSchema),
});

export type PurchaseGoodsReceiptReportRow = z.infer<typeof purchaseGoodsReceiptReportRowSchema>;

export const purchaseGoodsReceiptReportResponseSchema = z.object({
  summary: z.object({
    totalPurchaseOrders: z.number().int().nonnegative(),
    totalGoodsReceipts: z.number().int().nonnegative(),
    statusCounts: z.object({
      DRAFT: z.number().int().nonnegative(),
      ORDERED: z.number().int().nonnegative(),
      PARTIALLY_RECEIVED: z.number().int().nonnegative(),
      RECEIVED: z.number().int().nonnegative(),
      CANCELLED: z.number().int().nonnegative(),
    }),
    orderedTotalsByUnit: z.array(unitQuantityTotalSchema),
    receivedTotalsByUnit: z.array(unitQuantityTotalSchema),
    remainingTotalsByUnit: z.array(unitQuantityTotalSchema),
    totalsByCurrency: z.array(currencyValueTotalSchema),
    supplierSummary: z.array(supplierPurchaseReportSummarySchema),
  }),
  data: z.array(purchaseGoodsReceiptReportRowSchema),
  meta: paginationMetaSchema,
});

export type PurchaseGoodsReceiptReportResponse = z.infer<
  typeof purchaseGoodsReceiptReportResponseSchema
>;

// ---------------------------------------------------------------------------
// 7. Stock Movement Report (deduplicated transfers & returns)
// ---------------------------------------------------------------------------

export const REPORT_MOVEMENT_ACTIVITY_TYPES = [
  'OPENING',
  'STOCK_IN',
  'STOCK_OUT',
  'GRN_IN',
  'ISSUE_OUT',
  'TRANSFER',
  'RETURN',
  'WASTAGE',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'REVERSAL',
] as const;

export const reportMovementActivityTypeSchema = z.enum(REPORT_MOVEMENT_ACTIVITY_TYPES);
export type ReportMovementActivityType = z.infer<typeof reportMovementActivityTypeSchema>;

export const stockMovementReportQuerySchema = paginationQuerySchema.extend({
  materialId: uuidSchema.optional(),
  locationType: locationTypeSchema.optional(),
  warehouseId: uuidSchema.optional(),
  siteId: uuidSchema.optional(),
  activityType: reportMovementActivityTypeSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
});

export type StockMovementReportQuery = z.infer<typeof stockMovementReportQuerySchema>;

export const movementTypeUnitTotalSchema = z.object({
  activityType: reportMovementActivityTypeSchema,
  unit: materialUnitSchema,
  totalQuantity: decimalStringSchema,
  entryCount: z.number().int().nonnegative(),
});

export const stockMovementReportRowSchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  activityDate: isoDateSchema,
  activityType: reportMovementActivityTypeSchema,
  referenceType: z.string(),
  referenceId: z.string(),
  referenceNumber: z.string().nullable(),
  materialId: uuidSchema,
  materialCode: z.string(),
  materialName: z.string(),
  unit: materialUnitSchema,
  quantity: decimalStringSchema,
  sourceLocation: locationRefSchema.nullable(),
  destinationLocation: locationRefSchema.nullable(),
  reason: z.string(),
  note: z.string(),
});

export type StockMovementReportRow = z.infer<typeof stockMovementReportRowSchema>;

export const stockMovementReportResponseSchema = z.object({
  summary: z.object({
    totalEntries: z.number().int().nonnegative(),
    countsByType: z.array(
      z.object({
        activityType: reportMovementActivityTypeSchema,
        count: z.number().int().nonnegative(),
      }),
    ),
    totalsByTypeAndUnit: z.array(movementTypeUnitTotalSchema),
    inflowTotalsByUnit: z.array(unitQuantityTotalSchema),
    outflowTotalsByUnit: z.array(unitQuantityTotalSchema),
    transferTotalsByUnit: z.array(unitQuantityTotalSchema),
    returnTotalsByUnit: z.array(unitQuantityTotalSchema),
  }),
  data: z.array(stockMovementReportRowSchema),
  meta: paginationMetaSchema,
});

export type StockMovementReportResponse = z.infer<typeof stockMovementReportResponseSchema>;

// ---------------------------------------------------------------------------
// 8. Report Export Contracts (CSV / Excel .xlsx)
// ---------------------------------------------------------------------------

export const REPORT_EXPORT_FORMATS = ['csv', 'xlsx'] as const;
export const reportExportFormatSchema = z.enum(REPORT_EXPORT_FORMATS);
export type ReportExportFormat = z.infer<typeof reportExportFormatSchema>;

export const REPORT_EXPORT_SLUGS = [
  'stock-summary',
  'warehouse-stock',
  'site-stock',
  'material-consumption',
  'returns-wastage',
  'purchases-goods-receipts',
  'stock-movements',
] as const;
export type ReportExportSlug = (typeof REPORT_EXPORT_SLUGS)[number];

export const stockSummaryExportQuerySchema = stockSummaryReportQuerySchema.extend({
  format: reportExportFormatSchema,
});
export const warehouseStockExportQuerySchema = warehouseStockReportQuerySchema.extend({
  format: reportExportFormatSchema,
});
export const siteStockExportQuerySchema = siteStockReportQuerySchema.extend({
  format: reportExportFormatSchema,
});
export const materialConsumptionExportQuerySchema = materialConsumptionReportQuerySchema.extend({
  format: reportExportFormatSchema,
});
export const returnsWastageExportQuerySchema = returnsWastageReportQuerySchema.extend({
  format: reportExportFormatSchema,
});
export const purchaseGoodsReceiptExportQuerySchema = purchaseGoodsReceiptReportQuerySchema.extend({
  format: reportExportFormatSchema,
});
export const stockMovementExportQuerySchema = stockMovementReportQuerySchema.extend({
  format: reportExportFormatSchema,
});
