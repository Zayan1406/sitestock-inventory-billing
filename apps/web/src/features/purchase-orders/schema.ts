import { z } from 'zod';
import {
  MEASUREMENT_UNITS,
  LOCATION_TYPES,
  decimalStringSchema,
  isoDateSchema,
  positiveDecimalStringSchema,
  uuidSchema,
  type CreatePurchaseOrderRequest,
  type LocationType,
  type MeasurementUnit,
  type PurchaseOrderDto,
  type PurchaseOrderStatus,
  type UpdatePurchaseOrderRequest,
} from '@inventory/shared';
import type { BadgeTone } from '../../components/ui.js';
import { getTodayIsoDate } from '../../lib/decimal.js';

export function poStatusTone(status: PurchaseOrderStatus): BadgeTone {
  switch (status) {
    case 'DRAFT':
      return 'neutral';
    case 'ORDERED':
      return 'blue';
    case 'PARTIALLY_RECEIVED':
      return 'amber';
    case 'RECEIVED':
      return 'emerald';
    case 'CANCELLED':
      return 'rose';
  }
}

export function canEditPurchaseOrder(status: PurchaseOrderStatus): boolean {
  return status === 'DRAFT';
}

export function canOrderPurchaseOrder(status: PurchaseOrderStatus): boolean {
  return status === 'DRAFT';
}

export function canCancelPurchaseOrder(
  status: PurchaseOrderStatus,
  receiptHistoryCount = 0,
): boolean {
  if (receiptHistoryCount > 0) return false;
  return status === 'DRAFT' || status === 'ORDERED';
}

export function canReceiveAgainstPurchaseOrder(status: PurchaseOrderStatus): boolean {
  return status === 'ORDERED' || status === 'PARTIALLY_RECEIVED';
}

export const purchaseOrderLineFormSchema = z.object({
  materialId: z.string().trim().min(1, 'Select a material').pipe(uuidSchema),
  unit: z.enum(MEASUREMENT_UNITS),
  orderedQuantity: z
    .string()
    .trim()
    .min(1, 'Quantity is required')
    .pipe(positiveDecimalStringSchema),
  unitCost: z.string().trim().min(1, 'Unit cost is required').pipe(decimalStringSchema),
});

export type PurchaseOrderLineFormValues = z.infer<typeof purchaseOrderLineFormSchema>;

export const purchaseOrderFormSchema = z
  .object({
    supplierId: z.string().trim().min(1, 'Select a supplier').pipe(uuidSchema),
    destinationLocationType: z.enum(LOCATION_TYPES),
    destinationLocationId: z
      .string()
      .trim()
      .min(1, 'Select a destination location')
      .pipe(uuidSchema),
    orderDate: z.string().trim().min(1, 'Order date is required').pipe(isoDateSchema),
    expectedDeliveryDate: z
      .string()
      .trim()
      .refine(
        (value) => value === '' || isoDateSchema.safeParse(value).success,
        'Must be a valid date in YYYY-MM-DD format',
      ),
    currencyCode: z
      .string()
      .trim()
      .regex(/^[A-Z]{3}$/, 'Must be a 3-letter uppercase ISO currency code (e.g. INR)'),
    notes: z.string().trim().max(500, 'Notes must be 500 characters or fewer'),
    items: z
      .array(purchaseOrderLineFormSchema)
      .min(1, 'At least one purchase order item is required')
      .refine(
        (items) => {
          const seen = new Set<string>();
          for (const item of items) {
            if (!item.materialId) continue;
            if (seen.has(item.materialId)) return false;
            seen.add(item.materialId);
          }
          return true;
        },
        { message: 'Each material can only appear once in a purchase order' },
      ),
  })
  .refine(
    (data) =>
      !data.expectedDeliveryDate || !data.orderDate || data.expectedDeliveryDate >= data.orderDate,
    {
      message: 'Expected delivery date cannot be earlier than order date',
      path: ['expectedDeliveryDate'],
    },
  );

export type PurchaseOrderFormValues = z.infer<typeof purchaseOrderFormSchema>;

export function createEmptyPoLine(): PurchaseOrderLineFormValues {
  return {
    materialId: '',
    unit: 'bag',
    orderedQuantity: '',
    unitCost: '',
  };
}

export function getPurchaseOrderFormDefaults(po?: PurchaseOrderDto): PurchaseOrderFormValues {
  if (!po) {
    return {
      supplierId: '',
      destinationLocationType: 'WAREHOUSE',
      destinationLocationId: '',
      orderDate: getTodayIsoDate(),
      expectedDeliveryDate: '',
      currencyCode: 'INR',
      notes: '',
      items: [createEmptyPoLine()],
    };
  }
  return {
    supplierId: po.supplierId,
    destinationLocationType: po.destinationLocationType,
    destinationLocationId: po.destinationLocationId,
    orderDate: po.orderDate,
    expectedDeliveryDate: po.expectedDeliveryDate ?? '',
    currencyCode: po.currencyCode,
    notes: po.notes ?? '',
    items: po.items.map((item) => ({
      materialId: item.materialId,
      unit: item.unit,
      orderedQuantity: item.orderedQuantity,
      unitCost: item.unitCost,
    })),
  };
}

export function buildCreatePurchaseOrderPayload(
  values: PurchaseOrderFormValues,
): CreatePurchaseOrderRequest {
  const expectedDeliveryDate = values.expectedDeliveryDate.trim();
  const notes = values.notes.trim();

  return {
    supplierId: values.supplierId.trim(),
    destinationLocationType: values.destinationLocationType as LocationType,
    destinationLocationId: values.destinationLocationId.trim(),
    orderDate: values.orderDate.trim(),
    ...(expectedDeliveryDate ? { expectedDeliveryDate } : {}),
    currencyCode: values.currencyCode.trim(),
    ...(notes ? { notes } : {}),
    items: values.items.map((item) => ({
      materialId: item.materialId.trim(),
      unit: item.unit as MeasurementUnit,
      orderedQuantity: item.orderedQuantity.trim(),
      unitCost: item.unitCost.trim(),
    })),
  };
}

export function buildUpdatePurchaseOrderPayload(
  values: PurchaseOrderFormValues,
  original: PurchaseOrderDto,
): UpdatePurchaseOrderRequest {
  const expectedDeliveryDate = values.expectedDeliveryDate.trim();
  const notes = values.notes.trim();
  const payload: UpdatePurchaseOrderRequest = {};

  if (values.supplierId.trim() !== original.supplierId) {
    payload.supplierId = values.supplierId.trim();
  }
  if (
    values.destinationLocationType !== original.destinationLocationType ||
    values.destinationLocationId.trim() !== original.destinationLocationId
  ) {
    payload.destinationLocationType = values.destinationLocationType as LocationType;
    payload.destinationLocationId = values.destinationLocationId.trim();
  }
  if (values.orderDate.trim() !== original.orderDate) {
    payload.orderDate = values.orderDate.trim();
  }
  if (
    expectedDeliveryDate !== '' &&
    expectedDeliveryDate !== (original.expectedDeliveryDate ?? '')
  ) {
    payload.expectedDeliveryDate = expectedDeliveryDate;
  }
  if (values.currencyCode.trim() !== original.currencyCode) {
    payload.currencyCode = values.currencyCode.trim();
  }
  if (notes !== (original.notes ?? '')) {
    payload.notes = notes;
  }

  payload.items = values.items.map((item) => ({
    materialId: item.materialId.trim(),
    unit: item.unit as MeasurementUnit,
    orderedQuantity: item.orderedQuantity.trim(),
    unitCost: item.unitCost.trim(),
  }));

  return payload;
}
