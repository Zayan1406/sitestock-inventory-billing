import { useState } from 'react';
import { PERMISSIONS, SITE_STATUSES, type SiteDto, type SiteStatus } from '@inventory/shared';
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
  type BadgeTone,
} from '../../components/ui.js';
import { ApiClientError } from '../../lib/api-client.js';
import { formatDate, formatEnumLabel } from '../../lib/format.js';
import { useDebouncedValue } from '../../lib/use-debounced-value.js';
import { SiteStockSection } from '../dashboard/components/StockOverviewSection.js';
import {
  useDeleteSite,
  useSites,
  useUpdateSite,
  type SiteSortField,
  type SortOrder,
} from './api.js';
import {
  AssignedSitesStrip,
  NoAssignedSitesState,
  formatSiteScopeError,
  useSiteAccessScope,
} from './assigned-site.js';
import { SiteFormModal } from './SiteFormModal.js';

type ActiveTab = 'manage' | 'stock';

function siteStatusTone(status: SiteStatus): BadgeTone {
  switch (status) {
    case 'ACTIVE':
      return 'emerald';
    case 'PLANNED':
      return 'blue';
    case 'ON_HOLD':
      return 'amber';
    case 'COMPLETED':
      return 'indigo';
    case 'CANCELLED':
      return 'rose';
  }
}

