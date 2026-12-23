import { z } from 'zod';
import {
  MEASUREMENT_UNITS,
  decimalStringSchema,
  uuidSchema,
  type CreateMaterialInput,
  type MaterialDto,
  type MeasurementUnit,
  type UpdateMaterialInput,
} from '@inventory/shared';

export const materialFormSchema = z.object({
  materialCode: z
    .string()
    .trim()
    .min(1, 'Material code is required')
    .max(50, 'Material code must be 50 characters or fewer'),
  name: z
    .string()
    .trim()
    .min(1, 'Material name is required')
    .max(150, 'Material name must be 150 characters or fewer'),
  categoryId: z.string().trim().min(1, 'Category is required').pipe(uuidSchema),
  unit: z.enum(MEASUREMENT_UNITS, {
    message: 'Select a supported measurement unit',
  }),
  description: z.string().trim().max(500, 'Description must be 500 characters or fewer'),
  reorderLevel: z
    .string()
    .trim()
    .refine(
      (value) => value === '' || decimalStringSchema.safeParse(value).success,
      'Must be a non-negative decimal with up to 4 decimal places (e.g. 50 or 12.5000)',
    ),
  isActive: z.boolean(),
});

export type MaterialFormValues = z.infer<typeof materialFormSchema>;

export function getMaterialFormDefaults(
  material?: MaterialDto,
  fallbackCategoryId = '',
): MaterialFormValues {
  if (!material) {
    return {
      materialCode: '',
      name: '',
      categoryId: fallbackCategoryId,
      unit: 'bag',
      description: '',
      reorderLevel: '',
      isActive: true,
    };
  }
  return {
    materialCode: material.materialCode,
    name: material.name,
    categoryId: material.categoryId,
    unit: material.unit,
    description: material.description ?? '',
    reorderLevel: material.reorderLevel ?? '',
    isActive: material.isActive,
  };
}

export function buildCreateMaterialPayload(values: MaterialFormValues): CreateMaterialInput {
  const description = values.description.trim();
  const reorderLevel = values.reorderLevel.trim();

  return {
    materialCode: values.materialCode.trim(),
    name: values.name.trim(),
    categoryId: values.categoryId.trim(),
    unit: values.unit as MeasurementUnit,
    ...(description ? { description } : {}),
    ...(reorderLevel ? { reorderLevel } : {}),
    isActive: values.isActive,
  };
}

/**
 * Returns only changed fields for PATCH /api/v1/materials/:id, or null if nothing changed.
 * Empty reorderLevel is omitted because the backend decimalStringSchema rejects empty strings.
 */
export function buildUpdateMaterialPayload(
  values: MaterialFormValues,
  original: MaterialDto,
): UpdateMaterialInput | null {
  const payload: UpdateMaterialInput = {};
  const trimmedCode = values.materialCode.trim();
  const trimmedName = values.name.trim();
  const trimmedCategoryId = values.categoryId.trim();
  const trimmedDescription = values.description.trim();
  const trimmedReorderLevel = values.reorderLevel.trim();

  if (trimmedCode !== original.materialCode) {
    payload.materialCode = trimmedCode;
  }
  if (trimmedName !== original.name) {
    payload.name = trimmedName;
  }
  if (trimmedCategoryId !== original.categoryId) {
    payload.categoryId = trimmedCategoryId;
  }
  if (values.unit !== original.unit) {
    payload.unit = values.unit as MeasurementUnit;
  }
  if (trimmedDescription !== (original.description ?? '')) {
    payload.description = trimmedDescription;
  }
  if (trimmedReorderLevel !== '' && trimmedReorderLevel !== (original.reorderLevel ?? '')) {
    payload.reorderLevel = trimmedReorderLevel;
  }
  if (values.isActive !== original.isActive) {
    payload.isActive = values.isActive;
  }

  return Object.keys(payload).length > 0 ? payload : null;
}
