import { randomUUID } from 'node:crypto';
import type {
  CreatePurchaseOrderRequest,
  ListPurchaseOrdersQuery,
  PaginatedResponse,
  PurchaseOrderDetailDto,
  PurchaseOrderItemInput,
  UpdatePurchaseOrderRequest,
} from '@inventory/shared';
import { AppError, ConflictError, NotFoundError } from '../../lib/errors.js';
import { calculateLineTotal, parseMoney, sumMoneyTotals } from '../../lib/money.js';
import { paginate } from '../../lib/pagination.js';
import { assertNonNegativeQuantity, assertPositiveQuantity } from '../../lib/quantity.js';
import type { DataStore, PurchaseOrder, PurchaseOrderItem } from '../../store/index.js';
import {
  assertActiveLocation,
  resolveActiveMaterial,
  resolveLocationFilter,
} from '../inventory/inventory.service.js';

/**
 * Extension point for Task 04D (Goods Receiving / GRN):
 * returns true when one or more goods receipts reference the given PO.
 */
export type PurchaseOrderReceiptGuard = (purchaseOrderId: string) => boolean;

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

function assertActiveSupplier(store: DataStore, supplierId: string): void {
  const supplier = store.suppliers.getById(supplierId);
  if (!supplier) {
    throw new AppError(
      400,
      'INVALID_SUPPLIER_ID',
      `Referenced supplier does not exist: ${supplierId}`,
      { supplierId },
    );
  }
  if (!supplier.isActive) {
    throw new ConflictError(
      'INACTIVE_SUPPLIER',
      `Supplier "${supplier.supplierCode}" is inactive and cannot receive purchase orders`,
      { supplierId },
    );
  }
}

function assertValidDeliveryDate(
  orderDate: string,
  expectedDeliveryDate: string | undefined,
): void {
  if (expectedDeliveryDate && expectedDeliveryDate < orderDate) {
    throw new AppError(
      400,
      'INVALID_DATE_RANGE',
      'expectedDeliveryDate cannot be earlier than orderDate',
      { orderDate, expectedDeliveryDate },
    );
  }
}

function buildValidatedItems(
  store: DataStore,
  rawItems: readonly PurchaseOrderItemInput[],
): { items: PurchaseOrderItem[]; subtotal: string } {
  if (rawItems.length === 0) {
    throw new AppError(400, 'EMPTY_PO_ITEMS', 'At least one purchase order item is required');
  }

  const seenMaterialIds = new Set<string>();
  const items: PurchaseOrderItem[] = [];

  for (const rawItem of rawItems) {
    if (seenMaterialIds.has(rawItem.materialId)) {
      throw new AppError(
        400,
        'DUPLICATE_PO_MATERIAL',
        `Duplicate materialId "${rawItem.materialId}" in purchase order`,
        { materialId: rawItem.materialId },
      );
    }
    seenMaterialIds.add(rawItem.materialId);

    const material = resolveActiveMaterial(store, rawItem.materialId);
    if (rawItem.unit !== material.unit) {
      throw new AppError(
        400,
        'UNIT_MISMATCH',
        `Unit "${rawItem.unit}" does not match material "${material.materialCode}" configured unit "${material.unit}"`,
        {
          materialId: material.id,
          providedUnit: rawItem.unit,
          expectedUnit: material.unit,
        },
      );
    }

    let orderedQuantity: string;
    let unitCost: string;
    try {
      orderedQuantity = assertPositiveQuantity(rawItem.orderedQuantity);
      unitCost = assertNonNegativeQuantity(rawItem.unitCost);
    } catch (error) {
      throw new AppError(
        400,
        'INVALID_DECIMAL',
        error instanceof Error ? error.message : 'Invalid quantity or unit cost',
      );
    }

    const lineTotal = calculateLineTotal(orderedQuantity, unitCost);

    items.push({
      id: randomUUID(),
      materialId: material.id,
      materialCodeSnapshot: material.materialCode,
      materialNameSnapshot: material.name,
      unit: material.unit,
      orderedQuantity,
      receivedQuantity: '0.0000',
      remainingQuantity: orderedQuantity,
      unitCost,
      lineTotal,
    });
  }

  const subtotal = sumMoneyTotals(items.map((item) => item.lineTotal));
  return { items, subtotal };
}

