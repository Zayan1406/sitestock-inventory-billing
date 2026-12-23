import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingBlock,
  SectionHeader,
  StatCard,
  type BadgeTone,
} from '../../../components/ui.js';
import {
  formatCurrency,
  formatDate,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../../lib/format.js';
import { usePurchaseSummary } from '../api.js';

function poStatusTone(status: string): BadgeTone {
  switch (status) {
    case 'DRAFT':
      return 'slate';
    case 'ORDERED':
      return 'blue';
    case 'PARTIALLY_RECEIVED':
      return 'amber';
    case 'RECEIVED':
      return 'emerald';
    case 'CANCELLED':
      return 'rose';
    default:
      return 'neutral';
  }
}

export function PurchaseSummarySection({ limit = 5 }: { limit?: number }) {
  const query = usePurchaseSummary(limit);

  if (query.isPending) {
    return <LoadingBlock label="Loading purchase and receiving summary…" />;
  }

  if (query.isError) {
    return (
      <ErrorBanner
        title="Unable to load purchase summary"
        message={query.error.message}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const data = query.data;

  return (
    <section aria-labelledby="purchase-summary-heading" className="space-y-4">
      <SectionHeader
        title="Purchases & Goods Receiving"
        subtitle="Purchase order status counts are separate from physically received GRN deliveries."
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Total POs" value={data.totalPurchaseOrders} />
        <StatCard label="Draft" value={data.draftPurchaseOrders} />
        <StatCard label="Ordered" value={data.orderedPurchaseOrders} />
        <StatCard
          label="Partially Received"
          value={data.partiallyReceivedPurchaseOrders}
          tone={data.partiallyReceivedPurchaseOrders > 0 ? 'amber' : 'default'}
        />
        <StatCard label="Received" value={data.receivedPurchaseOrders} />
        <StatCard
          label="Total GRNs"
          value={data.totalGoodsReceipts}
          hint={`${data.cancelledPurchaseOrders} cancelled PO${data.cancelledPurchaseOrders === 1 ? '' : 's'}`}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">Recent Purchase Orders</h3>
            <p className="text-xs text-slate-500">
              Ordered commitments (not payments or actual expenses).
            </p>
          </div>
          {data.recentPurchaseOrders.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No purchase orders recorded yet" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">PO #</th>
                    <th className="px-4 py-2.5">Order Date</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Lines</th>
                    <th className="px-4 py-2.5 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {data.recentPurchaseOrders.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900">
                        {po.poNumber}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {formatDate(po.orderDate)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={poStatusTone(po.status)}>{formatEnumLabel(po.status)}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {po.items.length} item{po.items.length === 1 ? '' : 's'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-xs font-medium text-slate-900">
                        {formatCurrency(po.subtotal, po.currencyCode)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">Recent Goods Receipts (GRNs)</h3>
            <p className="text-xs text-slate-500">
              Physically received quantities posted to destination stock.
            </p>
          </div>
          {data.recentGoodsReceipts.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No goods receipts recorded yet" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-medium text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">GRN #</th>
                    <th className="px-4 py-2.5">Received</th>
                    <th className="px-4 py-2.5">Delivery Note</th>
                    <th className="px-4 py-2.5">Received Items</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {data.recentGoodsReceipts.map((grn) => (
                    <tr key={grn.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900">
                        {grn.grnNumber}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {formatDate(grn.receivedDate)}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600">
                        {grn.deliveryNoteNumber ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-700">
                        <ul className="space-y-0.5">
                          {grn.items.map((item) => (
                            <li key={item.id}>
                              <span className="font-medium">{item.materialCodeSnapshot}:</span>{' '}
                              <span className="font-mono">
                                {formatQuantity(item.receivedQuantity)}{' '}
                                {formatUnitSymbol(item.unit)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </section>
  );
}
