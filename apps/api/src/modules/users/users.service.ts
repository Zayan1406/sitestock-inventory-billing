import type {
  CreateUserInput,
  ListUsersQuery,
  PaginatedResponse,
  PublicUserDto,
  UpdateUserInput,
  UserRole,
} from '@inventory/shared';
import { AppError, ConflictError, NotFoundError } from '../../lib/errors.js';
import { paginate } from '../../lib/pagination.js';
import { hashPassword } from '../../lib/password.js';
import type { DataStore, User } from '../../store/index.js';
import { toPublicUser } from '../auth/auth.service.js';

function assertEmailUnique(store: DataStore, email: string, excludeUserId?: string): void {
  const normalized = email.trim().toLowerCase();
  const duplicate = store.users.findAll(
    (u) => u.id !== excludeUserId && u.email.toLowerCase() === normalized,
  );
  if (duplicate.length > 0) {
    throw new ConflictError(
      'EMAIL_ALREADY_EXISTS',
      `A user with email "${normalized}" already exists`,
      {
        email: normalized,
      },
    );
  }
}

function assertNotLastActiveAdmin(store: DataStore, targetUser: User): void {
  if (targetUser.role !== 'ADMIN' || !targetUser.isActive) {
    return;
  }
  const activeAdmins = store.users.findAll((u) => u.role === 'ADMIN' && u.isActive);
  if (activeAdmins.length <= 1) {
    throw new ConflictError(
      'LAST_ACTIVE_ADMIN',
      'Cannot deactivate or demote the last active administrator account',
      { userId: targetUser.id },
    );
  }
}

function resolveValidatedAssignedSiteIds(
  store: DataStore,
  role: UserRole,
  requestedSiteIds: readonly string[] | undefined,
  existingSiteIds: readonly string[] = [],
): string[] {
  if (requestedSiteIds === undefined) {
    return role === 'SITE_SUPERVISOR' ? [...existingSiteIds] : [];
  }

  if (role !== 'SITE_SUPERVISOR') {
    if (requestedSiteIds.length > 0) {
      throw new AppError(
        400,
        'SITE_ASSIGNMENT_NOT_ALLOWED',
        'Only SITE_SUPERVISOR users may have assigned construction sites',
        { role },
      );
    }
    return [];
  }

  const unique = new Set<string>();
  const existingSet = new Set(existingSiteIds);

  for (const siteId of requestedSiteIds) {
    if (unique.has(siteId)) {
      throw new AppError(
        400,
        'DUPLICATE_ASSIGNED_SITE',
        `Duplicate site ID "${siteId}" in assignedSiteIds`,
        { siteId },
      );
    }
    unique.add(siteId);

    const site = store.sites.getById(siteId);
    if (!site) {
      throw new AppError(400, 'INVALID_SITE_ID', `Assigned site does not exist: ${siteId}`, {
        siteId,
      });
    }

    // Prevent newly assigning inactive/deleted sites; allow retaining an existing assignment when editing other fields.
    if (!existingSet.has(siteId) && site.status !== 'ACTIVE') {
      throw new ConflictError(
        'INACTIVE_SITE',
        `Site "${site.siteCode}" has status "${site.status}" and cannot be newly assigned`,
        { siteId, status: site.status },
      );
    }
  }

  return Array.from(unique);
}

export async function createUserAccount(
  store: DataStore,
  input: CreateUserInput,
): Promise<PublicUserDto> {
  const normalizedEmail = input.email.trim().toLowerCase();
  assertEmailUnique(store, normalizedEmail);
  const assignedSiteIds = resolveValidatedAssignedSiteIds(store, input.role, input.assignedSiteIds);

  const passwordHash = await hashPassword(input.password);
  const created = store.users.create({
    name: input.name,
    email: normalizedEmail,
    passwordHash,
    role: input.role,
    assignedSiteIds,
    isActive: input.isActive,
  });

  return toPublicUser(created);
}

export function listUserAccounts(
  store: DataStore,
  query: ListUsersQuery,
): PaginatedResponse<PublicUserDto> {
  const term = query.q?.trim().toLowerCase();

  const filtered = store.users.findAll((user) => {
    if (query.role && user.role !== query.role) return false;
    if (query.isActive !== undefined && user.isActive !== query.isActive) return false;
    if (term) {
      return user.name.toLowerCase().includes(term) || user.email.toLowerCase().includes(term);
    }
    return true;
  });

  const sortField = query.sort ?? 'createdAt';
  const direction = query.order === 'asc' ? 1 : -1;

  filtered.sort((a, b) => {
    const left = a[sortField];
    const right = b[sortField];
    return left.localeCompare(right) * direction || a.email.localeCompare(b.email);
  });

  const paginated = paginate(filtered, query.page, query.limit);
  return {
    data: paginated.data.map(toPublicUser),
    meta: paginated.meta,
  };
}

export function getUserAccountById(store: DataStore, id: string): PublicUserDto {
  const user = store.users.getById(id);
  if (!user) {
    throw new NotFoundError('User', id);
  }
  return toPublicUser(user);
}

export async function updateUserAccount(
  store: DataStore,
  id: string,
  input: UpdateUserInput,
): Promise<PublicUserDto> {
  const existing = store.users.getById(id);
  if (!existing) {
    throw new NotFoundError('User', id);
  }

  let nextEmail: string | undefined;
  if (input.email !== undefined) {
    nextEmail = input.email.trim().toLowerCase();
    assertEmailUnique(store, nextEmail, id);
  }

  const nextRole = input.role ?? existing.role;
  if (input.role !== undefined && input.role !== 'ADMIN') {
    assertNotLastActiveAdmin(store, existing);
  }

  const shouldUpdateSites = input.assignedSiteIds !== undefined || input.role !== undefined;
  const nextAssignedSiteIds = shouldUpdateSites
    ? resolveValidatedAssignedSiteIds(
        store,
        nextRole,
        input.assignedSiteIds,
        existing.assignedSiteIds,
      )
    : undefined;

  const nextPasswordHash =
    input.password !== undefined ? await hashPassword(input.password) : undefined;

  const updated = store.users.update(id, {
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(nextEmail !== undefined ? { email: nextEmail } : {}),
    ...(input.role !== undefined ? { role: input.role } : {}),
    ...(nextAssignedSiteIds !== undefined ? { assignedSiteIds: nextAssignedSiteIds } : {}),
    ...(nextPasswordHash !== undefined ? { passwordHash: nextPasswordHash } : {}),
  });
  if (!updated) {
    throw new NotFoundError('User', id);
  }

  if (nextPasswordHash !== undefined) {
    store.sessions.deleteByUserId(id);
  }

  return toPublicUser(updated);
}

export function updateUserAccountStatus(
  store: DataStore,
  id: string,
  isActive: boolean,
): PublicUserDto {
  const existing = store.users.getById(id);
  if (!existing) {
    throw new NotFoundError('User', id);
  }

  if (!isActive) {
    assertNotLastActiveAdmin(store, existing);
  }

  const updated = store.users.update(id, { isActive });
  if (!updated) {
    throw new NotFoundError('User', id);
  }

  if (!isActive) {
    store.sessions.deleteByUserId(id);
  }

  return toPublicUser(updated);
}
