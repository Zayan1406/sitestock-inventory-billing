import type {
  CreateSupplierInput,
  ListSuppliersQuery,
  PaginatedResponse,
  UpdateSupplierInput,
} from '@inventory/shared';
import { ConflictError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import type { DataStore, Supplier } from '../../store/index.js';

export type SupplierReferenceGuard = (supplierId: string) => boolean;

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

export function listSuppliers(
  store: DataStore,
  query: ListSuppliersQuery,
): PaginatedResponse<Supplier> {
  const searchTerm = query.q ? normalizeKey(query.q) : undefined;
  const sortField = query.sort ?? 'name';
  const sortMultiplier = query.order === 'asc' ? 1 : -1;

  const filtered = store.suppliers.findAll((supplier) => {
    if (query.isActive !== undefined && supplier.isActive !== query.isActive) {
      return false;
    }
    if (searchTerm) {
      const nameMatches = supplier.name.toLowerCase().includes(searchTerm);
      const codeMatches = supplier.supplierCode.toLowerCase().includes(searchTerm);
      const phoneMatches = supplier.phone.toLowerCase().includes(searchTerm);
      if (!nameMatches && !codeMatches && !phoneMatches) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => a[sortField].localeCompare(b[sortField]) * sortMultiplier);

  return paginate(filtered, query.page, query.limit);
}

export function getSupplierById(store: DataStore, id: string): Supplier {
  const supplier = store.suppliers.getById(id);
  if (!supplier) {
    throw new NotFoundError('Supplier', id);
  }
  return supplier;
}

export function createSupplier(store: DataStore, input: CreateSupplierInput): Supplier {
  const normalizedCode = normalizeKey(input.supplierCode);
  const duplicate = store.suppliers.findOne(
    (supplier) => normalizeKey(supplier.supplierCode) === normalizedCode,
  );
  if (duplicate) {
    throw new ConflictError(
      'DUPLICATE_SUPPLIER_CODE',
      `A supplier with code "${input.supplierCode}" already exists`,
      { supplierCode: input.supplierCode },
    );
  }

  return store.suppliers.create({
    supplierCode: input.supplierCode.trim(),
    name: input.name.trim(),
    ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson } : {}),
    phone: input.phone.trim(),
    ...(input.email !== undefined ? { email: input.email.trim() } : {}),
    ...(input.address !== undefined ? { address: input.address } : {}),
    ...(input.gstNumber !== undefined ? { gstNumber: input.gstNumber.trim() } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    isActive: input.isActive,
  });
}

export function updateSupplier(store: DataStore, id: string, input: UpdateSupplierInput): Supplier {
  const existing = store.suppliers.getById(id);
  if (!existing) {
    throw new NotFoundError('Supplier', id);
  }

  if (input.supplierCode !== undefined) {
    const normalizedCode = normalizeKey(input.supplierCode);
    const conflict = store.suppliers.findOne(
      (supplier) => supplier.id !== id && normalizeKey(supplier.supplierCode) === normalizedCode,
    );
    if (conflict) {
      throw new ConflictError(
        'DUPLICATE_SUPPLIER_CODE',
        `A supplier with code "${input.supplierCode}" already exists`,
        { supplierCode: input.supplierCode },
      );
    }
  }

  const updated = store.suppliers.update(id, {
    ...(input.supplierCode !== undefined ? { supplierCode: input.supplierCode.trim() } : {}),
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson } : {}),
    ...(input.phone !== undefined ? { phone: input.phone.trim() } : {}),
    ...(input.email !== undefined ? { email: input.email.trim() } : {}),
    ...(input.address !== undefined ? { address: input.address } : {}),
    ...(input.gstNumber !== undefined ? { gstNumber: input.gstNumber.trim() } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
  });

  if (!updated) {
    throw new NotFoundError('Supplier', id);
  }

  return updated;
}

/**
 * Extensible reference guards allow future purchasing/billing modules to block
 * deletion of referenced suppliers without rewriting this service or inventing
 * unused placeholder collections today.
 */
export function deleteSupplier(
  store: DataStore,
  id: string,
  referenceGuards: readonly SupplierReferenceGuard[] = [],
): void {
  const existing = store.suppliers.getById(id);
  if (!existing) {
    throw new NotFoundError('Supplier', id);
  }

  if (referenceGuards.some((isReferenced) => isReferenced(id))) {
    throw new ConflictError(
      'SUPPLIER_IN_USE',
      `Cannot delete supplier "${existing.supplierCode}" because it is referenced by existing records`,
      { supplierId: id },
    );
  }

  store.suppliers.delete(id);
}
