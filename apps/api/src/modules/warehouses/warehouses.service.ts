import type {
  CreateWarehouseInput,
  ListWarehousesQuery,
  PaginatedResponse,
  UpdateWarehouseInput,
} from '@inventory/shared';
import { ConflictError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import type { DataStore, Warehouse } from '../../store/index.js';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

export function listWarehouses(
  store: DataStore,
  query: ListWarehousesQuery,
): PaginatedResponse<Warehouse> {
  const searchTerm = query.q ? normalizeKey(query.q) : undefined;
  const sortField = query.sort ?? 'name';
  const sortMultiplier = query.order === 'asc' ? 1 : -1;

  const filtered = store.warehouses.findAll((warehouse) => {
    if (query.isActive !== undefined && warehouse.isActive !== query.isActive) {
      return false;
    }
    if (searchTerm) {
      const nameMatches = warehouse.name.toLowerCase().includes(searchTerm);
      const codeMatches = warehouse.warehouseCode.toLowerCase().includes(searchTerm);
      if (!nameMatches && !codeMatches) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => a[sortField].localeCompare(b[sortField]) * sortMultiplier);

  return paginate(filtered, query.page, query.limit);
}

export function getWarehouseById(store: DataStore, id: string): Warehouse {
  const warehouse = store.warehouses.getById(id);
  if (!warehouse) {
    throw new NotFoundError('Warehouse', id);
  }
  return warehouse;
}

export function createWarehouse(store: DataStore, input: CreateWarehouseInput): Warehouse {
  const normalizedCode = normalizeKey(input.warehouseCode);
  const duplicate = store.warehouses.findOne(
    (warehouse) => normalizeKey(warehouse.warehouseCode) === normalizedCode,
  );
  if (duplicate) {
    throw new ConflictError(
      'DUPLICATE_WAREHOUSE_CODE',
      `A warehouse with code "${input.warehouseCode}" already exists`,
      { warehouseCode: input.warehouseCode },
    );
  }

  return store.warehouses.create({
    warehouseCode: input.warehouseCode.trim(),
    name: input.name.trim(),
    address: input.address.trim(),
    ...(input.city !== undefined ? { city: input.city } : {}),
    ...(input.state !== undefined ? { state: input.state } : {}),
    ...(input.pincode !== undefined ? { pincode: input.pincode } : {}),
    ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson } : {}),
    ...(input.phone !== undefined ? { phone: input.phone.trim() } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    isActive: input.isActive,
  });
}

export function updateWarehouse(
  store: DataStore,
  id: string,
  input: UpdateWarehouseInput,
): Warehouse {
  const existing = store.warehouses.getById(id);
  if (!existing) {
    throw new NotFoundError('Warehouse', id);
  }

  if (input.warehouseCode !== undefined) {
    const normalizedCode = normalizeKey(input.warehouseCode);
    const conflict = store.warehouses.findOne(
      (warehouse) =>
        warehouse.id !== id && normalizeKey(warehouse.warehouseCode) === normalizedCode,
    );
    if (conflict) {
      throw new ConflictError(
        'DUPLICATE_WAREHOUSE_CODE',
        `A warehouse with code "${input.warehouseCode}" already exists`,
        { warehouseCode: input.warehouseCode },
      );
    }
  }

  const updated = store.warehouses.update(id, {
    ...(input.warehouseCode !== undefined ? { warehouseCode: input.warehouseCode.trim() } : {}),
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.address !== undefined ? { address: input.address.trim() } : {}),
    ...(input.city !== undefined ? { city: input.city } : {}),
    ...(input.state !== undefined ? { state: input.state } : {}),
    ...(input.pincode !== undefined ? { pincode: input.pincode } : {}),
    ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson } : {}),
    ...(input.phone !== undefined ? { phone: input.phone.trim() } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  });

  if (!updated) {
    throw new NotFoundError('Warehouse', id);
  }

  return updated;
}

export function deleteWarehouse(store: DataStore, id: string): void {
  const existing = store.warehouses.getById(id);
  if (!existing) {
    throw new NotFoundError('Warehouse', id);
  }

  const hasBalances = store.stockBalances.listByLocation('WAREHOUSE', id).length > 0;
  const hasMovements = store.stockMovements.listByLocation('WAREHOUSE', id).length > 0;
  if (hasBalances || hasMovements) {
    throw new ConflictError(
      'WAREHOUSE_IN_USE',
      `Cannot delete warehouse "${existing.warehouseCode}" because stock balances or movement history exist for it`,
      { warehouseId: id, hasBalances, hasMovements },
    );
  }

  store.warehouses.delete(id);
}
