import type {
  CreateMaterialWastageRequest,
  ListMaterialWastagesQuery,
  MaterialWastageDetailDto,
  PaginatedResponse,
} from '@inventory/shared';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import { assertPositiveQuantity } from '../../lib/quantity.js';
import type {
  DataStore,
  MaterialWastage,
  MaterialWastageResult,
  ResolvedWastageItem,
} from '../../store/index.js';
import { assertActiveLocation, resolveActiveMaterial } from '../inventory/inventory.service.js';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

export async function postMaterialWastage(
  store: DataStore,
  input: CreateMaterialWastageRequest,
  idempotencyKey: string,
): Promise<MaterialWastageResult> {
  return store.materialWastageWriter.applyWastage({
    siteId: input.siteId,
    wastageDate: input.wastageDate,
    reason: input.reason,
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    items: input.items,
    idempotencyKey,
    ...(input.actorId !== undefined ? { actorId: input.actorId } : {}),
    validateAndResolve: (): ResolvedWastageItem[] => {
      assertActiveLocation(store, 'SITE', input.siteId);

      const resolved: ResolvedWastageItem[] = [];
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
          wastedQuantity: assertPositiveQuantity(reqItem.wastedQuantity),
          ...(reqItem.reason !== undefined ? { reason: reqItem.reason } : {}),
        });
      }
      return resolved;
    },
  });
}

export function listMaterialWastages(
  store: DataStore,
  query: ListMaterialWastagesQuery,
  scope?: { allowedSiteIds?: readonly string[] },
): PaginatedResponse<MaterialWastage> {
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

  const filtered = store.materialWastages.findAll((record) => {
    if (allowedSet && !allowedSet.has(record.siteId)) {
      return false;
    }
    if (query.siteId && record.siteId !== query.siteId) {
      return false;
    }
    if (query.materialId && !record.items.some((item) => item.materialId === query.materialId)) {
      return false;
    }
    if (query.reason && record.reason !== query.reason) {
      return false;
    }
    if (query.fromDate && record.wastageDate < query.fromDate) {
      return false;
    }
    if (query.toDate && record.wastageDate > query.toDate) {
      return false;
    }
    if (searchTerm && !record.wastageNumber.toLowerCase().includes(searchTerm)) {
      return false;
    }
    return true;
  });

  filtered.sort((a, b) => a[sortField].localeCompare(b[sortField]) * sortMultiplier);

  return paginate(filtered, query.page, query.limit);
}

export function getMaterialWastageDetail(store: DataStore, id: string): MaterialWastageDetailDto {
  const wastage = store.materialWastages.getById(id);
  if (!wastage) {
    throw new NotFoundError('MaterialWastage', id);
  }

  const movements = store.stockMovements
    .listByLocation('SITE', wastage.siteId)
    .filter((m) => m.referenceType === 'WASTAGE' && m.referenceId === wastage.id);

  return {
    ...wastage,
    movements,
  };
}
