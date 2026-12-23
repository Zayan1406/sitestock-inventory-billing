import type {
  LocationType,
  MaterialConsumptionReportQuery,
  MaterialConsumptionReportResponse,
  MeasurementUnit,
  PurchaseGoodsReceiptReportQuery,
  PurchaseGoodsReceiptReportResponse,
  ReportMovementActivityType,
  ReturnsWastageReportQuery,
  ReturnsWastageReportResponse,
  SiteStockReportQuery,
  SiteStockReportResponse,
  StockMovementReportQuery,
  StockMovementReportResponse,
  StockSummaryReportQuery,
  StockSummaryReportResponse,
  WarehouseStockReportQuery,
  WarehouseStockReportResponse,
} from '@inventory/shared';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { calculateLineTotal, sumMoneyTotals } from '../../lib/money.js';
import { paginate } from '../../lib/pagination.js';
import {
  addQuantities,
  compareQuantities,
  formatDecimalQuantity,
  parseDecimalQuantity,
} from '../../lib/quantity.js';
import type { DataStore, StockBalance } from '../../store/index.js';
import { resolveLocationFilter } from '../inventory/inventory.service.js';

interface LocationRef {
  locationType: LocationType;
  locationId: string;
  locationCode: string;
  locationName: string;
}

function assertDateRange(fromDate?: string, toDate?: string): void {
  if (fromDate && toDate && fromDate > toDate) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'fromDate cannot be later than toDate', {
      fromDate,
      toDate,
    });
  }
}

function groupQuantitiesByUnit(
  entries: ReadonlyArray<{ unit: MeasurementUnit; quantity: string }>,
): Array<{ unit: MeasurementUnit; totalQuantity: string }> {
  const totals = new Map<MeasurementUnit, string>();
  for (const entry of entries) {
    const current = totals.get(entry.unit) ?? '0.0000';
    totals.set(entry.unit, addQuantities(current, entry.quantity));
  }
  return Array.from(totals.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([unit, totalQuantity]) => ({ unit, totalQuantity }));
}

function computeBalanceValuation(balances: readonly StockBalance[]): {
  inventoryValue: string | null;
  valuationComplete: boolean;
  unavailableValuationBalanceCount: number;
} {
  let unavailableCount = 0;
  const lineValues: string[] = [];

  for (const balance of balances) {
    const qtyScaled = parseDecimalQuantity(balance.onHandQty);
    if (qtyScaled === 0n) {
      continue;
    }
    const costScaled = parseDecimalQuantity(balance.avgUnitCost);
    if (costScaled === 0n) {
      unavailableCount += 1;
      continue;
    }
    lineValues.push(calculateLineTotal(balance.onHandQty, balance.avgUnitCost));
  }

  const valuationComplete = unavailableCount === 0;
  return {
    inventoryValue: valuationComplete ? sumMoneyTotals(lineValues) : null,
    valuationComplete,
    unavailableValuationBalanceCount: unavailableCount,
  };
}

function computeWeightedAvgCost(balances: readonly StockBalance[]): string | null {
  let totalQty = 0n;
  let totalWeightedCost = 0n;

  for (const balance of balances) {
    const qtyScaled = parseDecimalQuantity(balance.onHandQty);
    if (qtyScaled === 0n) {
      continue;
    }
    const costScaled = parseDecimalQuantity(balance.avgUnitCost);
    if (costScaled === 0n) {
      return null;
    }
    totalQty += qtyScaled;
    totalWeightedCost += qtyScaled * costScaled;
  }

  if (totalQty === 0n) {
    return null;
  }

  const rounded = (totalWeightedCost + totalQty / 2n) / totalQty;
  return formatDecimalQuantity(rounded);
}

function evaluateBalanceLineValue(balance: StockBalance): {
  inventoryValue: string | null;
  valuationAvailable: boolean;
} {
  const qtyScaled = parseDecimalQuantity(balance.onHandQty);
  if (qtyScaled === 0n) {
    return { inventoryValue: '0.00', valuationAvailable: true };
  }
  const costScaled = parseDecimalQuantity(balance.avgUnitCost);
  if (costScaled === 0n) {
    return { inventoryValue: null, valuationAvailable: false };
  }
  return {
    inventoryValue: calculateLineTotal(balance.onHandQty, balance.avgUnitCost),
    valuationAvailable: true,
  };
}

function buildLocationResolver(store: DataStore): (type: LocationType, id: string) => LocationRef {
  const warehouseById = new Map(store.warehouses.list().map((w) => [w.id, w]));
  const siteById = new Map(store.sites.list().map((s) => [s.id, s]));

  return (type, id) => {
    if (type === 'WAREHOUSE') {
      const wh = warehouseById.get(id);
      return {
        locationType: 'WAREHOUSE',
        locationId: id,
        locationCode: wh?.warehouseCode ?? 'UNKNOWN',
        locationName: wh?.name ?? 'Unknown Warehouse',
      };
    }
    const site = siteById.get(id);
    return {
      locationType: 'SITE',
      locationId: id,
      locationCode: site?.siteCode ?? 'UNKNOWN',
      locationName: site?.name ?? 'Unknown Site',
    };
  };
}

function matchesSearch(needle: string | undefined, fields: readonly string[]): boolean {
  if (!needle) return true;
  const term = needle.trim().toLowerCase();
  if (term === '') return true;
  return fields.some((field) => field.toLowerCase().includes(term));
}

// ---------------------------------------------------------------------------
// 1. Stock Summary Report
// ---------------------------------------------------------------------------

