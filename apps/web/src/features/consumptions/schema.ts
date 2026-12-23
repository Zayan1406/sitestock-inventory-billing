import { z } from 'zod';
import {
  MEASUREMENT_UNITS,
  isoDateSchema,
  positiveDecimalStringSchema,
  uuidSchema,
  type CreateMaterialConsumptionRequest,
  type MeasurementUnit,
} from '@inventory/shared';
import { getTodayIsoDate } from '../../lib/decimal.js';

export const consumptionLineFormSchema = z.object({
  materialId: z.string().trim().min(1, 'Select a material').pipe(uuidSchema),
  unit: z.enum(MEASUREMENT_UNITS),
  consumedQuantity: z
    .string()
    .trim()
    .min(1, 'Quantity is required')
    .pipe(positiveDecimalStringSchema),
  reason: z.string().trim().max(300, 'Max 300 characters'),
});

export type ConsumptionLineFormValues = z.infer<typeof consumptionLineFormSchema>;

export const consumptionFormSchema = z.object({
  siteId: z.string().trim().min(1, 'Select an ACTIVE construction site').pipe(uuidSchema),
  consumptionDate: z.string().trim().min(1, 'Date is required').pipe(isoDateSchema),
  workDescription: z.string().trim().max(300, 'Max 300 characters'),
  referenceNumber: z.string().trim().max(80, 'Max 80 characters'),
  notes: z.string().trim().max(500, 'Max 500 characters'),
  items: z
    .array(consumptionLineFormSchema)
    .min(1, 'At least one consumption item is required')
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
      { message: 'Each material can only appear once per consumption record' },
    ),
});

export type ConsumptionFormValues = z.infer<typeof consumptionFormSchema>;

export function createEmptyConsumptionLine(): ConsumptionLineFormValues {
  return { materialId: '', unit: 'bag', consumedQuantity: '', reason: '' };
}

export function getConsumptionFormDefaults(): ConsumptionFormValues {
  return {
    siteId: '',
    consumptionDate: getTodayIsoDate(),
    workDescription: '',
    referenceNumber: '',
    notes: '',
    items: [createEmptyConsumptionLine()],
  };
}

export function buildConsumptionPayload(
  values: ConsumptionFormValues,
): CreateMaterialConsumptionRequest {
  const workDescription = values.workDescription.trim();
  const referenceNumber = values.referenceNumber.trim();
  const notes = values.notes.trim();

  return {
    siteId: values.siteId.trim(),
    consumptionDate: values.consumptionDate.trim(),
    ...(workDescription ? { workDescription } : {}),
    ...(referenceNumber ? { referenceNumber } : {}),
    ...(notes ? { notes } : {}),
    items: values.items.map((item) => {
      const reason = item.reason.trim();
      return {
        materialId: item.materialId.trim(),
        unit: item.unit as MeasurementUnit,
        consumedQuantity: item.consumedQuantity.trim(),
        ...(reason ? { reason } : {}),
      };
    }),
  };
}
