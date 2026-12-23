import { useState } from 'react';
import { PERMISSIONS, type CategoryDto } from '@inventory/shared';
import { useAuth } from '../auth/AuthProvider.js';
import { EditIcon, PlusIcon, SearchIcon, TrashIcon } from '../../components/Icons.js';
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
} from '../../components/ui.js';
import { ApiClientError } from '../../lib/api-client.js';
import { formatDateTime } from '../../lib/format.js';
import { useDebouncedValue } from '../../lib/use-debounced-value.js';
import {
  useCategories,
  useDeleteCategory,
  useUpdateCategory,
  type CategorySortField,
  type SortOrder,
} from './api.js';
import { CategoryFormModal } from './CategoryFormModal.js';

type StatusFilter = 'all' | 'active' | 'inactive';

export function CategoriesPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission(PERMISSIONS.MATERIALS_WRITE);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<CategorySortField>('name');
  const [order, setOrder] = useState<SortOrder>('asc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [formOpen, setFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryDto | undefined>(undefined);
  const [deletingCategory, setDeletingCategory] = useState<CategoryDto | undefined>(undefined);
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<
    { tone: 'success' | 'error'; message: string } | undefined
  >(undefined);
  const [togglingId, setTogglingId] = useState<string | undefined>(undefined);

  const isActiveParam =
    statusFilter === 'active' ? true : statusFilter === 'inactive' ? false : undefined;

  const query = useCategories({
    page,
    limit,
    sort,
    order,
    q: debouncedSearch,
    isActive: isActiveParam,
  });

  const updateMutation = useUpdateCategory();
  const deleteMutation = useDeleteCategory();

  const hasActiveFilters = Boolean(debouncedSearch.trim()) || statusFilter !== 'all';

  function openCreate() {
    setEditingCategory(undefined);
    setFormOpen(true);
  }

  function openEdit(category: CategoryDto) {
    setEditingCategory(category);
    setFormOpen(true);
  }

  function openDelete(category: CategoryDto) {
    setDeleteError(undefined);
    setDeletingCategory(category);
  }

  function clearFilters() {
    setSearchInput('');
    setStatusFilter('all');
    setPage(1);
  }

  async function handleToggleActive(category: CategoryDto) {
    if (togglingId) return;
    setTogglingId(category.id);
    setFeedback(undefined);
    try {
      const nextStatus = !category.isActive;
      await updateMutation.mutateAsync({
        id: category.id,
        input: { isActive: nextStatus },
      });
      setFeedback({
        tone: 'success',
        message: `Category "${category.name}" marked as ${nextStatus ? 'active' : 'inactive'}.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message:
          error instanceof ApiClientError
            ? error.message
            : 'Unable to update category status. Please try again.',
      });
    } finally {
      setTogglingId(undefined);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingCategory || deleteMutation.isPending) return;
    setDeleteError(undefined);
    try {
      await deleteMutation.mutateAsync(deletingCategory.id);
      setFeedback({
        tone: 'success',
        message: `Category "${deletingCategory.name}" deleted.`,
      });
      setDeletingCategory(undefined);
    } catch (error) {
      setDeleteError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to delete category. Please try again.',
      );
    }
  }

  return (
    <section aria-labelledby="categories-heading" className="space-y-4">
      <SectionHeader
        title="Material Categories"
        subtitle="Manage construction material classifications used across the inventory catalog."
        action={
          canWrite ? (
            <Button variant="primary" onClick={openCreate}>
              <PlusIcon className="h-4 w-4" />
              Add Category
            </Button>
          ) : undefined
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
          <div className="relative md:col-span-5">
            <label htmlFor="category-search" className="sr-only">
              Search categories
            </label>
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="category-search"
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name or description…"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="category-status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="category-status-filter"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as StatusFilter);
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="all">All statuses</option>
              <option value="active">Active only</option>
              <option value="inactive">Inactive only</option>
            </select>
          </div>

          <div className="flex gap-2 md:col-span-3">
            <label htmlFor="category-sort" className="sr-only">
              Sort categories
            </label>
            <select
              id="category-sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as CategorySortField);
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="name">Sort: Name</option>
              <option value="updatedAt">Sort: Updated</option>
              <option value="createdAt">Sort: Created</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
                setPage(1);
              }}
              title={`Toggle sort order (currently ${order})`}
              className="shrink-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {order === 'asc' ? 'Asc' : 'Desc'}
            </button>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="category-page-size" className="sr-only">
              Rows per page
            </label>
            <select
              id="category-page-size"
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value={10}>10 / page</option>
              <option value={20}>20 / page</option>
              <option value={50}>50 / page</option>
            </select>
          </div>
        </div>
      </Card>

      {query.isPending ? (
        <LoadingBlock label="Loading material categories…" />
      ) : query.isError ? (
        <ErrorBanner
          title="Unable to load material categories"
          message={query.error.message}
          onRetry={() => void query.refetch()}
        />
      ) : query.data.data.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title={
              hasActiveFilters
                ? 'No categories match your filters'
                : 'No material categories created yet'
            }
            description={
              hasActiveFilters
                ? 'Try clearing your search term or status filter.'
                : 'Add your first material category to begin organizing materials.'
            }
          />
          <div className="mt-4 flex justify-center">
            {hasActiveFilters ? (
              <Button variant="secondary" onClick={clearFilters}>
                Clear Filters
              </Button>
            ) : canWrite ? (
              <Button variant="primary" onClick={openCreate}>
                <PlusIcon className="h-4 w-4" />
                Add Category
              </Button>
            ) : null}
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">Category Name</th>
                  <th className="px-5 py-3">Description</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Updated</th>
                  {canWrite ? <th className="px-5 py-3 text-right">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {query.data.data.map((category) => {
                  const isToggling = togglingId === category.id;
                  return (
                    <tr key={category.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-medium text-slate-900">{category.name}</td>
                      <td className="max-w-md px-5 py-3 text-xs text-slate-600">
                        {category.description || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <Badge tone={category.isActive ? 'emerald' : 'neutral'}>
                          {category.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-500">
                        {formatDateTime(category.updatedAt)}
                      </td>
                      {canWrite ? (
                        <td className="px-5 py-3 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openEdit(category)}
                              aria-label={`Edit ${category.name}`}
                            >
                              <EditIcon className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isToggling}
                              onClick={() => void handleToggleActive(category)}
                            >
                              {isToggling
                                ? 'Updating…'
                                : category.isActive
                                  ? 'Deactivate'
                                  : 'Activate'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              onClick={() => openDelete(category)}
                              aria-label={`Delete ${category.name}`}
                            >
                              <TrashIcon className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <PaginationBar
            page={query.data.meta.page}
            totalPages={query.data.meta.totalPages}
            total={query.data.meta.total}
            itemLabel="categories"
            onPageChange={setPage}
          />
        </Card>
      )}

      <CategoryFormModal
        open={formOpen}
        category={editingCategory}
        onClose={() => setFormOpen(false)}
        onSuccess={(message) => setFeedback({ tone: 'success', message })}
      />

      <ConfirmDialog
        open={Boolean(deletingCategory)}
        title="Delete Material Category"
        message={
          deletingCategory
            ? `Are you sure you want to delete "${deletingCategory.name}"? Categories referenced by existing materials cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Category"
        isPending={deleteMutation.isPending}
        errorMessage={deleteError}
        onCancel={() => {
          setDeletingCategory(undefined);
          setDeleteError(undefined);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </section>
  );
}
