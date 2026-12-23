import type {
  CreateStockTransferRequest,
  ListStockTransfersQuery,
  PaginatedResponse,
} from '@inventory/shared';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import type { DataStore, StockTransfer, StockTransferResult } from '../../store/index.js';
import {
  assertActiveLocation,
  resolveActiveMaterial,
  resolveLocationFilter,
} from './inventory.service.js';

export async function postStockTransfer(
  store: DataStore,
  input: CreateStockTransferRequest,
  idempotencyKey: string,
): Promise<StockTransferResult> {
  if (
    input.sourceLocationType === input.destinationLocationType &&
    input.sourceLocationId === input.destinationLocationId
  ) {
    throw new AppError(
      400,
      'SAME_LOCATION_TRANSFER',
      'Source and destination locations must be different',
    );
  }

  const material = resolveActiveMaterial(store, input.materialId);
  assertActiveLocation(store, input.sourceLocationType, input.sourceLocationId);
  assertActiveLocation(store, input.destinationLocationType, input.destinationLocationId);

  return store.stockTransactions.applyTransfer({
    materialId: material.id,
    unit: material.unit,
    quantity: input.quantity,
    sourceLocationType: input.sourceLocationType,
    sourceLocationId: input.sourceLocationId,
    destinationLocationType: input.destinationLocationType,
    destinationLocationId: input.destinationLocationId,
    reason: input.reason,
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    idempotencyKey,
    ...(input.actorId !== undefined ? { actorId: input.actorId } : {}),
  });
}

export function listStockTransfers(
  store: DataStore,
  query: ListStockTransfersQuery,
  scope?: { warehouseOnly?: boolean; allowedSiteIds?: readonly string[] },
): PaginatedResponse<StockTransfer> {
  const sourceFilter = resolveLocationFilter({
    locationType: query.sourceLocationType,
    warehouseId: query.sourceWarehouseId,
    siteId: query.sourceSiteId,
  });
  const destinationFilter = resolveLocationFilter({
    locationType: query.destinationLocationType,
    warehouseId: query.destinationWarehouseId,
    siteId: query.destinationSiteId,
  });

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

  const filtered = store.stockTransfers.findAll((transfer) => {
    if (
      scope?.warehouseOnly &&
      (transfer.sourceLocationType !== 'WAREHOUSE' ||
        transfer.destinationLocationType !== 'WAREHOUSE')
    ) {
      return false;
    }
    if (
      allowedSet &&
      (transfer.sourceLocationType !== 'SITE' ||
        transfer.destinationLocationType !== 'SITE' ||
        !allowedSet.has(transfer.sourceLocationId) ||
        !allowedSet.has(transfer.destinationLocationId))
    ) {
      return false;
    }
    if (query.materialId && transfer.materialId !== query.materialId) {
      return false;
    }
    if (sourceFilter.locationType && transfer.sourceLocationType !== sourceFilter.locationType) {
      return false;
    }
    if (sourceFilter.locationId && transfer.sourceLocationId !== sourceFilter.locationId) {
      return false;
    }
    if (
      destinationFilter.locationType &&
      transfer.destinationLocationType !== destinationFilter.locationType
    ) {
      return false;
    }
    if (
      destinationFilter.locationId &&
      transfer.destinationLocationId !== destinationFilter.locationId
    ) {
      return false;
    }
    if (fromIso && transfer.createdAt < fromIso) {
      return false;
    }
    if (toIso && transfer.createdAt > toIso) {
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
    return a[sortField].localeCompare(b[sortField]) * sortMultiplier;
  });

  return paginate(filtered, query.page, query.limit);
}

export function getStockTransferById(store: DataStore, id: string): StockTransfer {
  const transfer = store.stockTransfers.getById(id);
  if (!transfer) {
    throw new NotFoundError('StockTransfer', id);
  }
  return transfer;
}
