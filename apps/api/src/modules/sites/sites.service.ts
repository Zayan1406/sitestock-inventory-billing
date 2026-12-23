import type {
  CreateSiteInput,
  ListSitesQuery,
  PaginatedResponse,
  UpdateSiteInput,
} from '@inventory/shared';
import { AppError, ConflictError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import type { DataStore, Site } from '../../store/index.js';

function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

function assertValidDateRange(
  startDate: string | undefined,
  expectedEndDate: string | undefined,
): void {
  if (startDate && expectedEndDate && expectedEndDate < startDate) {
    throw new AppError(
      400,
      'INVALID_DATE_RANGE',
      'expectedEndDate cannot be earlier than startDate',
      { startDate, expectedEndDate },
    );
  }
}

export function listSites(
  store: DataStore,
  query: ListSitesQuery,
  scope?: { allowedSiteIds?: readonly string[] },
): PaginatedResponse<Site> {
  const searchTerm = query.q ? normalizeKey(query.q) : undefined;
  const sortField = query.sort ?? 'name';
  const sortMultiplier = query.order === 'asc' ? 1 : -1;
  const allowedSet = scope?.allowedSiteIds ? new Set(scope.allowedSiteIds) : undefined;

  const filtered = store.sites.findAll((site) => {
    if (allowedSet && !allowedSet.has(site.id)) {
      return false;
    }
    if (query.status !== undefined && site.status !== query.status) {
      return false;
    }
    if (searchTerm) {
      const nameMatches = site.name.toLowerCase().includes(searchTerm);
      const codeMatches = site.siteCode.toLowerCase().includes(searchTerm);
      if (!nameMatches && !codeMatches) {
        return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => a[sortField].localeCompare(b[sortField]) * sortMultiplier);

  return paginate(filtered, query.page, query.limit);
}

export function getSiteById(store: DataStore, id: string): Site {
  const site = store.sites.getById(id);
  if (!site) {
    throw new NotFoundError('Site', id);
  }
  return site;
}

export function createSite(store: DataStore, input: CreateSiteInput): Site {
  const normalizedCode = normalizeKey(input.siteCode);
  const duplicate = store.sites.findOne((site) => normalizeKey(site.siteCode) === normalizedCode);
  if (duplicate) {
    throw new ConflictError(
      'DUPLICATE_SITE_CODE',
      `A construction site with code "${input.siteCode}" already exists`,
      { siteCode: input.siteCode },
    );
  }

  assertValidDateRange(input.startDate, input.expectedEndDate);

  return store.sites.create({
    siteCode: input.siteCode.trim(),
    name: input.name.trim(),
    address: input.address.trim(),
    ...(input.city !== undefined ? { city: input.city } : {}),
    ...(input.state !== undefined ? { state: input.state } : {}),
    ...(input.pincode !== undefined ? { pincode: input.pincode } : {}),
    ...(input.siteManager !== undefined ? { siteManager: input.siteManager } : {}),
    ...(input.contactNumber !== undefined ? { contactNumber: input.contactNumber.trim() } : {}),
    ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
    ...(input.expectedEndDate !== undefined ? { expectedEndDate: input.expectedEndDate } : {}),
    status: input.status,
    ...(input.description !== undefined ? { description: input.description } : {}),
  });
}

export function updateSite(store: DataStore, id: string, input: UpdateSiteInput): Site {
  const existing = store.sites.getById(id);
  if (!existing) {
    throw new NotFoundError('Site', id);
  }

  if (input.siteCode !== undefined) {
    const normalizedCode = normalizeKey(input.siteCode);
    const conflict = store.sites.findOne(
      (site) => site.id !== id && normalizeKey(site.siteCode) === normalizedCode,
    );
    if (conflict) {
      throw new ConflictError(
        'DUPLICATE_SITE_CODE',
        `A construction site with code "${input.siteCode}" already exists`,
        { siteCode: input.siteCode },
      );
    }
  }

  const nextStartDate = input.startDate ?? existing.startDate;
  const nextExpectedEndDate = input.expectedEndDate ?? existing.expectedEndDate;
  assertValidDateRange(nextStartDate, nextExpectedEndDate);

  const updated = store.sites.update(id, {
    ...(input.siteCode !== undefined ? { siteCode: input.siteCode.trim() } : {}),
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.address !== undefined ? { address: input.address.trim() } : {}),
    ...(input.city !== undefined ? { city: input.city } : {}),
    ...(input.state !== undefined ? { state: input.state } : {}),
    ...(input.pincode !== undefined ? { pincode: input.pincode } : {}),
    ...(input.siteManager !== undefined ? { siteManager: input.siteManager } : {}),
    ...(input.contactNumber !== undefined ? { contactNumber: input.contactNumber.trim() } : {}),
    ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
    ...(input.expectedEndDate !== undefined ? { expectedEndDate: input.expectedEndDate } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
  });

  if (!updated) {
    throw new NotFoundError('Site', id);
  }

  return updated;
}

export function deleteSite(store: DataStore, id: string): void {
  const existing = store.sites.getById(id);
  if (!existing) {
    throw new NotFoundError('Site', id);
  }

  const hasBalances = store.stockBalances.listByLocation('SITE', id).length > 0;
  const hasMovements = store.stockMovements.listByLocation('SITE', id).length > 0;
  if (hasBalances || hasMovements) {
    throw new ConflictError(
      'SITE_IN_USE',
      `Cannot delete site "${existing.siteCode}" because stock balances or movement history exist for it`,
      { siteId: id, hasBalances, hasMovements },
    );
  }

  store.sites.delete(id);
}