export function getStockSummaryReport(
  store: DataStore,
  query: StockSummaryReportQuery,
): StockSummaryReportResponse {
  const categoryById = new Map(store.materialCategories.list().map((c) => [c.id, c]));
  const balancesByMaterial = new Map<string, StockBalance[]>();

  for (const balance of store.stockBalances.list()) {
    const existing = balancesByMaterial.get(balance.materialId);
    if (existing) {
      existing.push(balance);
    } else {
      balancesByMaterial.set(balance.materialId, [balance]);
    }
  }

  const includeZeroStock = query.includeZeroStock ?? false;

  const filteredMaterials = store.materials.findAll((material) => {
    if (query.categoryId && material.categoryId !== query.categoryId) return false;
    if (query.unit && material.unit !== query.unit) return false;
    if (!matchesSearch(query.q, [material.materialCode, material.name])) return false;
    return true;
  });

  const allRows = [];
  const matchedBalances: StockBalance[] = [];

  for (const material of filteredMaterials) {
    const balances = balancesByMaterial.get(material.id) ?? [];
    let totalQuantity = '0.0000';
    let positiveLocationCount = 0;

    for (const balance of balances) {
      totalQuantity = addQuantities(totalQuantity, balance.onHandQty);
      if (parseDecimalQuantity(balance.onHandQty) > 0n) {
        positiveLocationCount += 1;
      }
    }

    if (!includeZeroStock && parseDecimalQuantity(totalQuantity) === 0n) {
      continue;
    }

    matchedBalances.push(...balances);
    const valuation = computeBalanceValuation(balances);
    const isLowStock =
      material.isActive &&
      material.reorderLevel !== undefined &&
      compareQuantities(totalQuantity, material.reorderLevel) <= 0;

    allRows.push({
      materialId: material.id,
      materialCode: material.materialCode,
      materialName: material.name,
      categoryId: material.categoryId,
      categoryName: categoryById.get(material.categoryId)?.name ?? 'Unknown Category',
      unit: material.unit,
      isActive: material.isActive,
      ...(material.reorderLevel !== undefined ? { reorderLevel: material.reorderLevel } : {}),
      totalQuantity,
      locationCount: positiveLocationCount,
      weightedAvgUnitCost: computeWeightedAvgCost(balances),
      inventoryValue: valuation.inventoryValue,
      valuationComplete: valuation.valuationComplete,
      isLowStock,
    });
  }

  const sortField = query.sort ?? 'materialCode';
  const sortDirection = query.order === 'desc' ? -1 : 1;
  allRows.sort((a, b) => {
    if (sortField === 'totalQuantity') {
      return (
        compareQuantities(a.totalQuantity, b.totalQuantity) * sortDirection ||
        a.materialCode.localeCompare(b.materialCode)
      );
    }
    if (sortField === 'materialName') {
      return (
        a.materialName.localeCompare(b.materialName) * sortDirection ||
        a.materialCode.localeCompare(b.materialCode)
      );
    }
    return a.materialCode.localeCompare(b.materialCode) * sortDirection;
  });

  const overallValuation = computeBalanceValuation(matchedBalances);
  const paginated = paginate(allRows, query.page, query.limit);

  return {
    summary: {
      totalMaterials: allRows.length,
      trackedStockBalances: matchedBalances.length,
      totalsByUnit: groupQuantitiesByUnit(
        allRows.map((row) => ({ unit: row.unit, quantity: row.totalQuantity })),
      ),
      totalInventoryValue: overallValuation.inventoryValue,
      valuationComplete: overallValuation.valuationComplete,
      unavailableValuationBalanceCount: overallValuation.unavailableValuationBalanceCount,
    },
    ...paginated,
  };
}

// ---------------------------------------------------------------------------
// 2. Warehouse Stock Report
// ---------------------------------------------------------------------------

export function getWarehouseStockReport(
  store: DataStore,
  query: WarehouseStockReportQuery,
): WarehouseStockReportResponse {
  if (query.warehouseId && !store.warehouses.exists(query.warehouseId)) {
    throw new NotFoundError('Warehouse', query.warehouseId);
  }

  const warehouseById = new Map(store.warehouses.list().map((w) => [w.id, w]));
  const materialById = new Map(store.materials.list().map((m) => [m.id, m]));
  const categoryById = new Map(store.materialCategories.list().map((c) => [c.id, c]));
  const includeZeroStock = query.includeZeroStock ?? false;

  const matchedBalances: StockBalance[] = [];
  const rows = [];

  for (const balance of store.stockBalances.list()) {
    if (balance.locationType !== 'WAREHOUSE') continue;
    if (query.warehouseId && balance.locationId !== query.warehouseId) continue;
    if (query.materialId && balance.materialId !== query.materialId) continue;
    if (query.unit && balance.unit !== query.unit) continue;
    if (!includeZeroStock && parseDecimalQuantity(balance.onHandQty) === 0n) continue;

    const warehouse = warehouseById.get(balance.locationId);
    const material = materialById.get(balance.materialId);
    const warehouseCode = warehouse?.warehouseCode ?? 'UNKNOWN';
    const warehouseName = warehouse?.name ?? 'Unknown Warehouse';
    const materialCode = material?.materialCode ?? 'UNKNOWN';
    const materialName = material?.name ?? 'Unknown Material';

    if (!matchesSearch(query.q, [warehouseCode, warehouseName, materialCode, materialName])) {
      continue;
    }

    matchedBalances.push(balance);
    const lineValuation = evaluateBalanceLineValue(balance);

    rows.push({
      warehouseId: balance.locationId,
      warehouseCode,
      warehouseName,
      ...(warehouse?.city !== undefined ? { city: warehouse.city } : {}),
      isActive: warehouse?.isActive ?? false,
      materialId: balance.materialId,
      materialCode,
      materialName,
      categoryName: material
        ? (categoryById.get(material.categoryId)?.name ?? 'Unknown Category')
        : 'Unknown Category',
      unit: balance.unit,
      onHandQty: balance.onHandQty,
      avgUnitCost: balance.avgUnitCost,
      inventoryValue: lineValuation.inventoryValue,
      valuationAvailable: lineValuation.valuationAvailable,
      updatedAt: balance.updatedAt,
    });
  }

  const sortDirection = query.order === 'desc' ? -1 : 1;
  rows.sort(
    (a, b) =>
      a.warehouseCode.localeCompare(b.warehouseCode) * sortDirection ||
      a.materialCode.localeCompare(b.materialCode) * sortDirection,
  );

  const valuation = computeBalanceValuation(matchedBalances);
  const distinctWarehouses = new Set(rows.map((r) => r.warehouseId));
  const paginated = paginate(rows, query.page, query.limit);

  return {
    summary: {
      totalWarehouses: distinctWarehouses.size,
      totalRows: rows.length,
      totalsByUnit: groupQuantitiesByUnit(
        rows.map((r) => ({ unit: r.unit, quantity: r.onHandQty })),
      ),
      totalInventoryValue: valuation.inventoryValue,
      valuationComplete: valuation.valuationComplete,
      unavailableValuationBalanceCount: valuation.unavailableValuationBalanceCount,
    },
    ...paginated,
  };
}

// ---------------------------------------------------------------------------
// 3. Site Stock Report
// ---------------------------------------------------------------------------