export function createPurchaseOrder(
  store: DataStore,
  input: CreatePurchaseOrderRequest,
): PurchaseOrder {
  assertActiveSupplier(store, input.supplierId);
  assertActiveLocation(store, input.destinationLocationType, input.destinationLocationId);
  assertValidDeliveryDate(input.orderDate, input.expectedDeliveryDate);

  const { items, subtotal } = buildValidatedItems(store, input.items);

  return store.purchaseOrderWriter.createDraft({
    supplierId: input.supplierId,
    destinationLocationType: input.destinationLocationType,
    destinationLocationId: input.destinationLocationId,
    orderDate: input.orderDate,
    ...(input.expectedDeliveryDate !== undefined
      ? { expectedDeliveryDate: input.expectedDeliveryDate }
      : {}),
    currencyCode: input.currencyCode,
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    items,
    subtotal,
    ...(input.actorId !== undefined ? { actorId: input.actorId } : {}),
  });
}

export function listPurchaseOrders(
  store: DataStore,
  query: ListPurchaseOrdersQuery,
  scope?: { warehouseOnly?: boolean; allowedSiteIds?: readonly string[] },
): PaginatedResponse<PurchaseOrder> {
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

  // Build lookup once for efficient search by supplier name/code.
  const supplierById = searchTerm
    ? new Map(store.suppliers.list().map((s) => [s.id, s]))
    : undefined;

  const filtered = store.purchaseOrders.findAll((po) => {
    if (scope?.warehouseOnly && po.destinationLocationType !== 'WAREHOUSE') {
      return false;
    }
    if (
      allowedSet &&
      (po.destinationLocationType !== 'SITE' || !allowedSet.has(po.destinationLocationId))
    ) {
      return false;
    }
    if (query.supplierId && po.supplierId !== query.supplierId) {
      return false;
    }
    if (query.status && po.status !== query.status) {
      return false;
    }
    if (destFilter.locationType && po.destinationLocationType !== destFilter.locationType) {
      return false;
    }
    if (destFilter.locationId && po.destinationLocationId !== destFilter.locationId) {
      return false;
    }
    if (query.fromDate && po.orderDate < query.fromDate) {
      return false;
    }
    if (query.toDate && po.orderDate > query.toDate) {
      return false;
    }
    if (searchTerm) {
      const poMatches = po.poNumber.toLowerCase().includes(searchTerm);
      const supplier = supplierById?.get(po.supplierId);
      const supplierNameMatches = supplier?.name.toLowerCase().includes(searchTerm) ?? false;
      const supplierCodeMatches =
        supplier?.supplierCode.toLowerCase().includes(searchTerm) ?? false;
      if (!poMatches && !supplierNameMatches && !supplierCodeMatches) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortField === 'subtotal') {
      const left = parseMoney(a.subtotal);
      const right = parseMoney(b.subtotal);
      if (left < right) return -1 * sortMultiplier;
      if (left > right) return 1 * sortMultiplier;
      return 0;
    }
    return a[sortField].localeCompare(b[sortField]) * sortMultiplier;
  });

  return paginate(filtered, query.page, query.limit);
}

export function getPurchaseOrderById(store: DataStore, id: string): PurchaseOrder {
  const po = store.purchaseOrders.getById(id);
  if (!po) {
    throw new NotFoundError('PurchaseOrder', id);
  }
  return po;
}

