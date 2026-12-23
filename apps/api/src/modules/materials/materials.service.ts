import {
  MEASUREMENT_UNITS,
  type CreateMaterialInput,
  type ListMaterialsQuery,
  type PaginatedResponse,
  type UpdateMaterialInput,
} from '@inventory/shared';
import { AppError, ConflictError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import { assertNonNegativeQuantity } from '../../lib/quantity.js';
import type { DataStore, Material } from '../../store/index.js';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

function assertCategoryExists(store: DataStore, categoryId: string): void {
  if (!store.materialCategories.exists(categoryId)) {
    throw new AppError(
      400,
      'INVALID_CATEGORY_ID',
      `Referenced material category does not exist: ${categoryId}`,
      { categoryId },
    );
  }
}

function assertSupportedUnit(unit: string): void {
  if (!(MEASUREMENT_UNITS as readonly string[]).includes(unit)) {
    throw new AppError(400, 'UNSUPPORTED_UNIT', `Unsupported measurement unit: ${unit}`, {
      unit,
      supportedUnits: MEASUREMENT_UNITS,
    });
  }
}

function normalizeReorderLevel(value: string): string {
  try {
    return assertNonNegativeQuantity(value);
  } catch (error) {
    throw new AppError(
      400,
      'INVALID_REORDER_LEVEL',
      error instanceof Error ? error.message : 'Invalid reorder level',
      { reorderLevel: value },
    );
  }
}

export function listMaterials(
  store: DataStore,
  query: ListMaterialsQuery,
): PaginatedResponse<Material> {
  const searchTerm = query.q ? normalizeKey(query.q) : undefined;
  const sortField = query.sort ?? 'name';
  const sortMultiplier = query.order === 'asc' ? 1 : -1;

  const filtered = store.materials.findAll((material) => {
    if (query.categoryId !== undefined && material.categoryId !== query.categoryId) {
      return false;
    }
    if (query.isActive !== undefined && material.isActive !== query.isActive) {
      return false;
    }
    if (searchTerm) {
      const nameMatches = material.name.toLowerCase().includes(searchTerm);
      const codeMatches = material.materialCode.toLowerCase().includes(searchTerm);
      if (!nameMatches && !codeMatches) {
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

export function getMaterialById(store: DataStore, id: string): Material {
  const material = store.materials.getById(id);
  if (!material) {
    throw new NotFoundError('Material', id);
  }
  return material;
}

export function createMaterial(store: DataStore, input: CreateMaterialInput): Material {
  const normalizedCode = normalizeKey(input.materialCode);
  const duplicate = store.materials.findOne(
    (material) => normalizeKey(material.materialCode) === normalizedCode,
  );
  if (duplicate) {
    throw new ConflictError(
      'DUPLICATE_MATERIAL_CODE',
      `A material with code "${input.materialCode}" already exists`,
      { materialCode: input.materialCode },
    );
  }

  assertCategoryExists(store, input.categoryId);
  assertSupportedUnit(input.unit);

  const normalizedReorderLevel =
    input.reorderLevel !== undefined ? normalizeReorderLevel(input.reorderLevel) : undefined;

  return store.materials.create({
    materialCode: input.materialCode.trim(),
    name: input.name.trim(),
    categoryId: input.categoryId,
    unit: input.unit,
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(normalizedReorderLevel !== undefined ? { reorderLevel: normalizedReorderLevel } : {}),
    isActive: input.isActive,
  });
}

export function updateMaterial(store: DataStore, id: string, input: UpdateMaterialInput): Material {
  const existing = store.materials.getById(id);
  if (!existing) {
    throw new NotFoundError('Material', id);
  }

  if (input.materialCode !== undefined) {
    const normalizedCode = normalizeKey(input.materialCode);
    const conflict = store.materials.findOne(
      (material) => material.id !== id && normalizeKey(material.materialCode) === normalizedCode,
    );
    if (conflict) {
      throw new ConflictError(
        'DUPLICATE_MATERIAL_CODE',
        `A material with code "${input.materialCode}" already exists`,
        { materialCode: input.materialCode },
      );
    }
  }

  if (input.categoryId !== undefined) {
    assertCategoryExists(store, input.categoryId);
  }

  if (input.unit !== undefined) {
    assertSupportedUnit(input.unit);
  }

  const normalizedReorderLevel =
    input.reorderLevel !== undefined ? normalizeReorderLevel(input.reorderLevel) : undefined;

  const updated = store.materials.update(id, {
    ...(input.materialCode !== undefined ? { materialCode: input.materialCode.trim() } : {}),
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
    ...(input.unit !== undefined ? { unit: input.unit } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(normalizedReorderLevel !== undefined ? { reorderLevel: normalizedReorderLevel } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  });

  if (!updated) {
    throw new NotFoundError('Material', id);
  }

  return updated;
}

export function deleteMaterial(store: DataStore, id: string): void {
  const existing = store.materials.getById(id);
  if (!existing) {
    throw new NotFoundError('Material', id);
  }

  const hasBalances = store.stockBalances.listByMaterial(id).length > 0;
  const hasMovements = store.stockMovements.listByMaterial(id).length > 0;
  const hasConsumptions =
    store.materialConsumptions.findAll((record) =>
      record.items.some((item) => item.materialId === id),
    ).length > 0;

  if (hasBalances || hasMovements || hasConsumptions) {
    throw new ConflictError(
      'MATERIAL_IN_USE',
      `Cannot delete material "${existing.materialCode}" because stock balances, movement history, or consumption records exist for it`,
      { materialId: id, hasBalances, hasMovements, hasConsumptions },
    );
  }

  store.materials.delete(id);
}
