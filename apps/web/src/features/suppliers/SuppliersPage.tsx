import { useState } from 'react';
import { PERMISSIONS, type SupplierDto } from '@inventory/shared';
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
import { useDebouncedValue } from '../../lib/use-debounced-value.js';
import {
  useDeleteSupplier,
  useSuppliers,
  useUpdateSupplier,
  type SortOrder,
  type SupplierSortField,
} from './api.js';
import { SupplierFormModal } from './SupplierFormModal.js';

type StatusFilter = 'all' | 'active' | 'inactive';

export function SuppliersPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission(PERMISSIONS.VENDORS_WRITE);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<SupplierSortField>('name');
  const [order, setOrder] = useState<SortOrder>('asc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [formOpen, setFormOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<SupplierDto | undefined>(undefined);
  const [deletingSupplier, setDeletingSupplier] = useState<SupplierDto | undefined>(undefined);
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<
    { tone: 'success' | 'error'; message: string } | undefined
  >(undefined);
  const [togglingId, setTogglingId] = useState<string | undefined>(undefined);

  const isActiveParam =
    statusFilter === 'active' ? true : statusFilter === 'inactive' ? false : undefined;

  const query = useSuppliers({
    page,
    limit,
    sort,
    order,
    q: debouncedSearch,
    isActive: isActiveParam,
  });

  const updateMutation = useUpdateSupplier();
  const deleteMutation = useDeleteSupplier();

  const hasActiveFilters = Boolean(debouncedSearch.trim()) || statusFilter !== 'all';

  function openCreate() {
    setEditingSupplier(undefined);
    setFormOpen(true);
  }

  function openEdit(supplier: SupplierDto) {
    setEditingSupplier(supplier);
    setFormOpen(true);
  }

  function openDelete(supplier: SupplierDto) {
    setDeleteError(undefined);
    setDeletingSupplier(supplier);
  }

  function clearFilters() {
    setSearchInput('');
    setStatusFilter('all');
    setPage(1);
  }

  async function handleToggleActive(supplier: SupplierDto) {
    if (togglingId) return;
    setTogglingId(supplier.id);
    setFeedback(undefined);
    try {
      const nextStatus = !supplier.isActive;
      await updateMutation.mutateAsync({
        id: supplier.id,
        input: { isActive: nextStatus },
      });
      setFeedback({
        tone: 'success',
        message: `Supplier "${supplier.supplierCode}" marked as ${nextStatus ? 'active' : 'inactive'}.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message:
          error instanceof ApiClientError
            ? error.message
            : 'Unable to update supplier status. Please try again.',
      });
    } finally {
      setTogglingId(undefined);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingSupplier || deleteMutation.isPending) return;
    setDeleteError(undefined);
    try {
      await deleteMutation.mutateAsync(deletingSupplier.id);
      setFeedback({
        tone: 'success',
        message: `Supplier "${deletingSupplier.supplierCode} — ${deletingSupplier.name}" deleted.`,
      });
      setDeletingSupplier(undefined);
    } catch (error) {
      setDeleteError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to delete supplier. Please try again.',
      );
    }
  }

  return (
    <section aria-labelledby="suppliers-heading" className="space-y-4">
      <SectionHeader
        title="Suppliers"
        subtitle="Manage construction material vendors, contact details, and active status."
        action={
          canWrite ? (
            <Button variant="primary" onClick={openCreate}>
              <PlusIcon className="h-4 w-4" />
              Add Supplier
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
            <label htmlFor="supplier-search" className="sr-only">
              Search suppliers
            </label>
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="supplier-search"
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Search by code, name, or phone…"
              className={`${INPUT_CLASS} pl-9`}
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="supplier-status-filter" className="sr-only">
              Filter by status
            </label>
            <select
              id="supplier-status-filter"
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
            <label htmlFor="supplier-sort" className="sr-only">
              Sort suppliers
            </label>
            <select
              id="supplier-sort"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as SupplierSortField);
                setPage(1);
              }}
              className={INPUT_CLASS}
            >
              <option value="name">Sort: Name</option>
              <option value="supplierCode">Sort: Code</option>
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
            <label htmlFor="supplier-page-size" className="sr-only">
              Rows per page
            </label>
            <select
              id="supplier-page-size"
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
        <LoadingBlock label="Loading suppliers…" />
      ) : query.isError ? (
        <ErrorBanner
          title="Unable to load suppliers"
          message={query.error.message}
          onRetry={() => void query.refetch()}
        />
      ) : query.data.data.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title={
              hasActiveFilters ? 'No suppliers match your filters' : 'No suppliers registered yet'
            }
            description={
              hasActiveFilters
                ? 'Try clearing your search term or status filter.'
                : 'Add your first vendor or supplier to begin managing procurement.'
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
                Add Supplier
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
                  <th className="px-5 py-3">Supplier</th>
                  <th className="px-5 py-3">Contact</th>
                  <th className="px-5 py-3">Address</th>
                  <th className="px-5 py-3">GST No.</th>
                  <th className="px-5 py-3">Status</th>
                  {canWrite ? <th className="px-5 py-3 text-right">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {query.data.data.map((supplier) => {
                  const isToggling = togglingId === supplier.id;
                  return (
                    <tr key={supplier.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 whitespace-nowrap font-mono text-xs font-semibold text-slate-800">
                        {supplier.supplierCode}
                      </td>
                      <td className="max-w-xs px-5 py-3">
                        <p className="font-medium text-slate-900">{supplier.name}</p>
                        {supplier.contactPerson ? (
                          <p className="mt-0.5 text-xs text-slate-500">{supplier.contactPerson}</p>
                        ) : null}
                      </td>
                      <td className="px-5 py-3 text-xs">
                        <p className="font-mono text-slate-800">{supplier.phone}</p>
                        {supplier.email ? (
                          <p className="mt-0.5 text-slate-500">{supplier.email}</p>
                        ) : null}
                      </td>
                      <td className="max-w-xs px-5 py-3 text-xs text-slate-600">
                        {supplier.address || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap font-mono text-xs text-slate-600">
                        {supplier.gstNumber || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-5 py-3 whitespace-nowrap">
                        <Badge tone={supplier.isActive ? 'emerald' : 'neutral'}>
                          {supplier.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      {canWrite ? (
                        <td className="px-5 py-3 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => openEdit(supplier)}
                              aria-label={`Edit ${supplier.name}`}
                            >
                              <EditIcon className="h-3.5 w-3.5" />
                              Edit
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isToggling}
                              onClick={() => void handleToggleActive(supplier)}
                            >
                              {isToggling
                                ? 'Updating…'
                                : supplier.isActive
                                  ? 'Deactivate'
                                  : 'Activate'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                              onClick={() => openDelete(supplier)}
                              aria-label={`Delete ${supplier.name}`}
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
            itemLabel="suppliers"
            onPageChange={setPage}
          />
        </Card>
      )}

      <SupplierFormModal
        open={formOpen}
        supplier={editingSupplier}
        onClose={() => setFormOpen(false)}
        onSuccess={(message) => setFeedback({ tone: 'success', message })}
      />

      <ConfirmDialog
        open={Boolean(deletingSupplier)}
        title="Delete Supplier"
        message={
          deletingSupplier
            ? `Are you sure you want to delete "${deletingSupplier.supplierCode} — ${deletingSupplier.name}"? Suppliers referenced by existing purchase orders cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Supplier"
        isPending={deleteMutation.isPending}
        errorMessage={deleteError}
        onCancel={() => {
          setDeletingSupplier(undefined);
          setDeleteError(undefined);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </section>
  );
}
