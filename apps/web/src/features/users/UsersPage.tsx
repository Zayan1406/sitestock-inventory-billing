import { useMemo, useState } from 'react';
import { USER_ROLES, type PublicUserDto, type UserRole } from '@inventory/shared';
import { EditIcon, PlusIcon, SearchIcon } from '../../components/Icons.js';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FeedbackBanner,
  INPUT_CLASS,
  LoadingBlock,
  PaginationBar,
  SectionHeader,
  type BadgeTone,
} from '../../components/ui.js';
import { formatApiErrorMessage } from '../../lib/api-client.js';
import { formatDateTime } from '../../lib/format.js';
import { useDebouncedValue } from '../../lib/use-debounced-value.js';
import { ROLE_LABELS, useAuth } from '../auth/AuthProvider.js';
import { useAllSites } from '../sites/api.js';
import { useUpdateUserStatus, useUsers, type SortOrder, type UserSortField } from './api.js';
import { UserFormModal } from './UserFormModal.js';

function roleTone(role: UserRole): BadgeTone {
  switch (role) {
    case 'ADMIN':
      return 'amber';
    case 'INVENTORY_MANAGER':
      return 'indigo';
    case 'WAREHOUSE_MANAGER':
      return 'blue';
    case 'SITE_SUPERVISOR':
      return 'slate';
    case 'VIEWER':
      return 'neutral';
  }
}

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const sitesQuery = useAllSites();
  const siteById = useMemo(
    () => new Map((sitesQuery.data ?? []).map((s) => [s.id, s])),
    [sitesQuery.data],
  );
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sort, setSort] = useState<UserSortField>('createdAt');
  const [order, setOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<PublicUserDto | undefined>(undefined);
  const [statusTarget, setStatusTarget] = useState<PublicUserDto | undefined>(undefined);
  const [statusError, setStatusError] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<
    { tone: 'success' | 'error'; message: string } | undefined
  >(undefined);

  const query = useUsers({
    page,
    limit,
    sort,
    order,
    q: debouncedSearch,
    role: roleFilter || undefined,
    isActive: statusFilter === 'all' ? undefined : statusFilter === 'active',
  });

  const statusMutation = useUpdateUserStatus();

  const hasActiveFilters =
    Boolean(debouncedSearch.trim()) || Boolean(roleFilter) || statusFilter !== 'all';

  function clearFilters() {
    setSearchInput('');
    setRoleFilter('');
    setStatusFilter('all');
    setPage(1);
  }

  function openCreate() {
    setEditingUser(undefined);
    setFormOpen(true);
  }

  function openEdit(user: PublicUserDto) {
    setEditingUser(user);
    setFormOpen(true);
  }

  function openStatusConfirm(user: PublicUserDto) {
    setStatusError(undefined);
    setStatusTarget(user);
  }

  async function handleConfirmStatusChange() {
    if (!statusTarget || statusMutation.isPending) return;
    setStatusError(undefined);
    const nextActive = !statusTarget.isActive;
    try {
      const updated = await statusMutation.mutateAsync({
        id: statusTarget.id,
        input: { isActive: nextActive },
      });
      setFeedback({
        tone: 'success',
        message: nextActive
          ? `User "${updated.name}" activated.`
          : `User "${updated.name}" deactivated and signed out of all active sessions.`,
      });
      setStatusTarget(undefined);
    } catch (error) {
      setStatusError(
        formatApiErrorMessage(error, 'Unable to update user status. Please try again.'),
      );
    }
  }

  return (
    <section aria-labelledby="users-heading" className="space-y-4">
      <SectionHeader
        title="User Management"
        subtitle="Administrator-only management of SiteStock accounts, roles, and active status. Accounts live in server memory for this demo."
        action={
          <Button variant="primary" onClick={openCreate}>
            <PlusIcon className="h-4 w-4" />
            Add User
          </Button>
        }
      />

      {feedback ? (
        <FeedbackBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(undefined)}
        />
      ) : null}

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <label htmlFor="user-search" className="sr-only">
              Search users
            </label>
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="user-search"
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name or email…"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>

          <div className="md:col-span-3">
            <label htmlFor="user-role-filter" className="sr-only">
              Filter by role
            </label>
            <select
              id="user-role-filter"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as UserRole | '');
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="">All roles</option>
              {USER_ROLES.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABELS[role]}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="user-status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="user-status-filter"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          <div className="flex gap-2 md:col-span-3">
            <select
              aria-label="Sort users"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as UserSortField);
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="createdAt">Sort: Created</option>
              <option value="name">Sort: Name</option>
              <option value="email">Sort: Email</option>
              <option value="role">Sort: Role</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
                setPage(1);
              }}
              className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {order === 'asc' ? 'Asc' : 'Desc'}
            </button>
          </div>
        </div>
      </Card>

      {query.isPending ? (
        <LoadingBlock label="Loading users…" />
      ) : query.isError ? (
        <ErrorBanner
          title="Unable to load users"
          message={formatApiErrorMessage(query.error, 'Please try again.')}
          onRetry={() => void query.refetch()}
        />
      ) : query.data.data.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title={hasActiveFilters ? 'No users match your filters' : 'No user accounts found'}
            description={
              hasActiveFilters
                ? 'Try clearing your search, role, or status filters.'
                : 'Create a user account to assign access permissions.'
            }
          />
          <div className="mt-4 flex justify-center">
            {hasActiveFilters ? (
              <Button variant="secondary" onClick={clearFilters}>
                Clear Filters
              </Button>
            ) : (
              <Button variant="primary" onClick={openCreate}>
                <PlusIcon className="h-4 w-4" />
                Add User
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Assigned Sites</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Updated</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {query.data.data.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">
                          {u.name}{' '}
                          {isSelf ? (
                            <span className="ml-1 text-[11px] font-normal text-slate-400">
                              (You)
                            </span>
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <Badge tone={roleTone(u.role)}>{ROLE_LABELS[u.role]}</Badge>
                      </td>
                      <td className="max-w-xs px-5 py-3">
                        {u.role !== 'SITE_SUPERVISOR' ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : u.assignedSiteIds.length === 0 ? (
                          <Badge tone="amber">None assigned</Badge>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {u.assignedSiteIds.map((siteId) => {
                              const site = siteById.get(siteId);
                              return (
                                <Badge key={siteId} tone="slate">
                                  {site ? `${site.name} (${site.siteCode})` : siteId}
                                </Badge>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <Badge tone={u.isActive ? 'emerald' : 'neutral'}>
                          {u.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-500">
                        {formatDateTime(u.updatedAt)}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openEdit(u)}
                            aria-label={`Edit ${u.name}`}
                          >
                            <EditIcon className="h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openStatusConfirm(u)}
                          >
                            {u.isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-2">
            <select
              aria-label="Users per page"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
            >
              <option value={10}>10 / page</option>
              <option value={20}>20 / page</option>
              <option value={50}>50 / page</option>
            </select>
            <div className="flex-1">
              <PaginationBar
                page={query.data.meta.page}
                totalPages={query.data.meta.totalPages}
                total={query.data.meta.total}
                itemLabel="users"
                onPageChange={setPage}
              />
            </div>
          </div>
        </Card>
      )}

      <UserFormModal
        open={formOpen}
        user={editingUser}
        onClose={() => setFormOpen(false)}
        onSuccess={(message) => setFeedback({ tone: 'success', message })}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.isActive ? 'Deactivate User Account' : 'Activate User Account'}
        message={
          statusTarget?.isActive
            ? `Deactivate "${statusTarget.name}" (${statusTarget.email})? All active sessions for this user will be revoked immediately. The last active administrator cannot be deactivated.`
            : statusTarget
              ? `Activate "${statusTarget.name}" (${statusTarget.email}) so they can sign in again?`
              : ''
        }
        confirmLabel={statusTarget?.isActive ? 'Deactivate User' : 'Activate User'}
        isPending={statusMutation.isPending}
        errorMessage={statusError}
        onCancel={() => {
          setStatusTarget(undefined);
          setStatusError(undefined);
        }}
        onConfirm={() => void handleConfirmStatusChange()}
      />
    </section>
  );
}
