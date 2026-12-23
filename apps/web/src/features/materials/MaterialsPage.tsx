import { useMemo, useState } from 'react';
import { PERMISSIONS, type MaterialDto } from '@inventory/shared';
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
import { formatQuantity, formatUnitLabel, formatUnitSymbol } from '../../lib/format.js';
import { useDebouncedValue } from '../../lib/use-debounced-value.js';
import { useAllCategories } from '../categories/api.js';
import {
  useDeleteMaterial,
  useMaterials,
  useUpdateMaterial,
  type MaterialSortField,
  type SortOrder,
} from './api.js';
import { MaterialFormModal } from './MaterialFormModal.js';

type StatusFilter = 'all' | 'active' | 'inactive';

export function MaterialsPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission(PERMISSIONS.MATERIALS_WRITE);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<MaterialSortField>('name');
  const [order, setOrder] = useState<SortOrder>('asc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [formOpen, setFormOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<MaterialDto | undefined>(undefined);
  const [deletingMaterial, setDeletingMaterial] = useState<MaterialDto | undefined>(undefined);
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<
    { tone: 'success' | 'error'; message: string } | undefined
  >(undefined);
  const [togglingId, setTogglingId] = useState<string | undefined>(undefined);

  const isActiveParam =
    statusFilter === 'active' ? true : statusFilter === 'inactive' ? false : undefined;

  const categoriesQuery = useAllCategories();
  const materialsQuery = useMaterials({
    page,
    limit,
    sort,
    order,
    q: debouncedSearch,
    categoryId: categoryFilter || undefined,
    isActive: isActiveParam,
  });

  const updateMutation = useUpdateMaterial();
  const deleteMutation = useDeleteMaterial();

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const category of categoriesQuery.data ?? []) {
      map.set(category.id, category.name);
    }
    return map;
  }, [categoriesQuery.data]);

  const hasActiveFilters =
    Boolean(debouncedSearch.trim()) || Boolean(categoryFilter) || statusFilter !== 'all';

  function openCreate() {
    setEditingMaterial(undefined);
    setFormOpen(true);
  }

  function openEdit(material: MaterialDto) {
    setEditingMaterial(material);
    setFormOpen(true);
  }

  function openDelete(material: MaterialDto) {
    setDeleteError(undefined);
    setDeletingMaterial(material);
  }

  function clearFilters() {
    setSearchInput('');
    setCategoryFilter('');
    setStatusFilter('all');
    setPage(1);
  }

  async function handleToggleActive(material: MaterialDto) {
    if (togglingId) return;
    setTogglingId(material.id);
    setFeedback(undefined);
    try {
      const nextStatus = !material.isActive;
      await updateMutation.mutateAsync({
        id: material.id,
        input: { isActive: nextStatus },
      });
      setFeedback({
        tone: 'success',
        message: `Material "${material.materialCode}" marked as ${nextStatus ? 'active' : 'inactive'}.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message:
          error instanceof ApiClientError
            ? error.message
            : 'Unable to update material status. Please try again.',
      });
    } finally {
      setTogglingId(undefined);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingMaterial || deleteMutation.isPending) return;
    setDeleteError(undefined);
    try {
      await deleteMutation.mutateAsync(deletingMaterial.id);
      setFeedback({
        tone: 'success',
        message: `Material "${deletingMaterial.materialCode} — ${deletingMaterial.name}" deleted.`,
      });
      setDeletingMaterial(undefined);
    } catch (error) {
      setDeleteError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to delete material. Please try again.',
      );
    }
  }

  return (
    <section aria-labelledby="materials-heading" className="space-y-4">
      <SectionHeader
        title="Materials Catalog"
        subtitle="Manage construction materials, categories, measurement units, and reorder thresholds."
        action={
          canWrite ? (
            <Button variant="primary" onClick={openCreate}>
              <PlusIcon className="h-4 w-4" />
              Add Material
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

      {categoriesQuery.isError ? (
        <ErrorBanner
          title="Unable to load categories for filtering"
          message={categoriesQuery.error.message}
          onRetry={() => void categoriesQuery.refetch()}
        />
      ) : null}

      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <label htmlFor="material-search" className="sr-only">
              Search materials
            </label>
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="material-search"
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Search by code or name…"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="material-category-filter" className="sr-only">
              Filter by category
            </label>
            <select
              id="material-category-filter"
              value={categoryFilter}
              disabled={categoriesQuery.isPending}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="">All categories</option>
              {(categoriesQuery.data ?? []).map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                  {category.isActive ? '' : ' (Inactive)'}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="material-status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="material-status-filter"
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

          <div className="flex gap-2 md:col-span-2">
            <label htmlFor="material-sort" className="sr-only">
              Sort materials
            </label>
            <select
              id="material-sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as MaterialSortField);
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="name">Name</option>
              <option value="materialCode">Code</option>
              <option value="updatedAt">Updated</option>
              <option value="createdAt">Created</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
                setPage(1);
              }}
              title={`Toggle sort order (currently ${order})`}
              className="shrink-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {order === 'asc' ? 'Asc' : 'Desc'}
            </button>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="material-page-size" className="sr-only">
              Rows per page
            </label>
            <select
              id="material-page-size"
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

      {materialsQuery.isPending ? (
        <LoadingBlock label="Loading materials catalog…" />
      ) : materialsQuery.isError ? (
        <ErrorBanner
          title="Unable to load materials"
          message={materialsQuery.error.message}
          onRetry={() => void materialsQuery.refetch()}
        />
      ) : materialsQuery.data.data.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title={
              hasActiveFilters ? 'No materials match your filters' : 'No materials registered yet'
            }
            description={
              hasActiveFilters
                ? 'Try adjusting your search query, category filter, or status filter.'
                : 'Add your first construction material to start tracking inventory.'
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
                Add Material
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
                  <th className="px-5 py-3">Code</th>
                  <th className="px-5 py-3">Material</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Unit</th>
                  <th className="px-5 py-3">Reorder Level</th>
                  <th className="px-5 py-3">Status</th>
                  {canWrite ? <th className="px-5 py-3 text-right">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {materialsQuery.data.data.map((material) => {
                  const isToggling = togglingId === material.id;
                  const categoryName = categoryNameById.get(material.categoryId);
                  return (
                    <tr key={material.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 whitespace-nowrap font-mono text-xs font-semibold text-slate-800">
                        {material.materialCode}
                      </td>
                      <td className="max-w-xs px-5 py-3">
                        <p className="font-medium text-slate-900">{material.name}</p>
                        {material.description ? (
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {material.description}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-700">
                        {categoryName ?? <span className="text-slate-400">Unknown category</span>}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <Badge tone="slate">
                          {formatUnitLabel(material.unit)} ({formatUnitSymbol(material.unit)})
                        </Badge>
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap font-mono text-xs text-slate-700">
                        {material.reorderLevel !== undefined ? (
                          <span>
                            {formatQuantity(material.reorderLevel)}{' '}
                            {formatUnitSymbol(material.unit)}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <Badge tone={material.isActive ? 'emerald' : 'neutral'}>
                          {material.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      {canWrite ? (
                        <td className="px-5 py-3 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openEdit(material)}
                              aria-label={`Edit ${material.name}`}
                            >
                              <EditIcon className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isToggling}
                              onClick={() => void handleToggleActive(material)}
                            >
                              {isToggling
                                ? 'Updating…'
                                : material.isActive
                                  ? 'Deactivate'
                                  : 'Activate'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              onClick={() => openDelete(material)}
                              aria-label={`Delete ${material.name}`}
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
            page={materialsQuery.data.meta.page}
            totalPages={materialsQuery.data.meta.totalPages}
            total={materialsQuery.data.meta.total}
            itemLabel="materials"
            onPageChange={setPage}
          />
        </Card>
      )}

      <MaterialFormModal
        open={formOpen}
        material={editingMaterial}
        categories={categoriesQuery.data ?? []}
        categoriesLoading={categoriesQuery.isPending}
        onClose={() => setFormOpen(false)}
        onSuccess={(message) => setFeedback({ tone: 'success', message })}
      />

      <ConfirmDialog
        open={Boolean(deletingMaterial)}
        title="Delete Material"
        message={
          deletingMaterial
            ? `Are you sure you want to delete "${deletingMaterial.materialCode} — ${deletingMaterial.name}"? Materials referenced by stock balances, movements, or consumption records cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Material"
        isPending={deleteMutation.isPending}
        errorMessage={deleteError}
        onCancel={() => {
          setDeletingMaterial(undefined);
          setDeleteError(undefined);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </section>
  );
}
