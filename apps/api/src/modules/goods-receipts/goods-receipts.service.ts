import type {
  CreateGoodsReceiptRequest,
  ListGoodsReceiptsQuery,
  PaginatedResponse,
} from '@inventory/shared';
import { AppError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import type {
  DataStore,
  GoodsReceipt,
  GoodsReceiptResult,
  PurchaseOrder,
} from '../../store/index.js';
import {
  assertActiveLocation,
  resolveActiveMaterial,
  resolveLocationFilter,
} from '../inventory/inventory.service.js';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

export async function postGoodsReceipt(
  store: DataStore,
  input: CreateGoodsReceiptRequest,
  idempotencyKey: string,
  onValidatePurchaseOrder?: (po: PurchaseOrder) => void,
): Promise<GoodsReceiptResult> {
  return store.goodsReceiptWriter.applyGoodsReceipt({
    purchaseOrderId: input.purchaseOrderId,
    receivedDate: input.receivedDate,
    ...(input.deliveryNoteNumber !== undefined
      ? { deliveryNoteNumber: input.deliveryNoteNumber }
      : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    items: input.items,
    idempotencyKey,
    ...(input.actorId !== undefined ? { actorId: input.actorId } : {}),
    validateBeforeCommit: (po) => {
      onValidatePurchaseOrder?.(po);
      assertActiveLocation(store, po.destinationLocationType, po.destinationLocationId);
      const poItemById = new Map(po.items.map((item) => [item.id, item]));
      for (const reqItem of input.items) {
        const poItem = poItemById.get(reqItem.purchaseOrderItemId);
        if (poItem) {
          resolveActiveMaterial(store, poItem.materialId);
        }
      }
    },
  });
}

export function listGoodsReceipts(
  store: DataStore,
  query: ListGoodsReceiptsQuery,
  scope?: { warehouseOnly?: boolean; allowedSiteIds?: readonly string[] },
): PaginatedResponse<GoodsReceipt> {
  const destFilter = resolveLocationFilter({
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

  const searchTerm = query.q ? normalizeKey(query.q) : undefined;
  const sortField = query.sort ?? 'createdAt';
  const sortMultiplier = query.order === 'asc' ? 1 : -1;
  const allowedSet = scope?.allowedSiteIds ? new Set(scope.allowedSiteIds) : undefined;

  const filtered = store.goodsReceipts.findAll((grn) => {
    if (scope?.warehouseOnly && grn.destinationLocationType !== 'WAREHOUSE') {
      return false;
    }
    if (
      allowedSet &&
      (grn.destinationLocationType !== 'SITE' || !allowedSet.has(grn.destinationLocationId))
    ) {
      return false;
    }
    if (query.purchaseOrderId && grn.purchaseOrderId !== query.purchaseOrderId) {
      return false;
    }
    if (query.supplierId && grn.supplierId !== query.supplierId) {
      return false;
    }
    if (query.materialId && !grn.items.some((item) => item.materialId === query.materialId)) {
      return false;
    }
    if (destFilter.locationType && grn.destinationLocationType !== destFilter.locationType) {
      return false;
    }
    if (destFilter.locationId && grn.destinationLocationId !== destFilter.locationId) {
      return false;
    }
    if (query.fromDate && grn.receivedDate < query.fromDate) {
      return false;
    }
    if (query.toDate && grn.receivedDate > query.toDate) {
      return false;
    }
    if (searchTerm) {
      const grnMatches = grn.grnNumber.toLowerCase().includes(searchTerm);
      const deliveryMatches = grn.deliveryNoteNumber?.toLowerCase().includes(searchTerm) ?? false;
      if (!grnMatches && !deliveryMatches) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => a[sortField].localeCompare(b[sortField]) * sortMultiplier);

  return paginate(filtered, query.page, query.limit);
}

export function getGoodsReceiptById(store: DataStore, id: string): GoodsReceipt {
  const grn = store.goodsReceipts.getById(id);
  if (!grn) {
    throw new NotFoundError('GoodsReceipt', id);
  }
  return grn;
}
