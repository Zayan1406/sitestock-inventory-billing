import type {
  CreateMaterialReturnRequest,
  ListMaterialReturnsQuery,
  MaterialReturnDetailDto,
  PaginatedResponse,
} from '@inventory/shared';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import { assertPositiveQuantity } from '../../lib/quantity.js';
import type {
  DataStore,
  MaterialReturn,
  MaterialReturnResult,
  ResolvedReturnItem,
} from '../../store/index.js';
import { assertActiveLocation, resolveActiveMaterial } from '../inventory/inventory.service.js';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

export async function postMaterialReturn(
  store: DataStore,
  input: CreateMaterialReturnRequest,
  idempotencyKey: string,
): Promise<MaterialReturnResult> {
  return store.materialReturnWriter.applyReturn({
    sourceSiteId: input.sourceSiteId,
    destinationWarehouseId: input.destinationWarehouseId,
    returnDate: input.returnDate,
    reason: input.reason,
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    items: input.items,
    idempotencyKey,
    ...(input.actorId !== undefined ? { actorId: input.actorId } : {}),
    validateAndResolve: (): ResolvedReturnItem[] => {
      if (input.sourceSiteId === input.destinationWarehouseId) {
        throw new AppError(
          400,
          'SAME_LOCATION_RETURN',
          'Source site and destination warehouse must be different locations',
        );
      }

      assertActiveLocation(store, 'SITE', input.sourceSiteId);
      assertActiveLocation(store, 'WAREHOUSE', input.destinationWarehouseId);

      const resolved: ResolvedReturnItem[] = [];
      for (const reqItem of input.items) {
        const material = resolveActiveMaterial(store, reqItem.materialId);
        if (reqItem.unit !== undefined && reqItem.unit !== material.unit) {
          throw new AppError(
            400,
            'UNIT_MISMATCH',
            `Unit "${reqItem.unit}" does not match material "${material.materialCode}" configured unit "${material.unit}"`,
            {
              materialId: material.id,
              providedUnit: reqItem.unit,
              expectedUnit: material.unit,
            },
          );
        }

        resolved.push({
          materialId: material.id,
          materialCodeSnapshot: material.materialCode,
          materialNameSnapshot: material.name,
          unit: material.unit,
          returnedQuantity: assertPositiveQuantity(reqItem.returnedQuantity),
        });
      }
      return resolved;
    },
  });
}

export function listMaterialReturns(
  store: DataStore,
  query: ListMaterialReturnsQuery,
  scope?: { allowedSiteIds?: readonly string[] },
): PaginatedResponse<MaterialReturn> {
  if (query.fromDate && query.toDate && query.toDate < query.fromDate) {
    throw new AppError(400, 'INVALID_DATE_RANGE', 'toDate cannot be earlier than fromDate', {
      fromDate: query.fromDate,
      toDate: query.toDate,
    });
  }

  const searchTerm = query.q ? normalizeKey(query.q) : undefined;
  const sortField = query.sort ?? 'createdAt';
  const sortMultiplier = query.order === 'asc' ? 1 : -1;
  const allowedSet = scope?.allowedSiteIds ? new Set(scope.allowedSiteIds) : undefined;

  const filtered = store.materialReturns.findAll((record) => {
    if (allowedSet && !allowedSet.has(record.sourceSiteId)) {
      return false;
    }
    if (query.siteId && record.sourceSiteId !== query.siteId) {
      return false;
    }
    if (query.warehouseId && record.destinationWarehouseId !== query.warehouseId) {
      return false;
    }
    if (query.materialId && !record.items.some((item) => item.materialId === query.materialId)) {
      return false;
    }
    if (query.reason && record.reason !== query.reason) {
      return false;
    }
    if (query.fromDate && record.returnDate < query.fromDate) {
      return false;
    }
    if (query.toDate && record.returnDate > query.toDate) {
      return false;
    }
    if (searchTerm && !record.returnNumber.toLowerCase().includes(searchTerm)) {
      return false;
    }
    return true;
  });

  filtered.sort((a, b) => a[sortField].localeCompare(b[sortField]) * sortMultiplier);

  return paginate(filtered, query.page, query.limit);
}

export function getMaterialReturnDetail(store: DataStore, id: string): MaterialReturnDetailDto {
  const materialReturn = store.materialReturns.getById(id);
  if (!materialReturn) {
    throw new NotFoundError('MaterialReturn', id);
  }

  const movements = store.stockMovements
    .list()
    .filter((m) => m.referenceType === 'RETURN' && m.referenceId === materialReturn.id);

  return {
    ...materialReturn,
    movements,
  };
}
