import { z } from 'zod';
import type { CategoryDto, CreateCategoryInput, UpdateCategoryInput } from '@inventory/shared';

export const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Category name is required')
    .max(100, 'Category name must be 100 characters or fewer'),
  description: z.string().trim().max(500, 'Description must be 500 characters or fewer'),
  isActive: z.boolean(),
});

export type CategoryFormValues = z.infer<typeof categoryFormSchema>;

export function getCategoryFormDefaults(category?: CategoryDto): CategoryFormValues {
  if (!category) {
    return {
      name: '',
      description: '',
      isActive: true,
    };
  }
  return {
    name: category.name,
    description: category.description ?? '',
    isActive: category.isActive,
  };
}

export function buildCreateCategoryPayload(values: CategoryFormValues): CreateCategoryInput {
  const name = values.name.trim();
  const description = values.description.trim();

  return {
    name,
    ...(description ? { description } : {}),
    isActive: values.isActive,
  };
}

/**
 * Returns only modified fields for PATCH /api/v1/categories/:id, or null if nothing changed.
 * If an existing description is cleared, sends '' so the backend updates the value.
 */
export function buildUpdateCategoryPayload(
  values: CategoryFormValues,
  original: CategoryDto,
): UpdateCategoryInput | null {
  const payload: UpdateCategoryInput = {};
  const trimmedName = values.name.trim();
  const trimmedDescription = values.description.trim();
  const originalDescription = original.description ?? '';

  if (trimmedName !== original.name) {
    payload.name = trimmedName;
  }
  if (trimmedDescription !== originalDescription) {
    payload.description = trimmedDescription;
  }
  if (values.isActive !== original.isActive) {
    payload.isActive = values.isActive;
  }

  return Object.keys(payload).length > 0 ? payload : null;
}