export function SitesPage() {
  const { hasPermission } = useAuth();
  const canWrite = hasPermission(PERMISSIONS.SITES_WRITE);
  const canReadDashboard = hasPermission(PERMISSIONS.DASHBOARD_READ);
  const scope = useSiteAccessScope();
  const [activeTab, setActiveTab] = useState<ActiveTab>('manage');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<SiteStatus | ''>('');
  const [sort, setSort] = useState<SiteSortField>('name');
  const [order, setOrder] = useState<SortOrder>('asc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const [formOpen, setFormOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<SiteDto | undefined>(undefined);
  const [deletingSite, setDeletingSite] = useState<SiteDto | undefined>(undefined);
  const [deleteError, setDeleteError] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<
    { tone: 'success' | 'error'; message: string } | undefined
  >(undefined);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | undefined>(undefined);

  const query = useSites(
    {
      page,
      limit,
      sort,
      order,
      q: debouncedSearch,
      status: statusFilter || undefined,
    },
    !scope.hasNoAssignedSites,
  );

  const updateMutation = useUpdateSite();
  const deleteMutation = useDeleteSite();

  const hasActiveFilters = Boolean(debouncedSearch.trim()) || Boolean(statusFilter);

  function openCreate() {
    setEditingSite(undefined);
    setFormOpen(true);
  }

  function openEdit(site: SiteDto) {
    setEditingSite(site);
    setFormOpen(true);
  }

  function openDelete(site: SiteDto) {
    setDeleteError(undefined);
    setDeletingSite(site);
  }

  function clearFilters() {
    setSearchInput('');
    setStatusFilter('');
    setPage(1);
  }

  async function handleStatusChange(site: SiteDto, nextStatus: SiteStatus) {
    if (nextStatus === site.status || updatingStatusId) return;
    setUpdatingStatusId(site.id);
    setFeedback(undefined);
    try {
      await updateMutation.mutateAsync({
        id: site.id,
        input: { status: nextStatus },
      });
      setFeedback({
        tone: 'success',
        message: `Site "${site.siteCode}" status updated to ${formatEnumLabel(nextStatus)}.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message:
          error instanceof ApiClientError
            ? error.message
            : 'Unable to update site status. Please try again.',
      });
    } finally {
      setUpdatingStatusId(undefined);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingSite || deleteMutation.isPending) return;
    setDeleteError(undefined);
    try {
      await deleteMutation.mutateAsync(deletingSite.id);
      setFeedback({
        tone: 'success',
        message: `Construction site "${deletingSite.siteCode} — ${deletingSite.name}" deleted.`,
      });
      setDeletingSite(undefined);
    } catch (error) {
      setDeleteError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to delete construction site. Please try again.',
      );
    }
  }

  function formatLocation(site: SiteDto): string {
    return [site.city, site.state, site.pincode].filter(Boolean).join(', ');
  }

  return (
    <div className="space-y-5">
      {canReadDashboard ? (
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
            Manage Sites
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
      ) : null}

      {canReadDashboard && activeTab === 'stock' ? (
        <SiteStockSection />
      ) : (
        <section aria-labelledby="sites-heading" className="space-y-4">
          <SectionHeader
            title={scope.isSiteSupervisor ? 'Assigned Construction Sites' : 'Construction Sites'}
            subtitle={
              scope.isSiteSupervisor
                ? 'Read-only view of the construction sites currently assigned to your supervisor account.'
                : 'Manage project sites, managers, timelines, and lifecycle statuses.'
            }
            action={
              canWrite ? (
                <Button variant="primary" onClick={openCreate}>
                  <PlusIcon className="h-4 w-4" />
                  Add Site
                </Button>
              ) : undefined
            }
          />

          {scope.isSiteSupervisor && !scope.hasNoAssignedSites && query.data?.data ? (
            <AssignedSitesStrip sites={query.data.data} isLoading={query.isPending} />
          ) : null}

          {scope.hasNoAssignedSites ? (
            <NoAssignedSitesState />
          ) : (
            <>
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
                    <label htmlFor="site-search" className="sr-only">
                      Search construction sites
                    </label>
                    <SearchIcon className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="site-search"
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
                    <label htmlFor="site-status-filter" className="sr-only">
                      Filter by status
                    </label>
                    <select
                      id="site-status-filter"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value as SiteStatus | '');
                        setPage(1);
                      }}
                      className={INPUT_CLASS}
                    >
                      <option value="">All statuses</option>
                      {SITE_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {formatEnumLabel(status)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex gap-2 md:col-span-3">
                    <label htmlFor="site-sort" className="sr-only">
                      Sort construction sites
                    </label>
                    <select
                      id="site-sort"
                      value={sort}
                      onChange={(e) => {
                        setSort(e.target.value as SiteSortField);
                        setPage(1);
                      }}
                      className={INPUT_CLASS}
                    >
                      <option value="name">Sort: Name</option>
                      <option value="siteCode">Sort: Code</option>
                      <option value="status">Sort: Status</option>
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
                    <label htmlFor="site-page-size" className="sr-only">
                      Rows per page
                    </label>
                    <select
                      id="site-page-size"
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
                <LoadingBlock label="Loading construction sites…" />
              ) : query.isError ? (
                <ErrorBanner
                  title="Unable to load construction sites"
                  message={formatSiteScopeError(query.error, 'Unable to load construction sites.')}
                  onRetry={() => void query.refetch()}
                />
              ) : query.data.data.length === 0 ? (
                <Card className="p-6">
                  <EmptyState
                    title={
                      hasActiveFilters
                        ? 'No construction sites match your filters'
                        : 'No construction sites registered yet'
                    }
                    description={
                      hasActiveFilters
                        ? 'Try clearing your search term or status filter.'
                        : 'Add your first construction project site.'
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
                        Add Site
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
                          <th className="px-5 py-3">Site</th>
                          <th className="px-5 py-3">Location</th>
                          <th className="px-5 py-3">Schedule</th>
                          <th className="px-5 py-3">Status</th>
                          {canWrite ? <th className="px-5 py-3 text-right">Actions</th> : null}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {query.data.data.map((site) => {
                          const isUpdatingStatus = updatingStatusId === site.id;
                          const cityState = formatLocation(site);
                          return (
                            <tr key={site.id} className="hover:bg-slate-50/70">
                              <td className="px-5 py-3 whitespace-nowrap font-mono text-xs font-semibold text-slate-800">
                                {site.siteCode}
                              </td>
                              <td className="max-w-xs px-5 py-3">
                                <p className="font-medium text-slate-900">{site.name}</p>
                                {site.siteManager || site.contactNumber ? (
                                  <p className="mt-0.5 text-xs text-slate-500">
                                    {[site.siteManager, site.contactNumber]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </p>
                                ) : null}
                              </td>
                              <td className="max-w-xs px-5 py-3 text-xs">
                                <p className="text-slate-800">{site.address}</p>
                                {cityState ? (
                                  <p className="mt-0.5 text-slate-500">{cityState}</p>
                                ) : null}
                              </td>
                              <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-600">
                                {site.startDate || site.expectedEndDate ? (
                                  <div className="space-y-0.5">
                                    <p>
                                      <span className="text-slate-400">Start:</span>{' '}
                                      {site.startDate ? formatDate(site.startDate) : '—'}
                                    </p>
                                    <p>
                                      <span className="text-slate-400">End:</span>{' '}
                                      {site.expectedEndDate
                                        ? formatDate(site.expectedEndDate)
                                        : '—'}
                                    </p>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="px-5 py-3 whitespace-nowrap">
                                <div className="flex flex-col items-start gap-1.5">
                                  <Badge tone={siteStatusTone(site.status)}>
                                    {formatEnumLabel(site.status)}
                                  </Badge>
                                  {canWrite ? (
                                    <select
                                      aria-label={`Change status for ${site.name}`}
                                      value={site.status}
                                      disabled={isUpdatingStatus}
                                      onChange={(e) =>
                                        void handleStatusChange(site, e.target.value as SiteStatus)
                                      }
                                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 focus:border-amber-500 focus:outline-none disabled:opacity-60"
                                    >
                                      {SITE_STATUSES.map((status) => (
                                        <option key={status} value={status}>
                                          {formatEnumLabel(status)}
                                        </option>
                                      ))}
                                    </select>
                                  ) : null}
                                </div>
                              </td>
                              {canWrite ? (
                                <td className="px-5 py-3 whitespace-nowrap">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={() => openEdit(site)}
                                      aria-label={`Edit ${site.name}`}
                                    >
                                      <EditIcon className="h-3.5 w-3.5" />
                                      Edit
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                      onClick={() => openDelete(site)}
                                      aria-label={`Delete ${site.name}`}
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
                    itemLabel="sites"
                    onPageChange={setPage}
                  />
                </Card>
              )}
            </>
          )}
        </section>
      )}

      <SiteFormModal
        open={formOpen}
        site={editingSite}
        onClose={() => setFormOpen(false)}
        onSuccess={(message) => setFeedback({ tone: 'success', message })}
      />

      <ConfirmDialog
        open={Boolean(deletingSite)}
        title="Delete Construction Site"
        message={
          deletingSite
            ? `Are you sure you want to delete "${deletingSite.siteCode} — ${deletingSite.name}"? Sites referenced by stock balances or movement history cannot be deleted.`
            : ''
        }
        confirmLabel="Delete Site"
        isPending={deleteMutation.isPending}
        errorMessage={deleteError}
        onCancel={() => {
          setDeletingSite(undefined);
          setDeleteError(undefined);
        }}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
