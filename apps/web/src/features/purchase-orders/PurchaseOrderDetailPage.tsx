import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import { PERMISSIONS } from '@inventory/shared';
import { useAuth } from '../auth/AuthProvider.js';
import { EditIcon } from '../../components/Icons.js';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FeedbackBanner,
  LoadingBlock,
} from '../../components/ui.js';
import { ApiClientError } from '../../lib/api-client.js';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatEnumLabel,
  formatQuantity,
  formatUnitSymbol,
} from '../../lib/format.js';
import { RecordGoodsReceiptModal } from '../goods-receipts/RecordGoodsReceiptModal.js';
import { useAllSites } from '../sites/api.js';
import { useAllSuppliers } from '../suppliers/api.js';
import { useAllWarehouses } from '../warehouses/api.js';
import { useCancelPurchaseOrder, useOrderPurchaseOrder, usePurchaseOrderDetail } from './api.js';
import { PurchaseOrderFormModal } from './PurchaseOrderFormModal.js';
import {
  canCancelPurchaseOrder,
  canEditPurchaseOrder,
  canOrderPurchaseOrder,
  canReceiveAgainstPurchaseOrder,
  poStatusTone,
} from './schema.js';

export function PurchaseOrderDetailPage() {
  const { id } = useParams();
  const detailQuery = usePurchaseOrderDetail(id);
  const suppliersQuery = useAllSuppliers();
  const { hasPermission } = useAuth();
  const canCreatePo = hasPermission(PERMISSIONS.PO_CREATE);
  const canApprovePo = hasPermission(PERMISSIONS.PO_APPROVE);
  const canPostGrn = hasPermission(PERMISSIONS.GRN_POST);
  const warehousesQuery = useAllWarehouses();
  const sitesQuery = useAllSites();

  const orderMutation = useOrderPurchaseOrder();
  const cancelMutation = useCancelPurchaseOrder();

  const [editOpen, setEditOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelError, setCancelError] = useState<string | undefined>(undefined);
  const [feedback, setFeedback] = useState<
    { tone: 'success' | 'error'; message: string } | undefined
  >(undefined);

  const supplier = useMemo(() => {
    if (!detailQuery.data) return undefined;
    return (suppliersQuery.data ?? []).find((s) => s.id === detailQuery.data.supplierId);
  }, [detailQuery.data, suppliersQuery.data]);

  const destinationLabel = useMemo(() => {
    const po = detailQuery.data;
    if (!po) return '';
    if (po.destinationLocationType === 'WAREHOUSE') {
      const wh = (warehousesQuery.data ?? []).find((w) => w.id === po.destinationLocationId);
      return wh ? `${wh.name} (${wh.warehouseCode})` : 'Warehouse';
    }
    const site = (sitesQuery.data ?? []).find((s) => s.id === po.destinationLocationId);
    return site ? `${site.name} (${site.siteCode})` : 'Construction Site';
  }, [detailQuery.data, warehousesQuery.data, sitesQuery.data]);

  if (detailQuery.isPending) {
    return <LoadingBlock label="Loading purchase order details…" />;
  }

  if (detailQuery.isError) {
    return (
      <div className="space-y-4">
        <Link to="/purchases" className="text-xs font-medium text-amber-700 hover:underline">
          ← Back to Purchase Orders
        </Link>
        <ErrorBanner
          title="Unable to load purchase order"
          message={detailQuery.error.message}
          onRetry={() => void detailQuery.refetch()}
        />
      </div>
    );
  }

  const po = detailQuery.data;

  async function handleMarkOrdered() {
    if (orderMutation.isPending) return;
    setFeedback(undefined);
    try {
      const ordered = await orderMutation.mutateAsync(po.id);
      setFeedback({
        tone: 'success',
        message: `Purchase order ${ordered.poNumber} marked as ORDERED.`,
      });
    } catch (error) {
      setFeedback({
        tone: 'error',
        message:
          error instanceof ApiClientError
            ? error.message
            : 'Unable to mark purchase order as ordered.',
      });
    }
  }

  async function handleConfirmCancel() {
    if (cancelMutation.isPending) return;
    setCancelError(undefined);
    try {
      const cancelled = await cancelMutation.mutateAsync(po.id);
      setFeedback({
        tone: 'success',
        message: `Purchase order ${cancelled.poNumber} cancelled.`,
      });
      setCancelOpen(false);
    } catch (error) {
      setCancelError(
        error instanceof ApiClientError ? error.message : 'Unable to cancel purchase order.',
      );
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/purchases" className="text-xs font-medium text-amber-700 hover:underline">
            ← Back to Purchase Orders
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h2 className="font-mono text-xl font-bold text-slate-900">{po.poNumber}</h2>
            <Badge tone={poStatusTone(po.status)}>{formatEnumLabel(po.status)}</Badge>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Created {formatDateTime(po.createdAt)} · Last updated {formatDateTime(po.updatedAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreatePo && canEditPurchaseOrder(po.status) ? (
            <Button variant="secondary" onClick={() => setEditOpen(true)}>
              <EditIcon className="h-4 w-4" />
              Edit Draft
            </Button>
          ) : null}
          {canApprovePo && canOrderPurchaseOrder(po.status) ? (
            <Button
              variant="primary"
              disabled={orderMutation.isPending}
              onClick={() => void handleMarkOrdered()}
            >
              {orderMutation.isPending ? 'Ordering…' : 'Mark as Ordered'}
            </Button>
          ) : null}
          {canPostGrn && canReceiveAgainstPurchaseOrder(po.status) ? (
            <Button variant="primary" onClick={() => setReceiveOpen(true)}>
              Record Goods Receipt
            </Button>
          ) : null}
          {canApprovePo && canCancelPurchaseOrder(po.status, po.receiptHistory.length) ? (
            <Button
              variant="danger"
              onClick={() => {
                setCancelError(undefined);
                setCancelOpen(true);
              }}
            >
              Cancel Order
            </Button>
          ) : null}
        </div>
      </div>

      {feedback ? (
        <FeedbackBanner
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(undefined)}
        />
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Supplier</p>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">
            {supplier?.name ?? 'Unknown supplier'}
          </p>
          {supplier ? (
            <div className="mt-1 space-y-0.5 text-xs text-slate-600">
              <p className="font-mono">{supplier.supplierCode}</p>
              <p>{supplier.phone}</p>
              {supplier.email ? <p>{supplier.email}</p> : null}
            </div>
          ) : null}
        </Card>

        <Card className="p-5">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Destination</p>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">{destinationLabel}</p>
          <p className="mt-1 text-xs text-slate-500">
            Type: {formatEnumLabel(po.destinationLocationType)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Currency: <span className="font-mono font-medium">{po.currencyCode}</span>
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Schedule</p>
          <div className="mt-1.5 space-y-1 text-xs text-slate-700">
            <p>
              <span className="text-slate-500">Order Date:</span>{' '}
              <span className="font-medium">{formatDate(po.orderDate)}</span>
            </p>
            <p>
              <span className="text-slate-500">Expected Delivery:</span>{' '}
              <span className="font-medium">
                {po.expectedDeliveryDate ? formatDate(po.expectedDeliveryDate) : '—'}
              </span>
            </p>
            <p className="pt-1 text-sm font-bold text-slate-900">
              Subtotal:{' '}
              <span className="font-mono">{formatCurrency(po.subtotal, po.currencyCode)}</span>
            </p>
          </div>
        </Card>
      </div>

      {po.notes ? (
        <Card className="p-4 text-sm text-slate-700">
          <span className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Notes:{' '}
          </span>
          {po.notes}
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">Order Line Items &amp; Progress</h3>
          <p className="text-xs text-slate-500">
            Ordered, physically received, and remaining quantities shown separately in each
            material&apos;s configured unit.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-medium tracking-wide text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3">Material</th>
                <th className="px-5 py-3 text-right">Ordered</th>
                <th className="px-5 py-3 text-right">Received</th>
                <th className="px-5 py-3 text-right">Remaining</th>
                <th className="px-5 py-3 text-right">Unit Cost</th>
                <th className="px-5 py-3 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {po.items.map((item) => {
                const symbol = formatUnitSymbol(item.unit);
                const fullyReceived = /^0+(\.0+)?$/.test(item.remainingQuantity);
                return (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{item.materialNameSnapshot}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {item.materialCodeSnapshot}
                      </p>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap text-right font-mono text-xs text-slate-800">
                      {formatQuantity(item.orderedQuantity)} {symbol}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap text-right font-mono text-xs font-medium text-emerald-700">
                      {formatQuantity(item.receivedQuantity)} {symbol}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap text-right font-mono text-xs font-semibold">
                      <span className={fullyReceived ? 'text-slate-400' : 'text-amber-700'}>
                        {formatQuantity(item.remainingQuantity)} {symbol}
                      </span>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap text-right font-mono text-xs text-slate-700">
                      {formatCurrency(item.unitCost, po.currencyCode)}
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap text-right font-mono text-xs font-semibold text-slate-900">
                      {formatCurrency(item.lineTotal, po.currencyCode)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">Receipt History (GRNs)</h3>
        </div>
        {po.receiptHistory.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="No goods receipts recorded yet"
              description={
                canReceiveAgainstPurchaseOrder(po.status)
                  ? 'Use "Record Goods Receipt" above to receive partial or full deliveries.'
                  : 'Receipts can only be recorded once the purchase order is ORDERED.'
              }
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {po.receiptHistory.map((grn) => (
              <div key={grn.id} className="space-y-2 px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {grn.grnNumber}
                    </span>
                    <Badge tone="emerald">{formatEnumLabel(grn.status)}</Badge>
                    {grn.deliveryNoteNumber ? (
                      <span className="text-xs text-slate-500">
                        DN: <span className="font-mono">{grn.deliveryNoteNumber}</span>
                      </span>
                    ) : null}
                  </div>
                  <span className="text-xs text-slate-500">
                    Received {formatDate(grn.receivedDate)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {grn.items.map((item) => (
                    <Badge key={item.id} tone="slate">
                      {item.materialCodeSnapshot}: {formatQuantity(item.receivedQuantity)}{' '}
                      {formatUnitSymbol(item.unit)}
                    </Badge>
                  ))}
                </div>
                {grn.notes ? <p className="text-xs text-slate-600">{grn.notes}</p> : null}
              </div>
            ))}
          </div>
        )}
      </Card>

      <PurchaseOrderFormModal
        open={editOpen}
        purchaseOrder={po}
        onClose={() => setEditOpen(false)}
        onSuccess={(message) => setFeedback({ tone: 'success', message })}
      />

      <RecordGoodsReceiptModal
        open={receiveOpen}
        initialPurchaseOrderId={po.id}
        onClose={() => setReceiveOpen(false)}
        onSuccess={(message) => setFeedback({ tone: 'success', message })}
      />

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel Purchase Order"
        message={`Are you sure you want to cancel ${po.poNumber}? Orders with recorded goods receipts cannot be cancelled.`}
        confirmLabel="Cancel Order"
        isPending={cancelMutation.isPending}
        errorMessage={cancelError}
        onCancel={() => {
          setCancelOpen(false);
          setCancelError(undefined);
        }}
        onConfirm={() => void handleConfirmCancel()}
      />
    </div>
  );
}