export function getSiteStockReport(
  store: DataStore,
  query: SiteStockReportQuery,
  scope?: { allowedSiteIds?: readonly string[] },
): SiteStockReportResponse {
  if (query.siteId && !store.sites.exists(query.siteId)) {
    throw new NotFoundError('Site', query.siteId);
  }

  const allowedSet = scope?.allowedSiteIds ? new Set(scope.allowedSiteIds) : undefined;
  const siteById = new Map(store.sites.list().map((s) => [s.id, s]));
  const materialById = new Map(store.materials.list().map((m) => [m.id, m]));
  const categoryById = new Map(store.materialCategories.list().map((c) => [c.id, c]));
  const includeZeroStock = query.includeZeroStock ?? false;

  const matchedBalances: StockBalance[] = [];
  const rows = [];

  for (const balance of store.stockBalances.list()) {
    if (balance.locationType !== 'SITE') continue;
    if (allowedSet && !allowedSet.has(balance.locationId)) continue;
    if (query.siteId && balance.locationId !== query.siteId) continue;
    if (query.materialId && balance.materialId !== query.materialId) continue;
    if (query.unit && balance.unit !== query.unit) continue;
    if (!includeZeroStock && parseDecimalQuantity(balance.onHandQty) === 0n) continue;

    const site = siteById.get(balance.locationId);
    const material = materialById.get(balance.materialId);
    const siteCode = site?.siteCode ?? 'UNKNOWN';
    const siteName = site?.name ?? 'Unknown Site';
    const materialCode = material?.materialCode ?? 'UNKNOWN';
    const materialName = material?.name ?? 'Unknown Material';

    if (!matchesSearch(query.q, [siteCode, siteName, materialCode, materialName])) {
      continue;
    }

    matchedBalances.push(balance);
    const lineValuation = evaluateBalanceLineValue(balance);

    rows.push({
      siteId: balance.locationId,
      siteCode,
      siteName,
      ...(site?.city !== undefined ? { city: site.city } : {}),
      status: site?.status ?? 'COMPLETED',
      materialId: balance.materialId,
      materialCode,
      materialName,
      categoryName: material
        ? (categoryById.get(material.categoryId)?.name ?? 'Unknown Category')
        : 'Unknown Category',
      unit: balance.unit,
      onHandQty: balance.onHandQty,
      avgUnitCost: balance.avgUnitCost,
      inventoryValue: lineValuation.inventoryValue,
      valuationAvailable: lineValuation.valuationAvailable,
      updatedAt: balance.updatedAt,
    });
  }

  const sortDirection = query.order === 'desc' ? -1 : 1;
  rows.sort(
    (a, b) =>
      a.siteCode.localeCompare(b.siteCode) * sortDirection ||
      a.materialCode.localeCompare(b.materialCode) * sortDirection,
  );

  const valuation = computeBalanceValuation(matchedBalances);
  const distinctSites = new Set(rows.map((r) => r.siteId));
  const paginated = paginate(rows, query.page, query.limit);

  return {
    summary: {
      totalSites: distinctSites.size,
      totalRows: rows.length,
      totalsByUnit: groupQuantitiesByUnit(
        rows.map((r) => ({ unit: r.unit, quantity: r.onHandQty })),
      ),
      totalInventoryValue: valuation.inventoryValue,
      valuationComplete: valuation.valuationComplete,
      unavailableValuationBalanceCount: valuation.unavailableValuationBalanceCount,
    },
    ...paginated,
  };
}

// ---------------------------------------------------------------------------
// 4. Material Consumption Report
// ---------------------------------------------------------------------------

export function getMaterialConsumptionReport(
  store: DataStore,
  query: MaterialConsumptionReportQuery,
  scope?: { allowedSiteIds?: readonly string[] },
): MaterialConsumptionReportResponse {
  assertDateRange(query.fromDate, query.toDate);
  if (query.siteId && !store.sites.exists(query.siteId)) {
    throw new NotFoundError('Site', query.siteId);
  }

  const allowedSet = scope?.allowedSiteIds ? new Set(scope.allowedSiteIds) : undefined;
  const siteById = new Map(store.sites.list().map((s) => [s.id, s]));

  interface GroupRow {
    siteId: string;
    siteCode: string;
    siteName: string;
    materialId: string;
    materialCode: string;
    materialName: string;
    unit: MeasurementUnit;
    totalConsumedQuantity: string;
    recordIds: Set<string>;
    firstConsumptionDate: string;
    lastConsumptionDate: string;
  }

  const groupedBySiteMaterial = new Map<string, GroupRow>();
  const matchedRecordIds = new Set<string>();
  const matchedLineUnits: Array<{ unit: MeasurementUnit; quantity: string }> = [];
  const materialTotals = new Map<
    string,
    {
      materialId: string;
      materialCode: string;
      materialName: string;
      unit: MeasurementUnit;
      totalQuantity: string;
      recordIds: Set<string>;
    }
  >();
  const siteTotals = new Map<
    string,
    {
      siteId: string;
      siteCode: string;
      siteName: string;
      recordIds: Set<string>;
      entries: Array<{ unit: MeasurementUnit; quantity: string }>;
    }
  >();

  let totalLines = 0;

  for (const record of store.materialConsumptions.list()) {
    if (allowedSet && !allowedSet.has(record.siteId)) continue;
    if (query.siteId && record.siteId !== query.siteId) continue;
    if (query.fromDate && record.consumptionDate < query.fromDate) continue;
    if (query.toDate && record.consumptionDate > query.toDate) continue;

    const site = siteById.get(record.siteId);
    const siteCode = site?.siteCode ?? 'UNKNOWN';
    const siteName = site?.name ?? 'Unknown Site';

    for (const item of record.items) {
      if (query.materialId && item.materialId !== query.materialId) continue;
      if (
        !matchesSearch(query.q, [
          siteCode,
          siteName,
          item.materialCodeSnapshot,
          item.materialNameSnapshot,
          record.consumptionNumber,
        ])
      ) {
        continue;
      }

      totalLines += 1;
      matchedRecordIds.add(record.id);
      matchedLineUnits.push({ unit: item.unit, quantity: item.consumedQuantity });

      const key = `${record.siteId}:${item.materialId}`;
      const existingGroup = groupedBySiteMaterial.get(key);
      if (existingGroup) {
        existingGroup.totalConsumedQuantity = addQuantities(
          existingGroup.totalConsumedQuantity,
          item.consumedQuantity,
        );
        existingGroup.recordIds.add(record.id);
        if (record.consumptionDate < existingGroup.firstConsumptionDate) {
          existingGroup.firstConsumptionDate = record.consumptionDate;
        }
        if (record.consumptionDate > existingGroup.lastConsumptionDate) {
          existingGroup.lastConsumptionDate = record.consumptionDate;
        }
      } else {
        groupedBySiteMaterial.set(key, {
          siteId: record.siteId,
          siteCode,
          siteName,
          materialId: item.materialId,
          materialCode: item.materialCodeSnapshot,
          materialName: item.materialNameSnapshot,
          unit: item.unit,
          totalConsumedQuantity: addQuantities('0.0000', item.consumedQuantity),
          recordIds: new Set([record.id]),
          firstConsumptionDate: record.consumptionDate,
          lastConsumptionDate: record.consumptionDate,
        });
      }

      const existingMaterial = materialTotals.get(item.materialId);
      if (existingMaterial) {
        existingMaterial.totalQuantity = addQuantities(
          existingMaterial.totalQuantity,
          item.consumedQuantity,
        );
        existingMaterial.recordIds.add(record.id);
      } else {
        materialTotals.set(item.materialId, {
          materialId: item.materialId,
          materialCode: item.materialCodeSnapshot,
          materialName: item.materialNameSnapshot,
          unit: item.unit,
          totalQuantity: addQuantities('0.0000', item.consumedQuantity),
          recordIds: new Set([record.id]),
        });
      }

      const existingSite = siteTotals.get(record.siteId);
      if (existingSite) {
        existingSite.recordIds.add(record.id);
        existingSite.entries.push({ unit: item.unit, quantity: item.consumedQuantity });
      } else {
        siteTotals.set(record.siteId, {
          siteId: record.siteId,
          siteCode,
          siteName,
          recordIds: new Set([record.id]),
          entries: [{ unit: item.unit, quantity: item.consumedQuantity }],
        });
      }
    }
  }

  const rows = Array.from(groupedBySiteMaterial.values()).map((row) => ({
    siteId: row.siteId,
    siteCode: row.siteCode,
    siteName: row.siteName,
    materialId: row.materialId,
    materialCode: row.materialCode,
    materialName: row.materialName,
    unit: row.unit,
    totalConsumedQuantity: row.totalConsumedQuantity,
    recordCount: row.recordIds.size,
    firstConsumptionDate: row.firstConsumptionDate,
    lastConsumptionDate: row.lastConsumptionDate,
  }));

  const sortDirection = query.order === 'desc' ? -1 : 1;
  rows.sort(
    (a, b) =>
      a.siteCode.localeCompare(b.siteCode) * sortDirection ||
      a.materialCode.localeCompare(b.materialCode) * sortDirection,
  );

  const paginated = paginate(rows, query.page, query.limit);

  return {
    summary: {
      totalRecords: matchedRecordIds.size,
      totalLines,
      totalsByUnit: groupQuantitiesByUnit(matchedLineUnits),
      byMaterial: Array.from(materialTotals.values())
        .map((m) => ({
          materialId: m.materialId,
          materialCode: m.materialCode,
          materialName: m.materialName,
          unit: m.unit,
          totalQuantity: m.totalQuantity,
          recordCount: m.recordIds.size,
        }))
        .sort((a, b) => a.materialCode.localeCompare(b.materialCode)),
      bySite: Array.from(siteTotals.values())
        .map((s) => ({
          siteId: s.siteId,
          siteCode: s.siteCode,
          siteName: s.siteName,
          recordCount: s.recordIds.size,
          totalsByUnit: groupQuantitiesByUnit(s.entries),
        }))
        .sort((a, b) => a.siteCode.localeCompare(b.siteCode)),
    },
    ...paginated,
  };
}

