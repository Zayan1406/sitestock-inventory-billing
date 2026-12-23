import { useState } from 'react';
import { PERMISSIONS, type WarehouseDto } from '@inventory/shared';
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
import { WarehouseStockSection } from '../dashboard/components/StockOverviewSection.js';
import {
  useDeleteWarehouse,
  useUpdateWarehouse,
  useWarehouses,
  type SortOrder,
  type WarehouseSortField,
} from './api.js';
import { WarehouseFormModal } from './WarehouseFormModal.js';

type StatusFilter = 'all' | 'active' | 'inactive';
type ActiveTab = 'manage' | 'stock';

export function WarehousesPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission(PERMISSIONS.WAREHOUSES_WRITE);
  const [activeTab, setActiveTab] = useState<ActiveTab>('manage');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sort, setSort] = useState<WarehouseSortField>('name');
  const [order, setOrder] = useState<SortOrder>('asc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [formOpen, setFormOpen] = useState(false);
  const [editingWarehouse, setEditingWarehouse] = useState<WarehouseDto | undefined>(undefined);
  const [deletingWarehouse, setDeletingWarehouse] = useState<WarehouseDto | undefined>(undefined);
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<
    { tone: 'success' | 'error'; message: string } | undefined
  >(undefined);
  const [togglingId, setTogglingId] = useState<string | undefined>(undefined);

  const isActiveParam =
    statusFilter === 'active' ? true : statusFilter === 'inactive' ? false : undefined;

  const query = useWarehouses({
    page,
    limit,
    sort,
    order,
    q: debouncedSearch,
    isActive: isActiveParam,
  });

  const updateMutation = useUpdateWarehouse();
  const deleteMutation = useDeleteWarehouse();

  const hasActiveFilters = Boolean(debouncedSearch.trim()) || statusFilter !== 'all';

  function openCreate() {
    setEditingWarehouse(undefined);
    setFormOpen(true);
  }

  function openEdit(warehouse: WarehouseDto) {
    setEditingWarehouse(warehouse);
    setFormOpen(true);
  }

  function openDelete(warehouse: WarehouseDto) {
    setDeleteError(undefined);
    setDeletingWarehouse(warehouse);
  }

  function clearFilters() {
    setSearchInput('');
    setStatusFilter('all');
    setPage(1);
  }

  async function handleToggleActive(warehouse: WarehouseDto) {
    if (togglingId) return;
    setTogglingId(warehouse.id);
    setFeedback(undefined);
    try {
      const nextStatus = !warehouse.isActive;
      await updateMutation.mutateAsync({
        id: warehouse.id,
        input: { isActive: nextStatus },
      });
      setFeedback({
        tone: 'success',
        message: `Warehouse "${warehouse.warehouseCode}" marked as ${nextStatus ? 'active' : 'inactive'}.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message:
          error instanceof ApiClientError
            ? error.message
            : 'Unable to update warehouse status. Please try again.',
      });
    } finally {
      setTogglingId(undefined);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingWarehouse || deleteMutation.isPending) return;
    setDeleteError(undefined);
    try {
      await deleteMutation.mutateAsync(deletingWarehouse.id);
      setFeedback({
        tone: 'success',
        message: `Warehouse "${deletingWarehouse.warehouseCode} — ${deletingWarehouse.name}" deleted.`,
      });
      setDeletingWarehouse(undefined);
    } catch (error) {
      setDeleteError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to delete warehouse. Please try again.',
      );
    }
  }

  function formatLocation(warehouse: WarehouseDto): string {
    return [warehouse.city, warehouse.state, warehouse.pincode].filter(Boolean).join(', ');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('manage')}
          className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
            activeTab === 'manage'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
          }`}
        >
          Manage Warehouses
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('stock')}
          className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
            activeTab === 'stock'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
          }`}
        >
          Stock Overview
        </button>
      </div>

      {activeTab === 'stock' ? (
        <WarehouseStockSection />
      ) : (
        <section aria-labelledby="warehouses-heading" className="space-y-4">
          <SectionHeader
            title="Warehouses"
            subtitle="Manage central storage yards, depots, addresses, and active status."
            action={
              canWrite ? (
                <Button variant="primary" onClick={openCreate}>
                  <PlusIcon className="h-4 w-4" />
                  Add Warehouse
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
                <label htmlFor="warehouse-search" className="sr-only">
                  Search warehouses
                </label>
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="warehouse-search"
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
                <label htmlFor="warehouse-status-filter" className="sr-only">
                  Filter by status
                </label>
                <select
                  id="warehouse-status-filter"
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
                <label htmlFor="warehouse-sort" className="sr-only">
                  Sort warehouses
                </label>
                <select
                  id="warehouse-sort"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as WarehouseSortField);
                    setPage(1);
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="name">Sort: Name</option>
                  <option value="warehouseCode">Sort: Code</option>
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
                <label htmlFor="warehouse-page-size" className="sr-only">
                  Rows per page
                </label>
                <select
                  id="warehouse-page-size"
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
            <LoadingBlock label="Loading warehouses…" />
          ) : query.isError ? (
            <ErrorBanner
              title="Unable to load warehouses"
              message={query.error.message}
              onRetry={() => void query.refetch()}
            />
          ) : query.data.data.length === 0 ? (
            <Card className="p-6">
              <EmptyState
                title={
                  hasActiveFilters
                    ? 'No warehouses match your filters'
                    : 'No warehouses registered yet'
                }
                description={
                  hasActiveFilters
                    ? 'Try clearing your search term or status filter.'
                    : 'Add your first warehouse or central yard location.'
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
                    Add Warehouse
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
                      <th className="px-5 py-3">Warehouse</th>
                      <th className="px-5 py-3">Location</th>
                      <th className="px-5 py-3">Contact</th>
                      <th className="px-5 py-3">Status</th>
                      {canWrite ? <th className="px-5 py-3 text-right">Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {query.data.data.map((warehouse) => {
                      const isToggling = togglingId === warehouse.id;
                      const cityState = formatLocation(warehouse);
                      return (
                        <tr key={warehouse.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 whitespace-nowrap font-mono text-xs font-semibold text-slate-800">
                            {warehouse.warehouseCode}
                          </td>
                          <td className="max-w-xs px-5 py-3">
                            <p className="font-medium text-slate-900">{warehouse.name}</p>
                            {warehouse.description ? (
                              <p className="mt-0.5 truncate text-xs text-slate-500">
                                {warehouse.description}
                              </p>
                            ) : null}
                          </td>
                          <td className="max-w-xs px-5 py-3 text-xs">
                            <p className="text-slate-800">{warehouse.address}</p>
                            {cityState ? (
                              <p className="mt-0.5 text-slate-500">{cityState}</p>
                            ) : null}
                          </td>
                          <td className="px-5 py-3 text-xs">
                            {warehouse.contactPerson || warehouse.phone ? (
                              <>
                                {warehouse.contactPerson ? (
                                  <p className="text-slate-800">{warehouse.contactPerson}</p>
                                ) : null}
                                {warehouse.phone ? (
                                  <p className="mt-0.5 font-mono text-slate-500">
                                    {warehouse.phone}
                                  </p>
                                ) : null}
                              </>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap">
                            <Badge tone={warehouse.isActive ? 'emerald' : 'neutral'}>
                              {warehouse.isActive ? 'Active' : 'Inactive'}
                            </Badge>
                          </td>
                          {canWrite ? (
                            <td className="px-5 py-3 whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => openEdit(warehouse)}
                                  aria-label={`Edit ${warehouse.name}`}
                                >
                                  <EditIcon className="h-3.5 w-3.5" />
                                  Edit
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={isToggling}
                                  onClick={() => void handleToggleActive(warehouse)}
                                >
                                  {isToggling
                                    ? 'Updating…'
                                    : warehouse.isActive
                                      ? 'Deactivate'
                                      : 'Activate'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                  onClick={() => openDelete(warehouse)}
                                  aria-label={`Delete ${warehouse.name}`}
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
                itemLabel="warehouses"
                onPageChange={setPage}
              />
            </Card>
          )}
        </section>
      )}

      <WarehouseFormModal
        open={formOpen}
        warehouse={editingWarehouse}
        onClose={() => setFormOpen(false)}
        onSuccess={(message) => setFeedback({ tone: 'success', message })}
      />

      <ConfirmDialog
        open={Boolean(deletingWarehouse)}
        title="Delete Warehouse"
        message={
          deletingWarehouse
            ? `Are you sure you want to delete "${deletingWarehouse.warehouseCode} — ${deletingWarehouse.name}"? Warehouses referenced by stock balances or movement history cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Warehouse"
        isPending={deleteMutation.isPending}
        errorMessage={deleteError}
        onCancel={() => {
          setDeletingWarehouse(undefined);
          setDeleteError(undefined);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
