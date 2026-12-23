import {
  isoDateSchema,
  type CreateGoodsReceiptRequest,
  type PurchaseOrderItemDto,
} from '@inventory/shared';
import {
  compareQuantities,
  generateIdempotencyKey,
  isPositiveQuantityString,
} from '../../lib/decimal.js';

export interface GoodsReceiptDraftLine {
  purchaseOrderItemId: string;
  receivedQuantity: string;
}

export interface GoodsReceiptValidationResult {
  valid: boolean;
  headerErrors: {
    purchaseOrderId?: string;
    receivedDate?: string;
    deliveryNoteNumber?: string;
    notes?: string;
    items?: string;
  };
  lineErrors: Record<string, string>;
  selectedItems: Array<{
    poItem: PurchaseOrderItemDto;
    receivedQuantity: string;
  }>;
}

export function validateGoodsReceiptDraft(params: {
  purchaseOrderId: string;
  receivedDate: string;
  deliveryNoteNumber: string;
  notes: string;
  poItems: readonly PurchaseOrderItemDto[];
  quantitiesByPoItemId: Readonly<Record<string, string>>;
}): GoodsReceiptValidationResult {
  const headerErrors: GoodsReceiptValidationResult['headerErrors'] = {};
  const lineErrors: Record<string, string> = {};
  const selectedItems: GoodsReceiptValidationResult['selectedItems'] = [];

  if (!params.purchaseOrderId.trim()) {
    headerErrors.purchaseOrderId = 'Select an eligible purchase order';
  }

  const trimmedDate = params.receivedDate.trim();
  if (!isoDateSchema.safeParse(trimmedDate).success) {
    headerErrors.receivedDate = 'Enter a valid receipt date (YYYY-MM-DD)';
  }

  if (params.deliveryNoteNumber.trim().length > 80) {
    headerErrors.deliveryNoteNumber = 'Delivery note number must be 80 characters or fewer';
  }

  if (params.notes.trim().length > 500) {
    headerErrors.notes = 'Notes must be 500 characters or fewer';
  }

  for (const poItem of params.poItems) {
    const rawQty = (params.quantitiesByPoItemId[poItem.id] ?? '').trim();
    if (!rawQty) {
      continue;
    }

    if (!isPositiveQuantityString(rawQty)) {
      lineErrors[poItem.id] = 'Quantity must be greater than zero (up to 4 decimal places)';
      continue;
    }

    const comparison = compareQuantities(rawQty, poItem.remainingQuantity);
    if (comparison === null) {
      lineErrors[poItem.id] = 'Enter a valid decimal quantity';
      continue;
    }

    if (comparison > 0) {
      lineErrors[poItem.id] = `Cannot exceed remaining quantity (${poItem.remainingQuantity})`;
      continue;
    }

    selectedItems.push({ poItem, receivedQuantity: rawQty });
  }

  if (selectedItems.length === 0 && Object.keys(lineErrors).length === 0) {
    headerErrors.items = 'Enter a received quantity for at least one line item';
  }

  const valid =
    Object.keys(headerErrors).length === 0 &&
    Object.keys(lineErrors).length === 0 &&
    selectedItems.length > 0;

  return { valid, headerErrors, lineErrors, selectedItems };
}

export function buildGoodsReceiptPayload(params: {
  purchaseOrderId: string;
  receivedDate: string;
  deliveryNoteNumber: string;
  notes: string;
  selectedItems: ReadonlyArray<{ poItem: PurchaseOrderItemDto; receivedQuantity: string }>;
}): CreateGoodsReceiptRequest {
  const deliveryNoteNumber = params.deliveryNoteNumber.trim();
  const notes = params.notes.trim();

  return {
    purchaseOrderId: params.purchaseOrderId,
    receivedDate: params.receivedDate.trim(),
    ...(deliveryNoteNumber ? { deliveryNoteNumber } : {}),
    ...(notes ? { notes } : {}),
    items: params.selectedItems.map(({ poItem, receivedQuantity }) => ({
      purchaseOrderItemId: poItem.id,
      unit: poItem.unit,
      receivedQuantity: receivedQuantity.trim(),
    })),
  };
}

export interface IdempotencyAttempt {
  key: string;
  fingerprint: string;
}

/**
 * Reuses the exact same Idempotency-Key when retrying an identical GRN submission,
 * and generates a fresh key whenever the payload changes.
 */
export function resolveSubmissionIdempotencyKey(
  current: IdempotencyAttempt | null,
  payload: unknown,
  prefix = 'grn',
  keyFactory: () => string = () => generateIdempotencyKey(prefix),
): IdempotencyAttempt {
  const fingerprint = JSON.stringify(payload);
  if (current && current.fingerprint === fingerprint) {
    return current;
  }
  return { key: keyFactory(), fingerprint };
}