// ---------------------------------------------------------------------------
// 5. Returns and Wastage Report
// ---------------------------------------------------------------------------

export function getReturnsWastageReport(
  store: DataStore,
  query: ReturnsWastageReportQuery,
  scope?: { allowedSiteIds?: readonly string[] },
): ReturnsWastageReportResponse {
  assertDateRange(query.fromDate, query.toDate);
  if (query.siteId && !store.sites.exists(query.siteId)) {
    throw new NotFoundError('Site', query.siteId);
  }
  if (query.warehouseId && !store.warehouses.exists(query.warehouseId)) {
    throw new NotFoundError('Warehouse', query.warehouseId);
  }

  const allowedSet = scope?.allowedSiteIds ? new Set(scope.allowedSiteIds) : undefined;
  const siteById = new Map(store.sites.list().map((s) => [s.id, s]));

  interface CombinedRow {
    siteId: string;
    siteCode: string;
    siteName: string;
    materialId: string;
    materialCode: string;
    materialName: string;
    unit: MeasurementUnit;
    returnedQuantity: string;
    wastedQuantity: string;
    returnRecordIds: Set<string>;
    wastageRecordIds: Set<string>;
  }

  const combinedRows = new Map<string, CombinedRow>();
  const matchedReturnIds = new Set<string>();
  const matchedWastageIds = new Set<string>();
  const returnedEntries: Array<{ unit: MeasurementUnit; quantity: string }> = [];
  const wastedEntries: Array<{ unit: MeasurementUnit; quantity: string }> = [];

  const byMaterialMap = new Map<
    string,
    {
      materialId: string;
      materialCode: string;
      materialName: string;
      unit: MeasurementUnit;
      returnedQuantity: string;
      wastedQuantity: string;
    }
  >();

  const bySiteMap = new Map<
    string,
    {
      siteId: string;
      siteCode: string;
      siteName: string;
      returnRecordIds: Set<string>;
      wastageRecordIds: Set<string>;
      returnedEntries: Array<{ unit: MeasurementUnit; quantity: string }>;
      wastedEntries: Array<{ unit: MeasurementUnit; quantity: string }>;
    }
  >();

  const ensureRow = (
    siteId: string,
    siteCode: string,
    siteName: string,
    materialId: string,
    materialCode: string,
    materialName: string,
    unit: MeasurementUnit,
  ): CombinedRow => {
    const key = `${siteId}:${materialId}`;
    let row = combinedRows.get(key);
    if (!row) {
      row = {
        siteId,
        siteCode,
        siteName,
        materialId,
        materialCode,
        materialName,
        unit,
        returnedQuantity: '0.0000',
        wastedQuantity: '0.0000',
        returnRecordIds: new Set(),
        wastageRecordIds: new Set(),
      };
      combinedRows.set(key, row);
    }
    return row;
  };

  const ensureMaterial = (
    materialId: string,
    materialCode: string,
    materialName: string,
    unit: MeasurementUnit,
  ) => {
    let entry = byMaterialMap.get(materialId);
    if (!entry) {
      entry = {
        materialId,
        materialCode,
        materialName,
        unit,
        returnedQuantity: '0.0000',
        wastedQuantity: '0.0000',
      };
      byMaterialMap.set(materialId, entry);
    }
    return entry;
  };

  const ensureSite = (siteId: string, siteCode: string, siteName: string) => {
    let entry = bySiteMap.get(siteId);
    if (!entry) {
      entry = {
        siteId,
        siteCode,
        siteName,
        returnRecordIds: new Set(),
        wastageRecordIds: new Set(),
        returnedEntries: [],
        wastedEntries: [],
      };
      bySiteMap.set(siteId, entry);
    }
    return entry;
  };

  for (const ret of store.materialReturns.list()) {
    if (allowedSet && !allowedSet.has(ret.sourceSiteId)) continue;
    if (query.siteId && ret.sourceSiteId !== query.siteId) continue;
    if (query.warehouseId && ret.destinationWarehouseId !== query.warehouseId) continue;
    if (query.fromDate && ret.returnDate < query.fromDate) continue;
    if (query.toDate && ret.returnDate > query.toDate) continue;

    const site = siteById.get(ret.sourceSiteId);
    const siteCode = site?.siteCode ?? 'UNKNOWN';
    const siteName = site?.name ?? 'Unknown Site';

    for (const item of ret.items) {
      if (query.materialId && item.materialId !== query.materialId) continue;
      if (
        !matchesSearch(query.q, [
          siteCode,
          siteName,
          item.materialCodeSnapshot,
          item.materialNameSnapshot,
          ret.returnNumber,
        ])
      ) {
        continue;
      }

      matchedReturnIds.add(ret.id);
      returnedEntries.push({ unit: item.unit, quantity: item.returnedQuantity });

      const row = ensureRow(
        ret.sourceSiteId,
        siteCode,
        siteName,
        item.materialId,
        item.materialCodeSnapshot,
        item.materialNameSnapshot,
        item.unit,
      );
      row.returnedQuantity = addQuantities(row.returnedQuantity, item.returnedQuantity);
      row.returnRecordIds.add(ret.id);

      const mat = ensureMaterial(
        item.materialId,
        item.materialCodeSnapshot,
        item.materialNameSnapshot,
        item.unit,
      );
      mat.returnedQuantity = addQuantities(mat.returnedQuantity, item.returnedQuantity);

      const siteEntry = ensureSite(ret.sourceSiteId, siteCode, siteName);
      siteEntry.returnRecordIds.add(ret.id);
      siteEntry.returnedEntries.push({ unit: item.unit, quantity: item.returnedQuantity });
    }
  }

  // When warehouseId filter is supplied, wastage records have no warehouse destination so exclude them.
  if (!query.warehouseId) {
    for (const was of store.materialWastages.list()) {
      if (allowedSet && !allowedSet.has(was.siteId)) continue;
      if (query.siteId && was.siteId !== query.siteId) continue;
      if (query.fromDate && was.wastageDate < query.fromDate) continue;
      if (query.toDate && was.wastageDate > query.toDate) continue;

      const site = siteById.get(was.siteId);
      const siteCode = site?.siteCode ?? 'UNKNOWN';
      const siteName = site?.name ?? 'Unknown Site';

      for (const item of was.items) {
        if (query.materialId && item.materialId !== query.materialId) continue;
        if (
          !matchesSearch(query.q, [
            siteCode,
            siteName,
            item.materialCodeSnapshot,
            item.materialNameSnapshot,
            was.wastageNumber,
          ])
        ) {
          continue;
        }

        matchedWastageIds.add(was.id);
        wastedEntries.push({ unit: item.unit, quantity: item.wastedQuantity });

        const row = ensureRow(
          was.siteId,
          siteCode,
          siteName,
          item.materialId,
          item.materialCodeSnapshot,
          item.materialNameSnapshot,
          item.unit,
        );
        row.wastedQuantity = addQuantities(row.wastedQuantity, item.wastedQuantity);
        row.wastageRecordIds.add(was.id);

        const mat = ensureMaterial(
          item.materialId,
          item.materialCodeSnapshot,
          item.materialNameSnapshot,
          item.unit,
        );
        mat.wastedQuantity = addQuantities(mat.wastedQuantity, item.wastedQuantity);

        const siteEntry = ensureSite(was.siteId, siteCode, siteName);
        siteEntry.wastageRecordIds.add(was.id);
        siteEntry.wastedEntries.push({ unit: item.unit, quantity: item.wastedQuantity });
      }
    }
  }

  const rows = Array.from(combinedRows.values()).map((row) => ({
    siteId: row.siteId,
    siteCode: row.siteCode,
    siteName: row.siteName,
    materialId: row.materialId,
    materialCode: row.materialCode,
    materialName: row.materialName,
    unit: row.unit,
    returnedQuantity: row.returnedQuantity,
    wastedQuantity: row.wastedQuantity,
    totalQuantity: addQuantities(row.returnedQuantity, row.wastedQuantity),
    returnRecordCount: row.returnRecordIds.size,
    wastageRecordCount: row.wastageRecordIds.size,
  }));

  const sortDirection = query.order === 'desc' ? -1 : 1;
  rows.sort(
    (a, b) =>
      a.siteCode.localeCompare(b.siteCode) * sortDirection ||
      a.materialCode.localeCompare(b.materialCode) * sortDirection,
  );

  const paginated = paginate(rows, query.page, query.limit);

  return {
    summary: {
      totalReturnRecords: matchedReturnIds.size,
      totalWastageRecords: matchedWastageIds.size,
      returnedTotalsByUnit: groupQuantitiesByUnit(returnedEntries),
      wastedTotalsByUnit: groupQuantitiesByUnit(wastedEntries),
      byMaterial: Array.from(byMaterialMap.values())
        .map((m) => ({
          ...m,
          totalQuantity: addQuantities(m.returnedQuantity, m.wastedQuantity),
        }))
        .sort((a, b) => a.materialCode.localeCompare(b.materialCode)),
      bySite: Array.from(bySiteMap.values())
        .map((s) => ({
          siteId: s.siteId,
          siteCode: s.siteCode,
          siteName: s.siteName,
          returnRecordCount: s.returnRecordIds.size,
          wastageRecordCount: s.wastageRecordIds.size,
          returnedTotalsByUnit: groupQuantitiesByUnit(s.returnedEntries),
          wastedTotalsByUnit: groupQuantitiesByUnit(s.wastedEntries),
        }))
        .sort((a, b) => a.siteCode.localeCompare(b.siteCode)),
    },
    ...paginated,
  };
}

