import type {
  CreateMaterialConsumptionRequest,
  ListMaterialConsumptionsQuery,
  MaterialConsumptionDetailDto,
  PaginatedResponse,
} from '@inventory/shared';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import { assertPositiveQuantity } from '../../lib/quantity.js';
import type {
  DataStore,
  MaterialConsumption,
  MaterialConsumptionResult,
  ResolvedConsumptionItem,
} from '../../store/index.js';
import { assertActiveLocation, resolveActiveMaterial } from '../inventory/inventory.service.js';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

export async function postMaterialConsumption(
  store: DataStore,
  input: CreateMaterialConsumptionRequest,
  idempotencyKey: string,
): Promise<MaterialConsumptionResult> {
  return store.materialConsumptionWriter.applyConsumption({
    siteId: input.siteId,
    consumptionDate: input.consumptionDate,
    ...(input.workDescription !== undefined ? { workDescription: input.workDescription } : {}),
    ...(input.referenceNumber !== undefined ? { referenceNumber: input.referenceNumber } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    items: input.items,
    idempotencyKey,
    ...(input.actorId !== undefined ? { actorId: input.actorId } : {}),
    validateAndResolve: (): ResolvedConsumptionItem[] => {
      assertActiveLocation(store, 'SITE', input.siteId);

      const resolved: ResolvedConsumptionItem[] = [];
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

        const consumedQuantity = assertPositiveQuantity(reqItem.consumedQuantity);
        resolved.push({
          materialId: material.id,
          materialCodeSnapshot: material.materialCode,
          materialNameSnapshot: material.name,
          unit: material.unit,
          consumedQuantity,
          ...(reqItem.reason !== undefined ? { reason: reqItem.reason } : {}),
        });
      }
      return resolved;
    },
  });
}

export function listMaterialConsumptions(
  store: DataStore,
  query: ListMaterialConsumptionsQuery,
  scope?: { allowedSiteIds?: readonly string[] },
): PaginatedResponse<MaterialConsumption> {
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

  const filtered = store.materialConsumptions.findAll((record) => {
    if (allowedSet && !allowedSet.has(record.siteId)) {
      return false;
    }
    if (query.siteId && record.siteId !== query.siteId) {
      return false;
    }
    if (query.materialId && !record.items.some((item) => item.materialId === query.materialId)) {
      return false;
    }
    if (query.fromDate && record.consumptionDate < query.fromDate) {
      return false;
    }
    if (query.toDate && record.consumptionDate > query.toDate) {
      return false;
    }
    if (searchTerm) {
      const numMatches = record.consumptionNumber.toLowerCase().includes(searchTerm);
      const refMatches = record.referenceNumber?.toLowerCase().includes(searchTerm) ?? false;
      if (!numMatches && !refMatches) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => a[sortField].localeCompare(b[sortField]) * sortMultiplier);

  return paginate(filtered, query.page, query.limit);
}

export function getMaterialConsumptionDetail(
  store: DataStore,
  id: string,
): MaterialConsumptionDetailDto {
  const consumption = store.materialConsumptions.getById(id);
  if (!consumption) {
    throw new NotFoundError('MaterialConsumption', id);
  }

  const movements = store.stockMovements
    .listByLocation('SITE', consumption.siteId)
    .filter((m) => m.referenceType === 'CONSUMPTION' && m.referenceId === consumption.id);

  return {
    ...consumption,
    movements,
  };
}
