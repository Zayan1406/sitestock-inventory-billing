import { useState } from 'react';
import { ArrowRightIcon } from '../../../components/Icons.js';
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingBlock,
  SectionHeader,
  type BadgeTone,
} from '../../../components/ui.js';
import {
  formatDateTime,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../../lib/format.js';
import { useRecentActivity } from '../api.js';

function activityTone(activityType: string): BadgeTone {
  switch (activityType) {
    case 'STOCK_IN':
    case 'OPENING':
    case 'GRN_IN':
      return 'emerald';
    case 'STOCK_OUT':
    case 'ISSUE_OUT':
      return 'rose';
    case 'TRANSFER':
    case 'RETURN':
      return 'blue';
    case 'ADJUSTMENT_IN':
    case 'ADJUSTMENT_OUT':
      return 'amber';
    default:
      return 'slate';
  }
}

export function RecentActivitySection({ defaultLimit = 10 }: { defaultLimit?: number }) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(defaultLimit);
  const query = useRecentActivity(page, limit);

  return (
    <section aria-labelledby="recent-activity-heading" className="space-y-4">
      <SectionHeader
        title="Recent Inventory Activity"
        subtitle="Chronological, deduplicated business-level activity (transfers and returns appear once)."
        action={
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <span>Rows</span>
            <select
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs focus:border-amber-500 focus:outline-none"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </label>
        }
      />

      {query.isPending ? (
        <LoadingBlock label="Loading recent inventory activity…" />
      ) : query.isError ? (
        <ErrorBanner
          title="Unable to load recent activity"
          message={query.error.message}
          onRetry={() => void query.refetch()}
        />
      ) : query.data.data.length === 0 ? (
        <Card className="p-5">
          <EmptyState
            title="No inventory activity recorded yet"
            description="Stock movements, transfers, receipts, consumptions, returns, and wastage will appear here."
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-5 py-3">Date &amp; Time</th>
                  <th className="px-5 py-3">Activity</th>
                  <th className="px-5 py-3">Material</th>
                  <th className="px-5 py-3">Quantity</th>
                  <th className="px-5 py-3">Location Flow</th>
                  <th className="px-5 py-3">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {query.data.data.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 whitespace-nowrap text-xs text-slate-600">
                      {formatDateTime(item.timestamp)}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <Badge tone={activityTone(item.activityType)}>
                        {formatEnumLabel(item.activityType)}
                      </Badge>
                    </td>
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{item.materialName}</p>
                      <p className="font-mono text-xs text-slate-500">{item.materialCode}</p>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap font-mono text-xs font-semibold text-slate-800">
                      {formatQuantity(item.quantity)} {formatUnitSymbol(item.unit)}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.sourceLocation ? (
                          <span>
                            {item.sourceLocation.locationName}{' '}
                            <span className="text-slate-400">
                              ({item.sourceLocation.locationCode})
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">External</span>
                        )}
                        <ArrowRightIcon className="h-3 w-3 shrink-0 text-slate-400" />
                        {item.destinationLocation ? (
                          <span>
                            {item.destinationLocation.locationName}{' '}
                            <span className="text-slate-400">
                              ({item.destinationLocation.locationCode})
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">Issued / Used</span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap text-xs">
                      <p className="font-mono font-medium text-slate-800">
                        {item.referenceNumber ?? '—'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatEnumLabel(item.referenceType)}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
            <p>
              Showing page{' '}
              <span className="font-semibold text-slate-900">{query.data.meta.page}</span> of{' '}
              <span className="font-semibold text-slate-900">{query.data.meta.totalPages}</span> (
              {query.data.meta.total} total entries)
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= query.data.meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        </Card>
      )}
    </section>
  );
}