// ---------------------------------------------------------------------------
// 6. Purchase and Goods Receipt Report
// ---------------------------------------------------------------------------

function groupCurrencyTotals(
  entries: ReadonlyArray<{ currencyCode: string; orderedValue: string; receivedValue: string }>,
): Array<{ currencyCode: string; totalOrderedValue: string; totalReceivedValue: string }> {
  const byCurrency = new Map<string, { ordered: string[]; received: string[] }>();
  for (const entry of entries) {
    let bucket = byCurrency.get(entry.currencyCode);
    if (!bucket) {
      bucket = { ordered: [], received: [] };
      byCurrency.set(entry.currencyCode, bucket);
    }
    bucket.ordered.push(entry.orderedValue);
    bucket.received.push(entry.receivedValue);
  }
  return Array.from(byCurrency.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currencyCode, bucket]) => ({
      currencyCode,
      totalOrderedValue: sumMoneyTotals(bucket.ordered),
      totalReceivedValue: sumMoneyTotals(bucket.received),
    }));
}

export function getPurchaseGoodsReceiptReport(
  store: DataStore,
  query: PurchaseGoodsReceiptReportQuery,
  scope?: { warehouseOnly?: boolean; allowedSiteIds?: readonly string[] },
): PurchaseGoodsReceiptReportResponse {
  assertDateRange(query.fromDate, query.toDate);
  if (query.supplierId && !store.suppliers.exists(query.supplierId)) {
    throw new NotFoundError('Supplier', query.supplierId);
  }

  const allowedSet = scope?.allowedSiteIds ? new Set(scope.allowedSiteIds) : undefined;
  const supplierById = new Map(store.suppliers.list().map((s) => [s.id, s]));
  const resolveLocation = buildLocationResolver(store);

  const grnCountByPo = new Map<string, number>();
  for (const grn of store.goodsReceipts.list()) {
    if (scope?.warehouseOnly && grn.destinationLocationType !== 'WAREHOUSE') continue;
    if (
      allowedSet &&
      (grn.destinationLocationType !== 'SITE' || !allowedSet.has(grn.destinationLocationId))
    ) {
      continue;
    }
    grnCountByPo.set(grn.purchaseOrderId, (grnCountByPo.get(grn.purchaseOrderId) ?? 0) + 1);
  }

  const statusCounts = {
    DRAFT: 0,
    ORDERED: 0,
    PARTIALLY_RECEIVED: 0,
    RECEIVED: 0,
    CANCELLED: 0,
  };

  let totalGoodsReceipts = 0;
  const allOrderedEntries: Array<{ unit: MeasurementUnit; quantity: string }> = [];
  const allReceivedEntries: Array<{ unit: MeasurementUnit; quantity: string }> = [];
  const allRemainingEntries: Array<{ unit: MeasurementUnit; quantity: string }> = [];
  const allCurrencyEntries: Array<{
    currencyCode: string;
    orderedValue: string;
    receivedValue: string;
  }> = [];

  const supplierBuckets = new Map<
    string,
    {
      supplierId: string;
      supplierCode: string;
      supplierName: string;
      purchaseOrderCount: number;
      goodsReceiptCount: number;
      orderedEntries: Array<{ unit: MeasurementUnit; quantity: string }>;
      receivedEntries: Array<{ unit: MeasurementUnit; quantity: string }>;
      remainingEntries: Array<{ unit: MeasurementUnit; quantity: string }>;
      currencyEntries: Array<{
        currencyCode: string;
        orderedValue: string;
        receivedValue: string;
      }>;
    }
  >();

  const rows = [];

  for (const po of store.purchaseOrders.list()) {
    if (scope?.warehouseOnly && po.destinationLocationType !== 'WAREHOUSE') continue;
    if (
      allowedSet &&
      (po.destinationLocationType !== 'SITE' || !allowedSet.has(po.destinationLocationId))
    ) {
      continue;
    }
    if (query.supplierId && po.supplierId !== query.supplierId) continue;
    if (query.status && po.status !== query.status) continue;
    if (query.fromDate && po.orderDate < query.fromDate) continue;
    if (query.toDate && po.orderDate > query.toDate) continue;

    const supplier = supplierById.get(po.supplierId);
    const supplierCode = supplier?.supplierCode ?? 'UNKNOWN';
    const supplierName = supplier?.name ?? 'Unknown Supplier';

    const searchFields = [
      po.poNumber,
      supplierCode,
      supplierName,
      ...po.items.flatMap((i) => [i.materialCodeSnapshot, i.materialNameSnapshot]),
    ];
    if (!matchesSearch(query.q, searchFields)) continue;

    const destination = resolveLocation(po.destinationLocationType, po.destinationLocationId);
    const poGrnCount = grnCountByPo.get(po.id) ?? 0;

    statusCounts[po.status] += 1;
    totalGoodsReceipts += poGrnCount;

    const poOrderedEntries = po.items.map((i) => ({ unit: i.unit, quantity: i.orderedQuantity }));
    const poReceivedEntries = po.items.map((i) => ({ unit: i.unit, quantity: i.receivedQuantity }));
    const poRemainingEntries = po.items.map((i) => ({
      unit: i.unit,
      quantity: i.remainingQuantity,
    }));
    const poReceivedValue = sumMoneyTotals(
      po.items.map((i) => calculateLineTotal(i.receivedQuantity, i.unitCost)),
    );

    allOrderedEntries.push(...poOrderedEntries);
    allReceivedEntries.push(...poReceivedEntries);
    allRemainingEntries.push(...poRemainingEntries);
    allCurrencyEntries.push({
      currencyCode: po.currencyCode,
      orderedValue: po.subtotal,
      receivedValue: poReceivedValue,
    });

    let supplierBucket = supplierBuckets.get(po.supplierId);
    if (!supplierBucket) {
      supplierBucket = {
        supplierId: po.supplierId,
        supplierCode,
        supplierName,
        purchaseOrderCount: 0,
        goodsReceiptCount: 0,
        orderedEntries: [],
        receivedEntries: [],
        remainingEntries: [],
        currencyEntries: [],
      };
      supplierBuckets.set(po.supplierId, supplierBucket);
    }
    supplierBucket.purchaseOrderCount += 1;
    supplierBucket.goodsReceiptCount += poGrnCount;
    supplierBucket.orderedEntries.push(...poOrderedEntries);
    supplierBucket.receivedEntries.push(...poReceivedEntries);
    supplierBucket.remainingEntries.push(...poRemainingEntries);
    supplierBucket.currencyEntries.push({
      currencyCode: po.currencyCode,
      orderedValue: po.subtotal,
      receivedValue: poReceivedValue,
    });

    rows.push({
      purchaseOrderId: po.id,
      poNumber: po.poNumber,
      supplierId: po.supplierId,
      supplierCode,
      supplierName,
      destinationLocationType: po.destinationLocationType,
      destinationLocationId: po.destinationLocationId,
      destinationCode: destination.locationCode,
      destinationName: destination.locationName,
      orderDate: po.orderDate,
      ...(po.expectedDeliveryDate !== undefined
        ? { expectedDeliveryDate: po.expectedDeliveryDate }
        : {}),
      status: po.status,
      currencyCode: po.currencyCode,
      subtotal: po.subtotal,
      receivedValue: poReceivedValue,
      goodsReceiptCount: poGrnCount,
      orderedTotalsByUnit: groupQuantitiesByUnit(poOrderedEntries),
      receivedTotalsByUnit: groupQuantitiesByUnit(poReceivedEntries),
      remainingTotalsByUnit: groupQuantitiesByUnit(poRemainingEntries),
      items: po.items.map((item) => ({
        purchaseOrderItemId: item.id,
        materialId: item.materialId,
        materialCode: item.materialCodeSnapshot,
        materialName: item.materialNameSnapshot,
        unit: item.unit,
        orderedQuantity: item.orderedQuantity,
        receivedQuantity: item.receivedQuantity,
        remainingQuantity: item.remainingQuantity,
        unitCost: item.unitCost,
        lineTotal: item.lineTotal,
      })),
    });
  }

  const sortDirection = query.order === 'asc' ? 1 : -1;
  rows.sort(
    (a, b) =>
      a.orderDate.localeCompare(b.orderDate) * sortDirection ||
      a.poNumber.localeCompare(b.poNumber) * sortDirection,
  );

  const paginated = paginate(rows, query.page, query.limit);

  return {
    summary: {
      totalPurchaseOrders: rows.length,
      totalGoodsReceipts,
      statusCounts,
      orderedTotalsByUnit: groupQuantitiesByUnit(allOrderedEntries),
      receivedTotalsByUnit: groupQuantitiesByUnit(allReceivedEntries),
      remainingTotalsByUnit: groupQuantitiesByUnit(allRemainingEntries),
      totalsByCurrency: groupCurrencyTotals(allCurrencyEntries),
      supplierSummary: Array.from(supplierBuckets.values())
        .map((s) => ({
          supplierId: s.supplierId,
          supplierCode: s.supplierCode,
          supplierName: s.supplierName,
          purchaseOrderCount: s.purchaseOrderCount,
          goodsReceiptCount: s.goodsReceiptCount,
          orderedTotalsByUnit: groupQuantitiesByUnit(s.orderedEntries),
          receivedTotalsByUnit: groupQuantitiesByUnit(s.receivedEntries),
          remainingTotalsByUnit: groupQuantitiesByUnit(s.remainingEntries),
          totalsByCurrency: groupCurrencyTotals(s.currencyEntries),
        }))
        .sort((a, b) => a.supplierCode.localeCompare(b.supplierCode)),
    },
    ...paginated,
  };
}

