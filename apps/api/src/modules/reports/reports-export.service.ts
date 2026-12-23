import writeXlsxFile, { type Cell, type Row } from 'write-excel-file/node';
import {
  UNIT_DEFINITIONS,
  type MaterialConsumptionReportQuery,
  type PurchaseGoodsReceiptReportQuery,
  type ReportExportFormat,
  type ReportExportSlug,
  type ReturnsWastageReportQuery,
  type SiteStockReportQuery,
  type StockMovementReportQuery,
  type StockSummaryReportQuery,
  type WarehouseStockReportQuery,
} from '@inventory/shared';
import type { DataStore } from '../../store/index.js';
import {
  getMaterialConsumptionReport,
  getPurchaseGoodsReceiptReport,
  getReturnsWastageReport,
  getSiteStockReport,
  getStockMovementReport,
  getStockSummaryReport,
  getWarehouseStockReport,
} from './reports.service.js';

const EXPORT_PAGE_SIZE = 100;
const FORMULA_PREFIX_REGEX = /^[\t\r ]*[=+\-@\t\r]/;
const CSV_QUOTE_REGEX = /[",\r\n]/;

export interface ExportResult {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

export interface ExportTablePayload {
  slug: ReportExportSlug;
  title: string;
  sheetName: string;
  headers: string[];
  columnWidths: number[];
  rows: Array<Array<string | number>>;
  filters: Record<string, string | boolean | undefined>;
}

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) in both CSV and Excel exports.
 * Numeric decimal values remain untouched because they are strictly non-negative or integer counts.
 */
export function neutralizeFormula(value: string): string {
  if (FORMULA_PREFIX_REGEX.test(value)) {
    return `'${value}`;
  }
  return value;
}

function escapeCsvCell(value: string | number): string {
  if (typeof value === 'number') {
    return String(value);
  }
  const safe = neutralizeFormula(value);
  if (CSV_QUOTE_REGEX.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatFilterSummary(filters: Record<string, string | boolean | undefined>): string {
  const active = Object.entries(filters)
    .filter(([, v]) => v !== undefined && v !== '' && v !== false)
    .map(([k, v]) => `${k}=${String(v)}`);
  return active.length > 0 ? active.join('; ') : 'None (all records)';
}

function buildFilename(
  slug: ReportExportSlug,
  format: ReportExportFormat,
  isoTimestamp: string,
): string {
  const datePart = isoTimestamp.slice(0, 10);
  return `${slug}-${datePart}.${format}`;
}

export function buildCsvBuffer(payload: ExportTablePayload, generatedAt: string): Buffer {
  const lines: string[] = [
    [escapeCsvCell(payload.title)].join(','),
    [escapeCsvCell(`Generated At: ${generatedAt}`)].join(','),
    [escapeCsvCell('Storage Mode: In-Memory Demo')].join(','),
    [escapeCsvCell(`Filters: ${formatFilterSummary(payload.filters)}`)].join(','),
    '',
    payload.headers.map(escapeCsvCell).join(','),
  ];

  for (const row of payload.rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }

  // Prefix UTF-8 BOM so Excel opens Unicode symbols (₹, m³) properly.
  return Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
}

export async function buildXlsxBuffer(
  payload: ExportTablePayload,
  generatedAt: string,
): Promise<Buffer> {
  const sheetRows: Row[] = [
    [{ value: neutralizeFormula(payload.title), type: String, fontWeight: 'bold', fontSize: 13 }],
    [{ value: neutralizeFormula(`Generated At: ${generatedAt}`), type: String }],
    [{ value: 'Storage Mode: In-Memory Demo', type: String }],
    [
      {
        value: neutralizeFormula(`Filters: ${formatFilterSummary(payload.filters)}`),
        type: String,
      },
    ],
    [],
    payload.headers.map<Cell>((header) => ({
      value: neutralizeFormula(header),
      type: String,
      fontWeight: 'bold',
      backgroundColor: '#F1F5F9',
    })),
  ];

  for (const row of payload.rows) {
    sheetRows.push(
      row.map<Cell>((cell) => {
        if (typeof cell === 'number') {
          return { value: cell, type: Number };
        }
        // Keep exact decimal quantities, unit costs, and monetary totals as text strings
        // so Excel never introduces IEEE-754 rounding or scientific notation.
        return {
          value: neutralizeFormula(cell),
          type: String,
          format: '@',
        };
      }),
    );
  }

  return writeXlsxFile(sheetRows, {
    sheet: payload.sheetName,
    columns: payload.columnWidths.map((width) => ({ width })),
  }).toBuffer();
}

async function renderExport(
  payload: ExportTablePayload,
  format: ReportExportFormat,
): Promise<ExportResult> {
  const generatedAt = new Date().toISOString();
  const filename = buildFilename(payload.slug, format, generatedAt);

  if (format === 'csv') {
    return {
      buffer: buildCsvBuffer(payload, generatedAt),
      contentType: 'text/csv; charset=utf-8',
      filename,
    };
  }

  return {
    buffer: await buildXlsxBuffer(payload, generatedAt),
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    filename,
  };
}

function collectAllPages<T>(
  fetchPage: (
    page: number,
    limit: number,
  ) => {
    data: T[];
    meta: { totalPages: number };
  },
): T[] {
  const first = fetchPage(1, EXPORT_PAGE_SIZE);
  const items = [...first.data];
  for (let page = 2; page <= first.meta.totalPages; page += 1) {
    items.push(...fetchPage(page, EXPORT_PAGE_SIZE).data);
  }
  return items;
}

function formatUnitTotalsText(
  totals: ReadonlyArray<{ unit: keyof typeof UNIT_DEFINITIONS; totalQuantity: string }>,
): string {
  if (totals.length === 0) return '0.0000';
  return totals
    .map((entry) => `${entry.totalQuantity} ${UNIT_DEFINITIONS[entry.unit].symbol}`)
    .join('; ');
}

function formatCurrencyTotalsText(
  totals: ReadonlyArray<{
    currencyCode: string;
    totalOrderedValue: string;
    totalReceivedValue: string;
  }>,
  field: 'totalOrderedValue' | 'totalReceivedValue',
): string {
  if (totals.length === 0) return '0.00';
  return totals.map((entry) => `${entry.currencyCode} ${entry[field]}`).join('; ');
}

export async function exportStockSummaryReport(
  store: DataStore,
  query: StockSummaryReportQuery,
  format: ReportExportFormat,
): Promise<ExportResult> {
  const rows = collectAllPages((page, limit) =>
    getStockSummaryReport(store, { ...query, page, limit }),
  );

  return renderExport(
    {
      slug: 'stock-summary',
      title: 'Stock Summary Report',
      sheetName: 'Stock Summary',
      headers: [
        'Material Code',
        'Material Name',
        'Category',
        'Available Quantity',
        'Unit',
        'Unit Symbol',
        'Locations',
        'Weighted Avg Unit Cost (INR)',
        'Inventory Value (INR)',
        'Valuation Status',
        'Low Stock',
        'Active',
      ],
      columnWidths: [18, 30, 22, 18, 14, 12, 10, 24, 20, 16, 10, 10],
      filters: {
        q: query.q,
        categoryId: query.categoryId,
        unit: query.unit,
        includeZeroStock: query.includeZeroStock,
        sort: query.sort,
        order: query.order,
      },
      rows: rows.map((row) => [
        row.materialCode,
        row.materialName,
        row.categoryName,
        row.totalQuantity,
        row.unit,
        UNIT_DEFINITIONS[row.unit].symbol,
        row.locationCount,
        row.weightedAvgUnitCost ?? 'Unavailable',
        row.valuationComplete && row.inventoryValue !== null ? row.inventoryValue : 'Unavailable',
        row.valuationComplete ? 'Complete' : 'Unavailable',
        row.isLowStock ? 'Yes' : 'No',
        row.isActive ? 'Yes' : 'No',
      ]),
    },
    format,
  );
}

export async function exportWarehouseStockReport(
  store: DataStore,
  query: WarehouseStockReportQuery,
  format: ReportExportFormat,
): Promise<ExportResult> {
  const rows = collectAllPages((page, limit) =>
    getWarehouseStockReport(store, { ...query, page, limit }),
  );

  return renderExport(
    {
      slug: 'warehouse-stock',
      title: 'Warehouse Stock Report',
      sheetName: 'Warehouse Stock',
      headers: [
        'Warehouse Code',
        'Warehouse Name',
        'City',
        'Material Code',
        'Material Name',
        'Category',
        'On Hand Quantity',
        'Unit',
        'Avg Unit Cost (INR)',
        'Inventory Value (INR)',
        'Valuation Status',
        'Updated At',
      ],
      columnWidths: [16, 26, 16, 18, 30, 22, 18, 12, 20, 20, 16, 26],
      filters: {
        q: query.q,
        warehouseId: query.warehouseId,
        materialId: query.materialId,
        unit: query.unit,
        includeZeroStock: query.includeZeroStock,
        order: query.order,
      },
      rows: rows.map((row) => [
        row.warehouseCode,
        row.warehouseName,
        row.city ?? '',
        row.materialCode,
        row.materialName,
        row.categoryName,
        row.onHandQty,
        UNIT_DEFINITIONS[row.unit].symbol,
        row.valuationAvailable ? row.avgUnitCost : 'Unavailable',
        row.valuationAvailable && row.inventoryValue !== null ? row.inventoryValue : 'Unavailable',
        row.valuationAvailable ? 'Complete' : 'Unavailable',
        row.updatedAt,
      ]),
    },
    format,
  );
}

export async function exportSiteStockReport(
  store: DataStore,
  query: SiteStockReportQuery,
  format: ReportExportFormat,
): Promise<ExportResult> {
  const rows = collectAllPages((page, limit) =>
    getSiteStockReport(store, { ...query, page, limit }),
  );

  return renderExport(
    {
      slug: 'site-stock',
      title: 'Construction Site Stock Report',
      sheetName: 'Site Stock',
      headers: [
        'Site Code',
        'Site Name',
        'City',
        'Site Status',
        'Material Code',
        'Material Name',
        'Category',
        'On Hand Quantity',
        'Unit',
        'Avg Unit Cost (INR)',
        'Inventory Value (INR)',
        'Valuation Status',
        'Updated At',
      ],
      columnWidths: [16, 26, 16, 14, 18, 30, 22, 18, 12, 20, 20, 16, 26],
      filters: {
        q: query.q,
        siteId: query.siteId,
        materialId: query.materialId,
        unit: query.unit,
        includeZeroStock: query.includeZeroStock,
        order: query.order,
      },
      rows: rows.map((row) => [
        row.siteCode,
        row.siteName,
        row.city ?? '',
        row.status,
        row.materialCode,
        row.materialName,
        row.categoryName,
        row.onHandQty,
        UNIT_DEFINITIONS[row.unit].symbol,
        row.valuationAvailable ? row.avgUnitCost : 'Unavailable',
        row.valuationAvailable && row.inventoryValue !== null ? row.inventoryValue : 'Unavailable',
        row.valuationAvailable ? 'Complete' : 'Unavailable',
        row.updatedAt,
      ]),
    },
    format,
  );
}

export async function exportMaterialConsumptionReport(
  store: DataStore,
  query: MaterialConsumptionReportQuery,
  format: ReportExportFormat,
): Promise<ExportResult> {
  const rows = collectAllPages((page, limit) =>
    getMaterialConsumptionReport(store, { ...query, page, limit }),
  );

  return renderExport(
    {
      slug: 'material-consumption',
      title: 'Material Consumption Report',
      sheetName: 'Material Consumption',
      headers: [
        'Site Code',
        'Site Name',
        'Material Code',
        'Material Name',
        'Consumed Quantity',
        'Unit',
        'Record Count',
        'First Consumption Date',
        'Last Consumption Date',
      ],
      columnWidths: [16, 26, 18, 30, 18, 12, 12, 20, 20],
      filters: {
        q: query.q,
        siteId: query.siteId,
        materialId: query.materialId,
        fromDate: query.fromDate,
        toDate: query.toDate,
        order: query.order,
      },
      rows: rows.map((row) => [
        row.siteCode,
        row.siteName,
        row.materialCode,
        row.materialName,
        row.totalConsumedQuantity,
        UNIT_DEFINITIONS[row.unit].symbol,
        row.recordCount,
        row.firstConsumptionDate,
        row.lastConsumptionDate,
      ]),
    },
    format,
  );
}

export async function exportReturnsWastageReport(
  store: DataStore,
  query: ReturnsWastageReportQuery,
  format: ReportExportFormat,
): Promise<ExportResult> {
  const rows = collectAllPages((page, limit) =>
    getReturnsWastageReport(store, { ...query, page, limit }),
  );

  return renderExport(
    {
      slug: 'returns-wastage',
      title: 'Returns and Wastage Report',
      sheetName: 'Returns & Wastage',
      headers: [
        'Site Code',
        'Site Name',
        'Material Code',
        'Material Name',
        'Returned Quantity',
        'Wasted Quantity',
        'Combined Quantity',
        'Unit',
        'Return Records',
        'Wastage Records',
      ],
      columnWidths: [16, 26, 18, 30, 18, 18, 18, 12, 14, 14],
      filters: {
        q: query.q,
        siteId: query.siteId,
        warehouseId: query.warehouseId,
        materialId: query.materialId,
        fromDate: query.fromDate,
        toDate: query.toDate,
        order: query.order,
      },
      rows: rows.map((row) => [
        row.siteCode,
        row.siteName,
        row.materialCode,
        row.materialName,
        row.returnedQuantity,
        row.wastedQuantity,
        row.totalQuantity,
        UNIT_DEFINITIONS[row.unit].symbol,
        row.returnRecordCount,
        row.wastageRecordCount,
      ]),
    },
    format,
  );
}

export async function exportPurchasesGrnReport(
  store: DataStore,
  query: PurchaseGoodsReceiptReportQuery,
  format: ReportExportFormat,
  scope?: { warehouseOnly?: boolean },
): Promise<ExportResult> {
  const rows = collectAllPages((page, limit) =>
    getPurchaseGoodsReceiptReport(store, { ...query, page, limit }, scope),
  );

  return renderExport(
    {
      slug: 'purchases-goods-receipts',
      title: 'Purchase and Goods Receipt Report',
      sheetName: 'Purchases & GRNs',
      headers: [
        'PO Number',
        'Supplier Code',
        'Supplier Name',
        'Destination Type',
        'Destination Code',
        'Destination Name',
        'Order Date',
        'Expected Delivery Date',
        'Status',
        'Currency',
        'PO Subtotal',
        'Received Value',
        'GRN Count',
        'Ordered Quantities',
        'Received Quantities',
        'Remaining Quantities',
      ],
      columnWidths: [14, 14, 24, 16, 16, 24, 14, 20, 20, 10, 16, 16, 10, 24, 24, 24],
      filters: {
        q: query.q,
        supplierId: query.supplierId,
        status: query.status,
        fromDate: query.fromDate,
        toDate: query.toDate,
        order: query.order,
      },
      rows: rows.map((row) => [
        row.poNumber,
        row.supplierCode,
        row.supplierName,
        row.destinationLocationType,
        row.destinationCode,
        row.destinationName,
        row.orderDate,
        row.expectedDeliveryDate ?? '',
        row.status,
        row.currencyCode,
        row.subtotal,
        row.receivedValue,
        row.goodsReceiptCount,
        formatUnitTotalsText(row.orderedTotalsByUnit),
        formatUnitTotalsText(row.receivedTotalsByUnit),
        formatUnitTotalsText(row.remainingTotalsByUnit),
      ]),
    },
    format,
  );
}

export async function exportStockMovementsReport(
  store: DataStore,
  query: StockMovementReportQuery,
  format: ReportExportFormat,
  scope?: { warehouseOnly?: boolean },
): Promise<ExportResult> {
  const rows = collectAllPages((page, limit) =>
    getStockMovementReport(store, { ...query, page, limit }, scope),
  );

  return renderExport(
    {
      slug: 'stock-movements',
      title: 'Stock Movements Report (Deduplicated)',
      sheetName: 'Stock Movements',
      headers: [
        'Timestamp',
        'Activity Date',
        'Activity Type',
        'Material Code',
        'Material Name',
        'Quantity',
        'Unit',
        'Source Code',
        'Source Name',
        'Destination Code',
        'Destination Name',
        'Reference Type',
        'Reference Number',
        'Reason',
        'Note',
      ],
      columnWidths: [26, 14, 18, 18, 28, 16, 12, 14, 24, 16, 24, 16, 16, 26, 28],
      filters: {
        q: query.q,
        materialId: query.materialId,
        locationType: query.locationType,
        warehouseId: query.warehouseId,
        siteId: query.siteId,
        activityType: query.activityType,
        fromDate: query.fromDate,
        toDate: query.toDate,
        order: query.order,
      },
      rows: rows.map((row) => [
        row.timestamp,
        row.activityDate,
        row.activityType,
        row.materialCode,
        row.materialName,
        row.quantity,
        UNIT_DEFINITIONS[row.unit].symbol,
        row.sourceLocation?.locationCode ?? '',
        row.sourceLocation?.locationName ?? '',
        row.destinationLocation?.locationCode ?? '',
        row.destinationLocation?.locationName ?? '',
        row.referenceType,
        row.referenceNumber ?? '',
        row.reason,
        row.note,
      ]),
    },
    format,
  );
}

// Re-export helper so callers/tests can format currency summaries consistently if needed.
export { formatCurrencyTotalsText };
