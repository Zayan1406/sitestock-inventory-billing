import { z } from 'zod';
import {
  LOCATION_TYPES,
  STOCK_DIRECTIONS,
  decimalStringSchema,
  positiveDecimalStringSchema,
  uuidSchema,
  type CreateStockTransferRequest,
  type LocationType,
  type StockAdjustmentRequest,
  type StockDirection,
  type StockInRequest,
  type StockOutRequest,
} from '@inventory/shared';
import { compareQuantities } from '../../lib/decimal.js';

export const stockInFormSchema = z.object({
  materialId: z.string().trim().min(1, 'Select a material').pipe(uuidSchema),
  locationType: z.enum(LOCATION_TYPES),
  locationId: z.string().trim().min(1, 'Select a location').pipe(uuidSchema),
  quantity: z.string().trim().min(1, 'Quantity is required').pipe(positiveDecimalStringSchema),
  unitCost: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || decimalStringSchema.safeParse(value).success,
      'Must be a non-negative decimal with up to 4 decimal places',
    ),
  referenceNumber: z.string().trim().max(80, 'Reference number must be 80 characters or fewer'),
  reason: z.string().trim().min(1, 'Reason is required').max(300, 'Max 300 characters'),
  notes: z.string().trim().max(500, 'Max 500 characters'),
});

export type StockInFormValues = z.infer<typeof stockInFormSchema>;

export const stockOutFormSchema = z.object({
  materialId: z.string().trim().min(1, 'Select a material').pipe(uuidSchema),
  locationType: z.enum(LOCATION_TYPES),
  locationId: z.string().trim().min(1, 'Select a location').pipe(uuidSchema),
  quantity: z.string().trim().min(1, 'Quantity is required').pipe(positiveDecimalStringSchema),
  referenceNumber: z.string().trim().max(80, 'Reference number must be 80 characters or fewer'),
  reason: z.string().trim().min(1, 'Reason is required').max(300, 'Max 300 characters'),
  notes: z.string().trim().max(500, 'Max 500 characters'),
});

export type StockOutFormValues = z.infer<typeof stockOutFormSchema>;

export const stockAdjustmentFormSchema = z.object({
  materialId: z.string().trim().min(1, 'Select a material').pipe(uuidSchema),
  locationType: z.enum(LOCATION_TYPES),
  locationId: z.string().trim().min(1, 'Select a location').pipe(uuidSchema),
  direction: z.enum(STOCK_DIRECTIONS),
  quantity: z.string().trim().min(1, 'Quantity is required').pipe(positiveDecimalStringSchema),
  unitCost: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || decimalStringSchema.safeParse(value).success,
      'Must be a non-negative decimal with up to 4 decimal places',
    ),
  referenceNumber: z.string().trim().max(80, 'Reference number must be 80 characters or fewer'),
  reason: z.string().trim().min(1, 'Adjustment reason is required').max(300, 'Max 300 characters'),
  notes: z.string().trim().max(500, 'Max 500 characters'),
});

export type StockAdjustmentFormValues = z.infer<typeof stockAdjustmentFormSchema>;

export const stockTransferFormSchema = z
  .object({
    materialId: z.string().trim().min(1, 'Select a material').pipe(uuidSchema),
    quantity: z.string().trim().min(1, 'Quantity is required').pipe(positiveDecimalStringSchema),
    sourceLocationType: z.enum(LOCATION_TYPES),
    sourceLocationId: z.string().trim().min(1, 'Select a source location').pipe(uuidSchema),
    destinationLocationType: z.enum(LOCATION_TYPES),
    destinationLocationId: z
      .string()
      .trim()
      .min(1, 'Select a destination location')
      .pipe(uuidSchema),
    reason: z.string().trim().min(1, 'Transfer reason is required').max(300, 'Max 300 characters'),
    notes: z.string().trim().max(500, 'Max 500 characters'),
  })
  .refine(
    (data) =>
      !(
        data.sourceLocationType === data.destinationLocationType &&
        data.sourceLocationId === data.destinationLocationId
      ),
    {
      message: 'Source and destination locations must be different',
      path: ['destinationLocationId'],
    },
  );

export type StockTransferFormValues = z.infer<typeof stockTransferFormSchema>;

export function buildStockInPayload(values: StockInFormValues): StockInRequest {
  const unitCost = values.unitCost.trim();
  const referenceNumber = values.referenceNumber.trim();
  const notes = values.notes.trim();

  return {
    materialId: values.materialId.trim(),
    locationType: values.locationType as LocationType,
    locationId: values.locationId.trim(),
    quantity: values.quantity.trim(),
    ...(unitCost ? { unitCost } : {}),
    ...(referenceNumber ? { referenceNumber } : {}),
    reason: values.reason.trim(),
    ...(notes ? { notes } : {}),
  };
}

export function buildStockOutPayload(values: StockOutFormValues): StockOutRequest {
  const referenceNumber = values.referenceNumber.trim();
  const notes = values.notes.trim();

  return {
    materialId: values.materialId.trim(),
    locationType: values.locationType as LocationType,
    locationId: values.locationId.trim(),
    quantity: values.quantity.trim(),
    ...(referenceNumber ? { referenceNumber } : {}),
    reason: values.reason.trim(),
    ...(notes ? { notes } : {}),
  };
}

export function buildStockAdjustmentPayload(
  values: StockAdjustmentFormValues,
): StockAdjustmentRequest {
  const unitCost = values.unitCost.trim();
  const referenceNumber = values.referenceNumber.trim();
  const notes = values.notes.trim();

  return {
    materialId: values.materialId.trim(),
    locationType: values.locationType as LocationType,
    locationId: values.locationId.trim(),
    direction: values.direction as StockDirection,
    quantity: values.quantity.trim(),
    ...(values.direction === 'IN' && unitCost ? { unitCost } : {}),
    ...(referenceNumber ? { referenceNumber } : {}),
    reason: values.reason.trim(),
    ...(notes ? { notes } : {}),
  };
}

export function buildStockTransferPayload(
  values: StockTransferFormValues,
): CreateStockTransferRequest {
  const notes = values.notes.trim();

  return {
    materialId: values.materialId.trim(),
    quantity: values.quantity.trim(),
    sourceLocationType: values.sourceLocationType as LocationType,
    sourceLocationId: values.sourceLocationId.trim(),
    destinationLocationType: values.destinationLocationType as LocationType,
    destinationLocationId: values.destinationLocationId.trim(),
    reason: values.reason.trim(),
    ...(notes ? { notes } : {}),
  };
}

export function checkSufficientBalance(
  requestedQuantity: string,
  availableQuantity: string | undefined,
): { sufficient: boolean; message?: string } {
  if (availableQuantity === undefined) {
    return {
      sufficient: false,
      message: 'No stock balance exists at the selected location (available: 0)',
    };
  }
  const cmp = compareQuantities(requestedQuantity, availableQuantity);
  if (cmp === null) {
    return { sufficient: false, message: 'Invalid decimal quantity' };
  }
  if (cmp > 0) {
    return {
      sufficient: false,
      message: `Insufficient stock: available quantity is ${availableQuantity}`,
    };
  }
  return { sufficient: true };
}