// ---------------------------------------------------------------------------
// 7. Stock Movement Report (deduplicated paired transfers & returns)
// ---------------------------------------------------------------------------

interface InternalMovementEntry {
  id: string;
  timestamp: string;
  activityDate: string;
  activityType: ReportMovementActivityType;
  direction: 'IN' | 'OUT' | 'INTERNAL';
  referenceType: string;
  referenceId: string;
  referenceNumber: string | null;
  materialId: string;
  materialCode: string;
  materialName: string;
  unit: MeasurementUnit;
  quantity: string;
  sourceLocation: LocationRef | null;
  destinationLocation: LocationRef | null;
  reason: string;
  note: string;
}

function matchesLocation(
  entry: InternalMovementEntry,
  locationType: LocationType | undefined,
  locationId: string | undefined,
): boolean {
  if (!locationType && !locationId) return true;
  const candidates = [entry.sourceLocation, entry.destinationLocation].filter(
    (loc): loc is LocationRef => loc !== null,
  );
  return candidates.some((loc) => {
    if (locationType && loc.locationType !== locationType) return false;
    if (locationId && loc.locationId !== locationId) return false;
    return true;
  });
}

export function getStockMovementReport(
  store: DataStore,
  query: StockMovementReportQuery,
  scope?: { warehouseOnly?: boolean; allowedSiteIds?: readonly string[] },
): StockMovementReportResponse {
  assertDateRange(query.fromDate, query.toDate);
  const locationFilter = resolveLocationFilter({
    locationType: query.locationType,
    warehouseId: query.warehouseId,
    siteId: query.siteId,
  });

  const allowedSet = scope?.allowedSiteIds ? new Set(scope.allowedSiteIds) : undefined;
  const materialById = new Map(store.materials.list().map((m) => [m.id, m]));
  const resolveLocation = buildLocationResolver(store);
  const entries: InternalMovementEntry[] = [];

  // 1. Standalone movements (exclude paired TRANSFER & RETURN legs to avoid double-counting)
  for (const movement of store.stockMovements.list()) {
    if (movement.referenceType === 'TRANSFER' || movement.referenceType === 'RETURN') {
      continue;
    }
    if (scope?.warehouseOnly && movement.locationType !== 'WAREHOUSE') {
      continue;
    }
    if (allowedSet && (movement.locationType !== 'SITE' || !allowedSet.has(movement.locationId))) {
      continue;
    }

    const material = materialById.get(movement.materialId);
    const locRef = resolveLocation(movement.locationType, movement.locationId);
    let activityType: ReportMovementActivityType;
    if (movement.referenceType === 'WASTAGE') {
      activityType = 'WASTAGE';
    } else if (
      movement.movementType === 'TRANSFER_IN' ||
      movement.movementType === 'TRANSFER_OUT'
    ) {
      activityType = 'TRANSFER';
    } else if (movement.movementType === 'RETURN_IN' || movement.movementType === 'RETURN_OUT') {
      activityType = 'RETURN';
    } else {
      activityType = movement.movementType;
    }

    entries.push({
      id: `MOV:${movement.id}`,
      timestamp: movement.createdAt,
      activityDate: movement.createdAt.slice(0, 10),
      activityType,
      direction: movement.direction,
      referenceType: movement.referenceType,
      referenceId: movement.referenceId,
      referenceNumber: movement.referenceNumber ?? null,
      materialId: movement.materialId,
      materialCode: material?.materialCode ?? 'UNKNOWN',
      materialName: material?.name ?? 'Unknown Material',
      unit: movement.unit,
      quantity: movement.quantity,
      sourceLocation: movement.direction === 'OUT' ? locRef : null,
      destinationLocation: movement.direction === 'IN' ? locRef : null,
      reason: movement.reason,
      note: movement.note,
    });
  }

  // 2. Single deduplicated entry per transfer
  for (const transfer of store.stockTransfers.list()) {
    if (
      scope?.warehouseOnly &&
      (transfer.sourceLocationType !== 'WAREHOUSE' ||
        transfer.destinationLocationType !== 'WAREHOUSE')
    ) {
      continue;
    }
    if (
      allowedSet &&
      (transfer.sourceLocationType !== 'SITE' ||
        transfer.destinationLocationType !== 'SITE' ||
        !allowedSet.has(transfer.sourceLocationId) ||
        !allowedSet.has(transfer.destinationLocationId))
    ) {
      continue;
    }
    const material = materialById.get(transfer.materialId);
    entries.push({
      id: `TRF:${transfer.id}`,
      timestamp: transfer.createdAt,
      activityDate: transfer.createdAt.slice(0, 10),
      activityType: 'TRANSFER',
      direction: 'INTERNAL',
      referenceType: 'TRANSFER',
      referenceId: transfer.id,
      referenceNumber: transfer.transferNumber,
      materialId: transfer.materialId,
      materialCode: material?.materialCode ?? 'UNKNOWN',
      materialName: material?.name ?? 'Unknown Material',
      unit: transfer.unit,
      quantity: transfer.quantity,
      sourceLocation: resolveLocation(transfer.sourceLocationType, transfer.sourceLocationId),
      destinationLocation: resolveLocation(
        transfer.destinationLocationType,
        transfer.destinationLocationId,
      ),
      reason: transfer.reason,
      note: transfer.notes ?? '',
    });
  }

  // 3. Single deduplicated entry per material return line item (all returns originate from a site)
  if (!scope?.warehouseOnly) {
    for (const ret of store.materialReturns.list()) {
      if (allowedSet && !allowedSet.has(ret.sourceSiteId)) {
        continue;
      }
      const sourceLocation = resolveLocation('SITE', ret.sourceSiteId);
      const destinationLocation = resolveLocation('WAREHOUSE', ret.destinationWarehouseId);

      for (const item of ret.items) {
        entries.push({
          id: `RET:${ret.id}:${item.id}`,
          timestamp: ret.createdAt,
          activityDate: ret.returnDate,
          activityType: 'RETURN',
          direction: 'INTERNAL',
          referenceType: 'RETURN',
          referenceId: ret.id,
          referenceNumber: ret.returnNumber,
          materialId: item.materialId,
          materialCode: item.materialCodeSnapshot,
          materialName: item.materialNameSnapshot,
          unit: item.unit,
          quantity: item.returnedQuantity,
          sourceLocation,
          destinationLocation,
          reason: ret.reason,
          note: ret.notes ?? '',
        });
      }
    }
  }

  const filtered = entries.filter((entry) => {
    if (query.materialId && entry.materialId !== query.materialId) return false;
    if (query.activityType && entry.activityType !== query.activityType) return false;
    if (query.fromDate && entry.activityDate < query.fromDate) return false;
    if (query.toDate && entry.activityDate > query.toDate) return false;
    if (!matchesLocation(entry, locationFilter.locationType, locationFilter.locationId)) {
      return false;
    }
    if (
      !matchesSearch(query.q, [
        entry.materialCode,
        entry.materialName,
        entry.referenceNumber ?? '',
        entry.reason,
        entry.note,
      ])
    ) {
      return false;
    }
    return true;
  });

  const sortDirection = query.order === 'asc' ? 1 : -1;
  filtered.sort(
    (a, b) =>
      a.timestamp.localeCompare(b.timestamp) * sortDirection ||
      a.id.localeCompare(b.id) * sortDirection,
  );

  const countByType = new Map<ReportMovementActivityType, number>();
  const totalsByTypeAndUnit = new Map<
    string,
    {
      activityType: ReportMovementActivityType;
      unit: MeasurementUnit;
      totalQuantity: string;
      entryCount: number;
    }
  >();
  const inflowEntries: Array<{ unit: MeasurementUnit; quantity: string }> = [];
  const outflowEntries: Array<{ unit: MeasurementUnit; quantity: string }> = [];
  const transferEntries: Array<{ unit: MeasurementUnit; quantity: string }> = [];
  const returnEntries: Array<{ unit: MeasurementUnit; quantity: string }> = [];

  for (const entry of filtered) {
    countByType.set(entry.activityType, (countByType.get(entry.activityType) ?? 0) + 1);

    const key = `${entry.activityType}:${entry.unit}`;
    const existing = totalsByTypeAndUnit.get(key);
    if (existing) {
      existing.totalQuantity = addQuantities(existing.totalQuantity, entry.quantity);
      existing.entryCount += 1;
    } else {
      totalsByTypeAndUnit.set(key, {
        activityType: entry.activityType,
        unit: entry.unit,
        totalQuantity: addQuantities('0.0000', entry.quantity),
        entryCount: 1,
      });
    }

    if (entry.activityType === 'TRANSFER') {
      transferEntries.push({ unit: entry.unit, quantity: entry.quantity });
    } else if (entry.activityType === 'RETURN') {
      returnEntries.push({ unit: entry.unit, quantity: entry.quantity });
    } else if (entry.direction === 'IN') {
      inflowEntries.push({ unit: entry.unit, quantity: entry.quantity });
    } else if (entry.direction === 'OUT') {
      outflowEntries.push({ unit: entry.unit, quantity: entry.quantity });
    }
  }

  const publicRows = filtered.map((entry) => ({
    id: entry.id,
    timestamp: entry.timestamp,
    activityDate: entry.activityDate,
    activityType: entry.activityType,
    referenceType: entry.referenceType,
    referenceId: entry.referenceId,
    referenceNumber: entry.referenceNumber,
    materialId: entry.materialId,
    materialCode: entry.materialCode,
    materialName: entry.materialName,
    unit: entry.unit,
    quantity: entry.quantity,
    sourceLocation: entry.sourceLocation,
    destinationLocation: entry.destinationLocation,
    reason: entry.reason,
    note: entry.note,
  }));

  const paginated = paginate(publicRows, query.page, query.limit);

  return {
    summary: {
      totalEntries: filtered.length,
      countsByType: Array.from(countByType.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([activityType, count]) => ({ activityType, count })),
      totalsByTypeAndUnit: Array.from(totalsByTypeAndUnit.values()).sort(
        (a, b) => a.activityType.localeCompare(b.activityType) || a.unit.localeCompare(b.unit),
      ),
      inflowTotalsByUnit: groupQuantitiesByUnit(inflowEntries),
      outflowTotalsByUnit: groupQuantitiesByUnit(outflowEntries),
      transferTotalsByUnit: groupQuantitiesByUnit(transferEntries),
      returnTotalsByUnit: groupQuantitiesByUnit(returnEntries),
    },
    ...paginated,
  };
}
