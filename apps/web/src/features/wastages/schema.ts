import { z } from 'zod';
import {
  MEASUREMENT_UNITS,
  WASTAGE_REASONS,
  isoDateSchema,
  positiveDecimalStringSchema,
  uuidSchema,
  type CreateMaterialWastageRequest,
  type MeasurementUnit,
  type WastageReason,
} from '@inventory/shared';
import { getTodayIsoDate } from '../../lib/decimal.js';

export const wastageLineFormSchema = z.object({
  materialId: z.string().trim().min(1, 'Select a material').pipe(uuidSchema),
  unit: z.enum(MEASUREMENT_UNITS),
  wastedQuantity: z
    .string()
    .trim()
    .min(1, 'Quantity is required')
    .pipe(positiveDecimalStringSchema),
  reason: z.string().trim().max(300, 'Max 300 characters'),
});

export type WastageLineFormValues = z.infer<typeof wastageLineFormSchema>;

export const wastageFormSchema = z.object({
  siteId: z.string().trim().min(1, 'Select an ACTIVE construction site').pipe(uuidSchema),
  wastageDate: z.string().trim().min(1, 'Date is required').pipe(isoDateSchema),
  reason: z.enum(WASTAGE_REASONS, { message: 'Select a wastage reason' }),
  description: z.string().trim().max(300, 'Max 300 characters'),
  notes: z.string().trim().max(500, 'Max 500 characters'),
  items: z
    .array(wastageLineFormSchema)
    .min(1, 'At least one wastage item is required')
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
      { message: 'Each material can only appear once per wastage record' },
    ),
});

export type WastageFormValues = z.infer<typeof wastageFormSchema>;

export function createEmptyWastageLine(): WastageLineFormValues {
  return { materialId: '', unit: 'bag', wastedQuantity: '', reason: '' };
}

export function getWastageFormDefaults(): WastageFormValues {
  return {
    siteId: '',
    wastageDate: getTodayIsoDate(),
    reason: 'DAMAGED',
    description: '',
    notes: '',
    items: [createEmptyWastageLine()],
  };
}

export function buildWastagePayload(values: WastageFormValues): CreateMaterialWastageRequest {
  const description = values.description.trim();
  const notes = values.notes.trim();

  return {
    siteId: values.siteId.trim(),
    wastageDate: values.wastageDate.trim(),
    reason: values.reason as WastageReason,
    ...(description ? { description } : {}),
    ...(notes ? { notes } : {}),
    items: values.items.map((item) => {
      const reason = item.reason.trim();
      return {
        materialId: item.materialId.trim(),
        unit: item.unit as MeasurementUnit,
        wastedQuantity: item.wastedQuantity.trim(),
        ...(reason ? { reason } : {}),
      };
    }),
  };
}