export function getPurchaseOrderDetail(store: DataStore, id: string): PurchaseOrderDetailDto {
  const po = getPurchaseOrderById(store, id);
  const receiptHistory = store.goodsReceipts
    .findAll((grn) => grn.purchaseOrderId === id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return {
    ...po,
    receiptHistory,
  };
}

export async function updatePurchaseOrder(
  store: DataStore,
  id: string,
  input: UpdatePurchaseOrderRequest,
): Promise<PurchaseOrder> {
  return store.purchaseOrderWriter.runExclusive(id, () => {
    const existing = store.purchaseOrders.getById(id);
    if (!existing) {
      throw new NotFoundError('PurchaseOrder', id);
    }
    if (existing.status !== 'DRAFT') {
      throw new ConflictError(
        'PURCHASE_ORDER_NOT_EDITABLE',
        `Only DRAFT purchase orders can be edited (current status: ${existing.status})`,
        { purchaseOrderId: id, status: existing.status },
      );
    }

    // Merge final state and validate the entire merged PO before writing.
    const nextSupplierId = input.supplierId ?? existing.supplierId;
    const nextDestType = input.destinationLocationType ?? existing.destinationLocationType;
    const nextDestId = input.destinationLocationId ?? existing.destinationLocationId;
    const nextOrderDate = input.orderDate ?? existing.orderDate;
    const nextExpectedDeliveryDate = input.expectedDeliveryDate ?? existing.expectedDeliveryDate;
    const nextCurrencyCode = input.currencyCode ?? existing.currencyCode;
    const nextNotes = input.notes ?? existing.notes;
    const nextActorId = input.actorId ?? existing.actorId;

    assertActiveSupplier(store, nextSupplierId);
    assertActiveLocation(store, nextDestType, nextDestId);
    assertValidDeliveryDate(nextOrderDate, nextExpectedDeliveryDate);

    const itemInputs: PurchaseOrderItemInput[] =
      input.items ??
      existing.items.map((item) => ({
        materialId: item.materialId,
        unit: item.unit,
        orderedQuantity: item.orderedQuantity,
        unitCost: item.unitCost,
      }));

    const { items, subtotal } = buildValidatedItems(store, itemInputs);

    const updated = store.purchaseOrderWriter.updateDraft(id, {
      supplierId: nextSupplierId,
      destinationLocationType: nextDestType,
      destinationLocationId: nextDestId,
      orderDate: nextOrderDate,
      ...(nextExpectedDeliveryDate !== undefined
        ? { expectedDeliveryDate: nextExpectedDeliveryDate }
        : {}),
      currencyCode: nextCurrencyCode,
      ...(nextNotes !== undefined ? { notes: nextNotes } : {}),
      items,
      subtotal,
      ...(nextActorId !== undefined ? { actorId: nextActorId } : {}),
    });

    if (!updated) {
      throw new NotFoundError('PurchaseOrder', id);
    }

    return updated;
  });
}

export async function markPurchaseOrderOrdered(
  store: DataStore,
  id: string,
): Promise<PurchaseOrder> {
  return store.purchaseOrderWriter.runExclusive(id, () => {
    const existing = store.purchaseOrders.getById(id);
    if (!existing) {
      throw new NotFoundError('PurchaseOrder', id);
    }
    if (existing.status !== 'DRAFT') {
      throw new ConflictError(
        'INVALID_PO_STATUS_TRANSITION',
        `Only DRAFT purchase orders can be marked ORDERED (current status: ${existing.status})`,
        { purchaseOrderId: id, status: existing.status },
      );
    }

    // Re-verify references and invariants before locking in ORDERED state.
    assertActiveSupplier(store, existing.supplierId);
    assertActiveLocation(store, existing.destinationLocationType, existing.destinationLocationId);
    assertValidDeliveryDate(existing.orderDate, existing.expectedDeliveryDate);

    const ordered = store.purchaseOrderWriter.markOrdered(id);
    if (!ordered) {
      throw new NotFoundError('PurchaseOrder', id);
    }
    return ordered;
  });
}

export async function cancelPurchaseOrder(
  store: DataStore,
  id: string,
  receiptGuards: readonly PurchaseOrderReceiptGuard[] = [],
): Promise<PurchaseOrder> {
  return store.purchaseOrderWriter.runExclusive(id, () => {
    const existing = store.purchaseOrders.getById(id);
    if (!existing) {
      throw new NotFoundError('PurchaseOrder', id);
    }
    if (existing.status === 'CANCELLED') {
      throw new ConflictError(
        'INVALID_PO_STATUS_TRANSITION',
        'Purchase order is already CANCELLED',
        {
          purchaseOrderId: id,
          status: existing.status,
        },
      );
    }
    if (
      existing.status === 'PARTIALLY_RECEIVED' ||
      existing.status === 'RECEIVED' ||
      receiptGuards.some((hasReceipts) => hasReceipts(id))
    ) {
      throw new ConflictError(
        'PURCHASE_ORDER_HAS_RECEIPTS',
        `Cannot cancel purchase order "${existing.poNumber}" because goods have already been received`,
        { purchaseOrderId: id, poNumber: existing.poNumber, status: existing.status },
      );
    }

    const cancelled = store.purchaseOrderWriter.cancel(id);
    if (!cancelled) {
      throw new NotFoundError('PurchaseOrder', id);
    }
    return cancelled;
  });
}
