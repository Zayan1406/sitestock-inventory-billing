import type {
  CreateCategoryInput,
  ListCategoriesQuery,
  PaginatedResponse,
  UpdateCategoryInput,
} from '@inventory/shared';
import { ConflictError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import type { DataStore, MaterialCategory } from '../../store/index.js';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

export function listCategories(
  store: DataStore,
  query: ListCategoriesQuery,
): PaginatedResponse<MaterialCategory> {
  const searchTerm = query.q ? normalizeKey(query.q) : undefined;
  const sortField = query.sort ?? 'name';
  const sortMultiplier = query.order === 'asc' ? 1 : -1;

  const filtered = store.materialCategories.findAll((category) => {
    if (query.isActive !== undefined && category.isActive !== query.isActive) {
      return false;
    }
    if (searchTerm) {
      const nameMatches = category.name.toLowerCase().includes(searchTerm);
      const descMatches = category.description?.toLowerCase().includes(searchTerm) ?? false;
      if (!nameMatches && !descMatches) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => {
    const left = a[sortField];
    const right = b[sortField];
    return left.localeCompare(right) * sortMultiplier;
  });

  return paginate(filtered, query.page, query.limit);
}

export function getCategoryById(store: DataStore, id: string): MaterialCategory {
  const category = store.materialCategories.getById(id);
  if (!category) {
    throw new NotFoundError('MaterialCategory', id);
  }
  return category;
}

export function createCategory(store: DataStore, input: CreateCategoryInput): MaterialCategory {
  const normalizedName = normalizeKey(input.name);
  const existing = store.materialCategories.findOne(
    (category) => normalizeKey(category.name) === normalizedName,
  );
  if (existing) {
    throw new ConflictError(
      'DUPLICATE_CATEGORY_NAME',
      `A material category named "${input.name}" already exists`,
      { name: input.name },
    );
  }

  return store.materialCategories.create({
    name: input.name.trim(),
    ...(input.description !== undefined ? { description: input.description } : {}),
    isActive: input.isActive,
  });
}

export function updateCategory(
  store: DataStore,
  id: string,
  input: UpdateCategoryInput,
): MaterialCategory {
  const existing = store.materialCategories.getById(id);
  if (!existing) {
    throw new NotFoundError('MaterialCategory', id);
  }

  if (input.name !== undefined) {
    const normalizedName = normalizeKey(input.name);
    const conflict = store.materialCategories.findOne(
      (category) => category.id !== id && normalizeKey(category.name) === normalizedName,
    );
    if (conflict) {
      throw new ConflictError(
        'DUPLICATE_CATEGORY_NAME',
        `A material category named "${input.name}" already exists`,
        { name: input.name },
      );
    }
  }

  const updated = store.materialCategories.update(id, {
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  });

  if (!updated) {
    throw new NotFoundError('MaterialCategory', id);
  }

  return updated;
}

export function deleteCategory(store: DataStore, id: string): void {
  const existing = store.materialCategories.getById(id);
  if (!existing) {
    throw new NotFoundError('MaterialCategory', id);
  }

  const referencingMaterial = store.materials.findOne((material) => material.categoryId === id);
  if (referencingMaterial) {
    throw new ConflictError(
      'CATEGORY_IN_USE',
      `Cannot delete category "${existing.name}" because it is referenced by existing materials`,
      { categoryId: id },
    );
  }

  store.materialCategories.delete(id);
}
