import type {
  ListStockBalancesQuery,
  ListStockMovementsQuery,
  LocationType,
  PaginatedResponse,
  StockAdjustmentRequest,
  StockInRequest,
  StockOutRequest,
} from '@inventory/shared';
import { AppError, ConflictError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import type {
  DataStore,
  Material,
  StockBalance,
  StockMovement,
  StockTransactionResult,
} from '../../store/index.js';

interface ResolvedLocationFilter {
  locationType: LocationType | undefined;
  locationId: string | undefined;
}

export function resolveLocationFilter(query: {
  locationType?: LocationType | undefined;
  warehouseId?: string | undefined;
  siteId?: string | undefined;
}): ResolvedLocationFilter {
  if (query.warehouseId && query.siteId) {
    throw new AppError(
      400,
      'INVALID_LOCATION_FILTER',
      'Cannot filter by both warehouseId and siteId simultaneously',
    );
  }

  if (query.warehouseId) {
    if (query.locationType && query.locationType !== 'WAREHOUSE') {
      throw new AppError(
        400,
        'INVALID_LOCATION_FILTER',
        'warehouseId can only be combined with locationType=WAREHOUSE',
      );
    }
    return { locationType: 'WAREHOUSE', locationId: query.warehouseId };
  }

  if (query.siteId) {
    if (query.locationType && query.locationType !== 'SITE') {
      throw new AppError(
        400,
        'INVALID_LOCATION_FILTER',
        'siteId can only be combined with locationType=SITE',
      );
    }
    return { locationType: 'SITE', locationId: query.siteId };
  }

  return { locationType: query.locationType, locationId: undefined };
}

export function resolveActiveMaterial(store: DataStore, materialId: string): Material {
  const material = store.materials.getById(materialId);
  if (!material) {
    throw new AppError(
      400,
      'INVALID_MATERIAL_ID',
      `Referenced material does not exist: ${materialId}`,
      { materialId },
    );
  }
  if (!material.isActive) {
    throw new ConflictError(
      'INACTIVE_MATERIAL',
      `Material "${material.materialCode}" is inactive and cannot receive stock transactions`,
      { materialId },
    );
  }
  return material;
}

export function assertActiveLocation(
  store: DataStore,
  locationType: LocationType,
  locationId: string,
): void {
  if (locationType === 'WAREHOUSE') {
    const warehouse = store.warehouses.getById(locationId);
    if (!warehouse) {
      throw new AppError(
        400,
        'INVALID_LOCATION_ID',
        `Referenced warehouse does not exist: ${locationId}`,
        { locationType, locationId },
      );
    }
    if (!warehouse.isActive) {
      throw new ConflictError(
        'INACTIVE_LOCATION',
        `Warehouse "${warehouse.warehouseCode}" is inactive and cannot accept stock transactions`,
        { locationType, locationId },
      );
    }
    return;
  }

  const site = store.sites.getById(locationId);
  if (!site) {
    throw new AppError(
      400,
      'INVALID_LOCATION_ID',
      `Referenced construction site does not exist: ${locationId}`,
      { locationType, locationId },
    );
  }
  if (site.status !== 'ACTIVE') {
    throw new ConflictError(
      'INACTIVE_LOCATION',
      `Site "${site.siteCode}" has status "${site.status}" and cannot accept stock transactions`,
      { locationType, locationId, status: site.status },
    );
  }
}

export async function postStockIn(
  store: DataStore,
  input: StockInRequest,
  idempotencyKey: string,
): Promise<StockTransactionResult> {
  const material = resolveActiveMaterial(store, input.materialId);
  assertActiveLocation(store, input.locationType, input.locationId);

  return store.stockTransactions.applyTransaction({
    materialId: material.id,
    locationType: input.locationType,
    locationId: input.locationId,
    unit: material.unit,
    movementType: 'STOCK_IN',
    direction: 'IN',
    quantity: input.quantity,
    ...(input.unitCost !== undefined ? { unitCost: input.unitCost } : {}),
    referenceType: 'STOCK_IN',
    ...(input.referenceNumber !== undefined ? { referenceNumber: input.referenceNumber } : {}),
    reason: input.reason,
    note: input.notes ?? '',
    idempotencyKey,
    ...(input.actorId !== undefined ? { actorId: input.actorId } : {}),
  });
}

export async function postStockOut(
  store: DataStore,
  input: StockOutRequest,
  idempotencyKey: string,
): Promise<StockTransactionResult> {
  const material = resolveActiveMaterial(store, input.materialId);
  assertActiveLocation(store, input.locationType, input.locationId);

  return store.stockTransactions.applyTransaction({
    materialId: material.id,
    locationType: input.locationType,
    locationId: input.locationId,
    unit: material.unit,
    movementType: 'STOCK_OUT',
    direction: 'OUT',
    quantity: input.quantity,
    referenceType: 'STOCK_OUT',
    ...(input.referenceNumber !== undefined ? { referenceNumber: input.referenceNumber } : {}),
    reason: input.reason,
    note: input.notes ?? '',
    idempotencyKey,
    ...(input.actorId !== undefined ? { actorId: input.actorId } : {}),
  });
}

export async function postStockAdjustment(
  store: DataStore,
  input: StockAdjustmentRequest,
  idempotencyKey: string,
): Promise<StockTransactionResult> {
  const material = resolveActiveMaterial(store, input.materialId);
  assertActiveLocation(store, input.locationType, input.locationId);

  const movementType = input.direction === 'IN' ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT';

  return store.stockTransactions.applyTransaction({
    materialId: material.id,
    locationType: input.locationType,
    locationId: input.locationId,
    unit: material.unit,
    movementType,
    direction: input.direction,
    quantity: input.quantity,
    ...(input.direction === 'IN' && input.unitCost !== undefined
      ? { unitCost: input.unitCost }
      : {}),
    referenceType: 'ADJUSTMENT',
    ...(input.referenceNumber !== undefined ? { referenceNumber: input.referenceNumber } : {}),
    reason: input.reason,
    note: input.notes ?? '',
    idempotencyKey,
    ...(input.actorId !== undefined ? { actorId: input.actorId } : {}),
  });
}

export function listStockBalances(
  store: DataStore,
  query: ListStockBalancesQuery,
  scope?: { warehouseOnly?: boolean; allowedSiteIds?: readonly string[] },
): PaginatedResponse<StockBalance> {
  const loc = resolveLocationFilter(query);
  const sortField = query.sort ?? 'updatedAt';
  const sortMultiplier = query.order === 'asc' ? 1 : -1;
  const allowedSet = scope?.allowedSiteIds ? new Set(scope.allowedSiteIds) : undefined;

  const filtered = store.stockBalances.list().filter((balance) => {
    if (scope?.warehouseOnly && balance.locationType !== 'WAREHOUSE') {
      return false;
    }
    if (allowedSet && (balance.locationType !== 'SITE' || !allowedSet.has(balance.locationId))) {
      return false;
    }
    if (query.materialId && balance.materialId !== query.materialId) {
      return false;
    }
    if (loc.locationType && balance.locationType !== loc.locationType) {
      return false;
    }
    if (loc.locationId && balance.locationId !== loc.locationId) {
      return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortField === 'onHandQty') {
      const left = BigInt(a.onHandQty.replace('.', ''));
      const right = BigInt(b.onHandQty.replace('.', ''));
      if (left < right) return -1 * sortMultiplier;
      if (left > right) return 1 * sortMultiplier;
      return 0;
    }
    return a.updatedAt.localeCompare(b.updatedAt) * sortMultiplier;
  });

  return paginate(filtered, query.page, query.limit);
}

export function getStockBalanceById(store: DataStore, id: string): StockBalance {
  const balance = store.stockBalances.getById(id);
  if (!balance) {
    throw new NotFoundError('StockBalance', id);
  }
  return balance;
}

export function listStockMovements(
  store: DataStore,
  query: ListStockMovementsQuery,
  scope?: { warehouseOnly?: boolean; allowedSiteIds?: readonly string[] },
): PaginatedResponse<StockMovement> {
  const loc = resolveLocationFilter(query);

  if (query.fromDate && query.toDate && query.toDate < query.fromDate) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'toDate cannot be earlier than fromDate', {
      fromDate: query.fromDate,
      toDate: query.toDate,
    });
  }

  const fromIso = query.fromDate ? `${query.fromDate}T00:00:00.000Z` : undefined;
  const toIso = query.toDate ? `${query.toDate}T23:59:59.999Z` : undefined;
  const sortField = query.sort ?? 'createdAt';
  const sortMultiplier = query.order === 'asc' ? 1 : -1;
  const allowedSet = scope?.allowedSiteIds ? new Set(scope.allowedSiteIds) : undefined;

  const filtered = store.stockMovements.list().filter((movement) => {
    if (scope?.warehouseOnly && movement.locationType !== 'WAREHOUSE') {
      return false;
    }
    if (allowedSet && (movement.locationType !== 'SITE' || !allowedSet.has(movement.locationId))) {
      return false;
    }
    if (query.materialId && movement.materialId !== query.materialId) {
      return false;
    }
    if (loc.locationType && movement.locationType !== loc.locationType) {
      return false;
    }
    if (loc.locationId && movement.locationId !== loc.locationId) {
      return false;
    }
    if (query.movementType && movement.movementType !== query.movementType) {
      return false;
    }
    if (fromIso && movement.createdAt < fromIso) {
      return false;
    }
    if (toIso && movement.createdAt > toIso) {
      return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortField === 'quantity') {
      const left = BigInt(a.quantity.replace('.', ''));
      const right = BigInt(b.quantity.replace('.', ''));
      if (left < right) return -1 * sortMultiplier;
      if (left > right) return 1 * sortMultiplier;
      return 0;
    }
    return a.createdAt.localeCompare(b.createdAt) * sortMultiplier;
  });

  return paginate(filtered, query.page, query.limit);
}

export function getStockMovementById(store: DataStore, id: string): StockMovement {
  const movement = store.stockMovements.getById(id);
  if (!movement) {
    throw new NotFoundError('StockMovement', id);
  }
  return movement;
}
