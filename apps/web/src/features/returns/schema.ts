import { z } from 'zod';
import {
  MEASUREMENT_UNITS,
  RETURN_REASONS,
  isoDateSchema,
  positiveDecimalStringSchema,
  uuidSchema,
  type CreateMaterialReturnRequest,
  type MeasurementUnit,
  type ReturnReason,
} from '@inventory/shared';
import { getTodayIsoDate } from '../../lib/decimal.js';

export const returnLineFormSchema = z.object({
  materialId: z.string().trim().min(1, 'Select a material').pipe(uuidSchema),
  unit: z.enum(MEASUREMENT_UNITS),
  returnedQuantity: z
    .string()
    .trim()
    .min(1, 'Quantity is required')
    .pipe(positiveDecimalStringSchema),
});

export type ReturnLineFormValues = z.infer<typeof returnLineFormSchema>;

export const returnFormSchema = z.object({
  sourceSiteId: z.string().trim().min(1, 'Select an ACTIVE source site').pipe(uuidSchema),
  destinationWarehouseId: z
    .string()
    .trim()
    .min(1, 'Select an active destination warehouse')
    .pipe(uuidSchema),
  returnDate: z.string().trim().min(1, 'Date is required').pipe(isoDateSchema),
  reason: z.enum(RETURN_REASONS, { message: 'Select a return reason' }),
  notes: z.string().trim().max(500, 'Max 500 characters'),
  items: z
    .array(returnLineFormSchema)
    .min(1, 'At least one return item is required')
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
      { message: 'Each material can only appear once per return record' },
    ),
});

export type ReturnFormValues = z.infer<typeof returnFormSchema>;

export function createEmptyReturnLine(): ReturnLineFormValues {
  return { materialId: '', unit: 'bag', returnedQuantity: '' };
}

export function getReturnFormDefaults(): ReturnFormValues {
  return {
    sourceSiteId: '',
    destinationWarehouseId: '',
    returnDate: getTodayIsoDate(),
    reason: 'UNUSED_MATERIAL',
    notes: '',
    items: [createEmptyReturnLine()],
  };
}

export function buildReturnPayload(values: ReturnFormValues): CreateMaterialReturnRequest {
  const notes = values.notes.trim();

  return {
    sourceSiteId: values.sourceSiteId.trim(),
    destinationWarehouseId: values.destinationWarehouseId.trim(),
    returnDate: values.returnDate.trim(),
    reason: values.reason as ReturnReason,
    ...(notes ? { notes } : {}),
    items: values.items.map((item) => ({
      materialId: item.materialId.trim(),
      unit: item.unit as MeasurementUnit,
      returnedQuantity: item.returnedQuantity.trim(),
    })),
  };
}
