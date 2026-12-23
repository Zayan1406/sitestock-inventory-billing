import type {
  DashboardSummaryResponse,
  LocationType,
  MeasurementUnit,
  PaginatedResponse,
  PurchaseSummaryResponse,
  RecentActivityItemDto,
  SiteStockResponse,
  UsageSummaryResponse,
  WarehouseStockResponse,
} from '@inventory/shared';
import { NotFoundError } from '../../lib/errors.js';
import { calculateLineTotal, sumMoneyTotals } from '../../lib/money.js';
import { paginate } from '../../lib/pagination.js';
import { addQuantities, parseDecimalQuantity } from '../../lib/quantity.js';
import type { DataStore, StockBalance } from '../../store/index.js';
import { getLowStockCandidates } from '../inventory/inventory-summary.service.js';

interface LocationRef {
  locationType: LocationType;
  locationId: string;
  locationCode: string;
  locationName: string;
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

function computeValuation(balances: readonly StockBalance[]): {
  inventoryValue: string | null;
  valuationComplete: boolean;
} {
  let valuationComplete = true;
  const lineValues: string[] = [];

  for (const balance of balances) {
    const qtyScaled = parseDecimalQuantity(balance.onHandQty);
    if (qtyScaled === 0n) {
      continue;
    }
    const costScaled = parseDecimalQuantity(balance.avgUnitCost);
    if (costScaled === 0n) {
      valuationComplete = false;
      continue;
    }
    lineValues.push(calculateLineTotal(balance.onHandQty, balance.avgUnitCost));
  }

  return {
    inventoryValue: valuationComplete ? sumMoneyTotals(lineValues) : null,
    valuationComplete,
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

export function getDashboardSummary(store: DataStore): DashboardSummaryResponse {
  const allBalances = store.stockBalances.list();
  const stockTotalsByUnit = groupQuantitiesByUnit(
    allBalances.map((b) => ({ unit: b.unit, quantity: b.onHandQty })),
  );
  const { inventoryValue, valuationComplete } = computeValuation(allBalances);
  const resolveLocation = buildLocationResolver(store);

  const lowStockItems = getLowStockCandidates(store).map((candidate) => ({
    materialId: candidate.materialId,
    materialCode: candidate.materialCode,
    materialName: candidate.materialName,
    unit: candidate.unit,
    availableQty: candidate.totalQty,
    reorderLevel: candidate.reorderLevel,
    locations: store.stockBalances.listByMaterial(candidate.materialId).map((balance) => ({
      ...resolveLocation(balance.locationType, balance.locationId),
      availableQty: balance.onHandQty,
      unit: balance.unit,
    })),
  }));

  return {
    inventoryOverview: {
      totalActiveMaterials: store.materials.findAll((m) => m.isActive).length,
      totalActiveSuppliers: store.suppliers.findAll((s) => s.isActive).length,
      totalActiveWarehouses: store.warehouses.findAll((w) => w.isActive).length,
      totalActiveSites: store.sites.findAll((s) => s.status === 'ACTIVE').length,
      trackedStockBalances: allBalances.length,
      stockTotalsByUnit,
      totalInventoryValue: inventoryValue,
      valuationComplete,
    },
    lowStockSummary: {
      totalLowStockMaterials: lowStockItems.length,
      items: lowStockItems,
    },
  };
}

export function getDashboardWarehouseStock(
  store: DataStore,
  warehouseId?: string,
): WarehouseStockResponse {
  if (warehouseId && !store.warehouses.exists(warehouseId)) {
    throw new NotFoundError('Warehouse', warehouseId);
  }

  const warehouses = warehouseId
    ? [store.warehouses.getById(warehouseId)!]
    : store.warehouses.findAll((w) => w.isActive);
  const materialById = new Map(store.materials.list().map((m) => [m.id, m]));

  const data = warehouses.map((wh) => {
    const balances = store.stockBalances.listByLocation('WAREHOUSE', wh.id);
    const { inventoryValue, valuationComplete } = computeValuation(balances);
    const materials = balances.map((balance) => {
      const material = materialById.get(balance.materialId);
      const qtyScaled = parseDecimalQuantity(balance.onHandQty);
      const costScaled = parseDecimalQuantity(balance.avgUnitCost);
      const lineValue =
        qtyScaled === 0n
          ? '0.00'
          : costScaled > 0n
            ? calculateLineTotal(balance.onHandQty, balance.avgUnitCost)
            : null;

      return {
        materialId: balance.materialId,
        materialCode: material?.materialCode ?? 'UNKNOWN',
        materialName: material?.name ?? 'Unknown Material',
        unit: balance.unit,
        onHandQty: balance.onHandQty,
        avgUnitCost: balance.avgUnitCost,
        inventoryValue: lineValue,
      };
    });

    return {
      warehouseId: wh.id,
      warehouseCode: wh.warehouseCode,
      warehouseName: wh.name,
      ...(wh.city !== undefined ? { city: wh.city } : {}),
      isActive: wh.isActive,
      distinctMaterialCount: new Set(balances.map((b) => b.materialId)).size,
      totalsByUnit: groupQuantitiesByUnit(
        balances.map((b) => ({ unit: b.unit, quantity: b.onHandQty })),
      ),
      inventoryValue,
      valuationComplete,
      materials,
    };
  });

  return { data };
}

export function getDashboardSiteStock(store: DataStore, siteId?: string): SiteStockResponse {
  if (siteId && !store.sites.exists(siteId)) {
    throw new NotFoundError('Site', siteId);
  }

  const sites = siteId
    ? [store.sites.getById(siteId)!]
    : store.sites.findAll((s) => s.status === 'ACTIVE');
  const materialById = new Map(store.materials.list().map((m) => [m.id, m]));

  const data = sites.map((site) => {
    const balances = store.stockBalances.listByLocation('SITE', site.id);
    const { inventoryValue, valuationComplete } = computeValuation(balances);
    const materials = balances.map((balance) => {
      const material = materialById.get(balance.materialId);
      const qtyScaled = parseDecimalQuantity(balance.onHandQty);
      const costScaled = parseDecimalQuantity(balance.avgUnitCost);
      const lineValue =
        qtyScaled === 0n
          ? '0.00'
          : costScaled > 0n
            ? calculateLineTotal(balance.onHandQty, balance.avgUnitCost)
            : null;

      return {
        materialId: balance.materialId,
        materialCode: material?.materialCode ?? 'UNKNOWN',
        materialName: material?.name ?? 'Unknown Material',
        unit: balance.unit,
        onHandQty: balance.onHandQty,
        avgUnitCost: balance.avgUnitCost,
        inventoryValue: lineValue,
      };
    });

    return {
      siteId: site.id,
      siteCode: site.siteCode,
      siteName: site.name,
      ...(site.city !== undefined ? { city: site.city } : {}),
      status: site.status,
      distinctMaterialCount: new Set(balances.map((b) => b.materialId)).size,
      totalsByUnit: groupQuantitiesByUnit(
        balances.map((b) => ({ unit: b.unit, quantity: b.onHandQty })),
      ),
      inventoryValue,
      valuationComplete,
      materials,
    };
  });

  return { data };
}

export function getDashboardPurchaseSummary(
  store: DataStore,
  recentLimit: number,
  scope?: { warehouseOnly?: boolean },
): PurchaseSummaryResponse {
  const allPos = scope?.warehouseOnly
    ? store.purchaseOrders.findAll((po) => po.destinationLocationType === 'WAREHOUSE')
    : store.purchaseOrders.list();
  const allGrns = scope?.warehouseOnly
    ? store.goodsReceipts.findAll((grn) => grn.destinationLocationType === 'WAREHOUSE')
    : store.goodsReceipts.list();

  let draft = 0;
  let ordered = 0;
  let partiallyReceived = 0;
  let received = 0;
  let cancelled = 0;

  for (const po of allPos) {
    switch (po.status) {
      case 'DRAFT':
        draft += 1;
        break;
      case 'ORDERED':
        ordered += 1;
        break;
      case 'PARTIALLY_RECEIVED':
        partiallyReceived += 1;
        break;
      case 'RECEIVED':
        received += 1;
        break;
      case 'CANCELLED':
        cancelled += 1;
        break;
    }
  }

  const recentPurchaseOrders = [...allPos]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.poNumber.localeCompare(a.poNumber))
    .slice(0, recentLimit);

  const recentGoodsReceipts = [...allGrns]
    .sort(
      (a, b) => b.createdAt.localeCompare(a.createdAt) || b.grnNumber.localeCompare(a.grnNumber),
    )
    .slice(0, recentLimit);

  return {
    totalPurchaseOrders: allPos.length,
    draftPurchaseOrders: draft,
    orderedPurchaseOrders: ordered,
    partiallyReceivedPurchaseOrders: partiallyReceived,
    receivedPurchaseOrders: received,
    cancelledPurchaseOrders: cancelled,
    totalGoodsReceipts: allGrns.length,
    recentPurchaseOrders,
    recentGoodsReceipts,
  };
}

function accumulateMaterialUsage(
  target: Map<
    string,
    {
      materialId: string;
      materialCode: string;
      materialName: string;
      unit: MeasurementUnit;
      totalQuantity: string;
    }
  >,
  item: {
    materialId: string;
    materialCodeSnapshot: string;
    materialNameSnapshot: string;
    unit: MeasurementUnit;
  },
  quantity: string,
): void {
  const existing = target.get(item.materialId);
  if (existing) {
    existing.totalQuantity = addQuantities(existing.totalQuantity, quantity);
    return;
  }
  target.set(item.materialId, {
    materialId: item.materialId,
    materialCode: item.materialCodeSnapshot,
    materialName: item.materialNameSnapshot,
    unit: item.unit,
    totalQuantity: addQuantities('0.0000', quantity),
  });
}

export function getDashboardUsageSummary(
  store: DataStore,
  options: { siteId?: string | undefined; limit: number },
): UsageSummaryResponse {
  if (options.siteId && !store.sites.exists(options.siteId)) {
    throw new NotFoundError('Site', options.siteId);
  }

  const consumptions = store.materialConsumptions.findAll(
    (c) => !options.siteId || c.siteId === options.siteId,
  );
  const returns = store.materialReturns.findAll(
    (r) => !options.siteId || r.sourceSiteId === options.siteId,
  );
  const wastages = store.materialWastages.findAll(
    (w) => !options.siteId || w.siteId === options.siteId,
  );

  const consumedMap = new Map<
    string,
    {
      materialId: string;
      materialCode: string;
      materialName: string;
      unit: MeasurementUnit;
      totalQuantity: string;
    }
  >();
  const returnedMap = new Map<
    string,
    {
      materialId: string;
      materialCode: string;
      materialName: string;
      unit: MeasurementUnit;
      totalQuantity: string;
    }
  >();
  const wastedMap = new Map<
    string,
    {
      materialId: string;
      materialCode: string;
      materialName: string;
      unit: MeasurementUnit;
      totalQuantity: string;
    }
  >();

  for (const c of consumptions) {
    for (const item of c.items) {
      accumulateMaterialUsage(consumedMap, item, item.consumedQuantity);
    }
  }
  for (const r of returns) {
    for (const item of r.items) {
      accumulateMaterialUsage(returnedMap, item, item.returnedQuantity);
    }
  }
  for (const w of wastages) {
    for (const item of w.items) {
      accumulateMaterialUsage(wastedMap, item, item.wastedQuantity);
    }
  }

  const sites = options.siteId ? [store.sites.getById(options.siteId)!] : store.sites.list();

  const siteUsage = sites.map((site) => {
    const siteConsumptions = consumptions.filter((c) => c.siteId === site.id);
    const siteReturns = returns.filter((r) => r.sourceSiteId === site.id);
    const siteWastages = wastages.filter((w) => w.siteId === site.id);

    return {
      siteId: site.id,
      siteCode: site.siteCode,
      siteName: site.name,
      consumptionCount: siteConsumptions.length,
      returnCount: siteReturns.length,
      wastageCount: siteWastages.length,
      consumedTotalsByUnit: groupQuantitiesByUnit(
        siteConsumptions.flatMap((c) =>
          c.items.map((item) => ({ unit: item.unit, quantity: item.consumedQuantity })),
        ),
      ),
      returnedTotalsByUnit: groupQuantitiesByUnit(
        siteReturns.flatMap((r) =>
          r.items.map((item) => ({ unit: item.unit, quantity: item.returnedQuantity })),
        ),
      ),
      wastedTotalsByUnit: groupQuantitiesByUnit(
        siteWastages.flatMap((w) =>
          w.items.map((item) => ({ unit: item.unit, quantity: item.wastedQuantity })),
        ),
      ),
    };
  });

  const sortByCode = <T extends { materialCode: string }>(arr: T[]) =>
    arr.sort((a, b) => a.materialCode.localeCompare(b.materialCode));

  return {
    totalConsumptions: consumptions.length,
    totalReturns: returns.length,
    totalWastages: wastages.length,
    consumedByMaterial: sortByCode(Array.from(consumedMap.values())),
    returnedByMaterial: sortByCode(Array.from(returnedMap.values())),
    wastedByMaterial: sortByCode(Array.from(wastedMap.values())),
    siteUsage,
    recentConsumptions: [...consumptions]
      .sort(
        (a, b) =>
          b.createdAt.localeCompare(a.createdAt) ||
          b.consumptionNumber.localeCompare(a.consumptionNumber),
      )
      .slice(0, options.limit),
    recentReturns: [...returns]
      .sort(
        (a, b) =>
          b.createdAt.localeCompare(a.createdAt) || b.returnNumber.localeCompare(a.returnNumber),
      )
      .slice(0, options.limit),
    recentWastages: [...wastages]
      .sort(
        (a, b) =>
          b.createdAt.localeCompare(a.createdAt) || b.wastageNumber.localeCompare(a.wastageNumber),
      )
      .slice(0, options.limit),
  };
}

/**
 * Returns chronological recent inventory activity (newest first), combining paired
 * TRANSFER_OUT/IN and RETURN OUT/IN movements into single business-level entries
 * so paired operations are never double-counted.
 */
export function getDashboardRecentActivity(
  store: DataStore,
  page: number,
  limit: number,
  scope?: { warehouseOnly?: boolean },
): PaginatedResponse<RecentActivityItemDto> {
  const materialById = new Map(store.materials.list().map((m) => [m.id, m]));
  const resolveLocation = buildLocationResolver(store);
  const activities: RecentActivityItemDto[] = [];

  // 1. Standalone movements (exclude paired TRANSFER and RETURN legs to avoid double-counting)
  for (const movement of store.stockMovements.list()) {
    if (movement.referenceType === 'TRANSFER' || movement.referenceType === 'RETURN') {
      continue;
    }
    if (scope?.warehouseOnly && movement.locationType !== 'WAREHOUSE') {
      continue;
    }

    const material = materialById.get(movement.materialId);
    const locRef = resolveLocation(movement.locationType, movement.locationId);

    activities.push({
      id: `MOV:${movement.id}`,
      timestamp: movement.createdAt,
      activityType: movement.movementType,
      materialId: movement.materialId,
      materialCode: material?.materialCode ?? 'UNKNOWN',
      materialName: material?.name ?? 'Unknown Material',
      quantity: movement.quantity,
      unit: movement.unit,
      sourceLocation: movement.direction === 'OUT' ? locRef : null,
      destinationLocation: movement.direction === 'IN' ? locRef : null,
      referenceNumber: movement.referenceNumber ?? null,
      referenceType: movement.referenceType,
      referenceId: movement.referenceId,
    });
  }

  // 2. Single combined entry per stock transfer
  for (const transfer of store.stockTransfers.list()) {
    if (
      scope?.warehouseOnly &&
      (transfer.sourceLocationType !== 'WAREHOUSE' ||
        transfer.destinationLocationType !== 'WAREHOUSE')
    ) {
      continue;
    }
    const material = materialById.get(transfer.materialId);
    activities.push({
      id: `TRF:${transfer.id}`,
      timestamp: transfer.createdAt,
      activityType: 'TRANSFER',
      materialId: transfer.materialId,
      materialCode: material?.materialCode ?? 'UNKNOWN',
      materialName: material?.name ?? 'Unknown Material',
      quantity: transfer.quantity,
      unit: transfer.unit,
      sourceLocation: resolveLocation(transfer.sourceLocationType, transfer.sourceLocationId),
      destinationLocation: resolveLocation(
        transfer.destinationLocationType,
        transfer.destinationLocationId,
      ),
      referenceNumber: transfer.transferNumber,
      referenceType: 'TRANSFER',
      referenceId: transfer.id,
    });
  }

  // 3. Single combined entry per material return line item (all returns originate from a site)
  if (!scope?.warehouseOnly) {
    for (const ret of store.materialReturns.list()) {
      const sourceLocation = resolveLocation('SITE', ret.sourceSiteId);
      const destinationLocation = resolveLocation('WAREHOUSE', ret.destinationWarehouseId);

      for (const item of ret.items) {
        activities.push({
          id: `RET:${ret.id}:${item.id}`,
          timestamp: ret.createdAt,
          activityType: 'RETURN',
          materialId: item.materialId,
          materialCode: item.materialCodeSnapshot,
          materialName: item.materialNameSnapshot,
          quantity: item.returnedQuantity,
          unit: item.unit,
          sourceLocation,
          destinationLocation,
          referenceNumber: ret.returnNumber,
          referenceType: 'RETURN',
          referenceId: ret.id,
        });
      }
    }
  }

  activities.sort((a, b) => b.timestamp.localeCompare(a.timestamp) || b.id.localeCompare(a.id));

  return paginate(activities, page, limit);
}
