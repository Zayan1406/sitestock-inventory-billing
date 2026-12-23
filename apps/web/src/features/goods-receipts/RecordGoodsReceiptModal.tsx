import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshIcon } from '../../components/Icons.js';
import {
  Badge,
  Button,
  EmptyState,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  LoadingBlock,
  Modal,
} from '../../components/ui.js';
import { ApiClientError } from '../../lib/api-client.js';
import { getTodayIsoDate } from '../../lib/decimal.js';
import { formatEnumLabel, formatQuantity, formatUnitSymbol } from '../../lib/format.js';
import { useEligiblePurchaseOrders, usePurchaseOrderDetail } from '../purchase-orders/api.js';
import { canReceiveAgainstPurchaseOrder, poStatusTone } from '../purchase-orders/schema.js';
import { useAllSites } from '../sites/api.js';
import { useAllSuppliers } from '../suppliers/api.js';
import { useAllWarehouses } from '../warehouses/api.js';
import { usePostGoodsReceipt } from './api.js';
import {
  buildGoodsReceiptPayload,
  resolveSubmissionIdempotencyKey,
  validateGoodsReceiptDraft,
  type IdempotencyAttempt,
} from './schema.js';

interface RecordGoodsReceiptModalProps {
  open: boolean;
  initialPurchaseOrderId?: string | undefined;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function RecordGoodsReceiptModal({
  open,
  initialPurchaseOrderId,
  onClose,
  onSuccess,
}: RecordGoodsReceiptModalProps) {
  const [step, setStep] = useState<'edit' | 'review'>('edit');
  const [selectedPoId, setSelectedPoId] = useState(initialPurchaseOrderId ?? '');
  const [receivedDate, setReceivedDate] = useState(getTodayIsoDate());
  const [deliveryNoteNumber, setDeliveryNoteNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [validationErrors, setValidationErrors] = useState<{
    header: Record<string, string>;
    lines: Record<string, string>;
  }>({ header: {}, lines: {} });
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);
  const [activeAttempt, setActiveAttempt] = useState<IdempotencyAttempt | null>(null);
  const attemptRef = useRef<IdempotencyAttempt | null>(null);

  const eligiblePosQuery = useEligiblePurchaseOrders(open);
  const poDetailQuery = usePurchaseOrderDetail(open && selectedPoId ? selectedPoId : undefined);
  const suppliersQuery = useAllSuppliers();
  const warehousesQuery = useAllWarehouses();
  const sitesQuery = useAllSites();
  const postMutation = usePostGoodsReceipt();

  useEffect(() => {
    if (open) {
      setStep('edit');
      setSelectedPoId(initialPurchaseOrderId ?? '');
      setReceivedDate(getTodayIsoDate());
      setDeliveryNoteNumber('');
      setNotes('');
      setQuantities({});
      setValidationErrors({ header: {}, lines: {} });
      setSubmitError(undefined);
      attemptRef.current = null;
      setActiveAttempt(null);
    }
  }, [open, initialPurchaseOrderId]);

  const po = poDetailQuery.data;
  const poIsEligible = po ? canReceiveAgainstPurchaseOrder(po.status) : false;

  const supplierName = useMemo(() => {
    if (!po) return '';
    return (suppliersQuery.data ?? []).find((s) => s.id === po.supplierId)?.name ?? 'Supplier';
  }, [po, suppliersQuery.data]);

  const destinationLabel = useMemo(() => {
    if (!po) return '';
    if (po.destinationLocationType === 'WAREHOUSE') {
      const wh = (warehousesQuery.data ?? []).find((w) => w.id === po.destinationLocationId);
      return wh ? `${wh.name} (${wh.warehouseCode})` : 'Warehouse';
    }
    const site = (sitesQuery.data ?? []).find((s) => s.id === po.destinationLocationId);
    return site ? `${site.name} (${site.siteCode})` : 'Construction Site';
  }, [po, warehousesQuery.data, sitesQuery.data]);

  const draftValidation = useMemo(
    () =>
      validateGoodsReceiptDraft({
        purchaseOrderId: selectedPoId,
        receivedDate,
        deliveryNoteNumber,
        notes,
        poItems: po?.items ?? [],
        quantitiesByPoItemId: quantities,
      }),
    [selectedPoId, receivedDate, deliveryNoteNumber, notes, po?.items, quantities],
  );

  function fillAllRemaining() {
    if (!po) return;
    const next: Record<string, string> = {};
    for (const item of po.items) {
      if (!/^0+(\.0+)?$/.test(item.remainingQuantity)) {
        next[item.id] = item.remainingQuantity;
      }
    }
    setQuantities(next);
    setValidationErrors({ header: {}, lines: {} });
  }

  function handleProceedToReview() {
    setSubmitError(undefined);
    if (!po || !poIsEligible) {
      setValidationErrors({
        header: { purchaseOrderId: 'Select an ORDERED or PARTIALLY_RECEIVED purchase order' },
        lines: {},
      });
      return;
    }

    if (!draftValidation.valid) {
      setValidationErrors({
        header: draftValidation.headerErrors as Record<string, string>,
        lines: draftValidation.lineErrors,
      });
      return;
    }

    const payload = buildGoodsReceiptPayload({
      purchaseOrderId: po.id,
      receivedDate,
      deliveryNoteNumber,
      notes,
      selectedItems: draftValidation.selectedItems,
    });
    const nextAttempt = resolveSubmissionIdempotencyKey(attemptRef.current, payload, 'grn');
    attemptRef.current = nextAttempt;
    setActiveAttempt(nextAttempt);
    setValidationErrors({ header: {}, lines: {} });
    setStep('review');
  }

  async function handleConfirmSubmit() {
    if (!po || postMutation.isPending) return;
    setSubmitError(undefined);

    if (!draftValidation.valid) {
      setStep('edit');
      return;
    }

    const payload = buildGoodsReceiptPayload({
      purchaseOrderId: po.id,
      receivedDate,
      deliveryNoteNumber,
      notes,
      selectedItems: draftValidation.selectedItems,
    });

    const attempt = resolveSubmissionIdempotencyKey(attemptRef.current, payload, 'grn');
    attemptRef.current = attempt;
    setActiveAttempt(attempt);

    try {
      const result = await postMutation.mutateAsync({
        input: payload,
        idempotencyKey: attempt.key,
      });
      attemptRef.current = null;
      setActiveAttempt(null);
      const replayNote = result.idempotentReplay ? ' (idempotent replay — stock not doubled)' : '';
      onSuccess(
        `Goods receipt ${result.goodsReceipt.grnNumber} recorded against ${result.purchaseOrder.poNumber}${replayNote}.`,
      );
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to record goods receipt. Your idempotency key is retained for safe retry.',
      );
    }
  }

  return (
    <Modal
      open={open}
      title={step === 'review' ? 'Review Goods Receipt (GRN)' : 'Record Goods Receipt (GRN)'}
      description={
        step === 'review'
          ? 'Verify quantities before committing stock increases to the inventory ledger.'
          : 'Receive partial or full deliveries against an ORDERED or PARTIALLY_RECEIVED purchase order.'
      }
      maxWidthClass="max-w-3xl"
      onClose={postMutation.isPending ? () => undefined : onClose}
    >
      <div className="space-y-4">
        {submitError ? (
          <div className="space-y-2">
            <FeedbackBanner tone="error" message={submitError} />
            {po ? (
              <div className="flex justify-end">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void poDetailQuery.refetch();
                    setStep('edit');
                  }}
                >
                  <RefreshIcon className="h-3.5 w-3.5" />
                  Refresh PO Quantities
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}

        {step === 'edit' ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="grn-po-select" className={LABEL_CLASS}>
                  Eligible Purchase Order <span className="text-rose-500">*</span>
                </label>
                <select
                  id="grn-po-select"
                  value={selectedPoId}
                  disabled={Boolean(initialPurchaseOrderId) || eligiblePosQuery.isPending}
                  onChange={(e) => {
                    setSelectedPoId(e.target.value);
                    setQuantities({});
                    setValidationErrors({ header: {}, lines: {} });
                    setSubmitError(undefined);
                  }}
                  className={INPUT_CLASS}
                >
                  <option value="">Select a purchase order…</option>
                  {(eligiblePosQuery.data ?? []).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.poNumber} — {formatEnumLabel(item.status)} (Order: {item.orderDate})
                    </option>
                  ))}
                </select>
                <FieldError message={validationErrors.header.purchaseOrderId} />
                {!eligiblePosQuery.isPending &&
                !initialPurchaseOrderId &&
                (eligiblePosQuery.data?.length ?? 0) === 0 ? (
                  <p className="mt-1 text-xs text-amber-700">
                    No ORDERED or PARTIALLY_RECEIVED purchase orders are available to receive.
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="grn-date" className={LABEL_CLASS}>
                  Received Date <span className="text-rose-500">*</span>
                </label>
                <input
                  id="grn-date"
                  type="date"
                  value={receivedDate}
                  onChange={(e) => setReceivedDate(e.target.value)}
                  className={INPUT_CLASS}
                />
                <FieldError message={validationErrors.header.receivedDate} />
              </div>

              <div>
                <label htmlFor="grn-dn" className={LABEL_CLASS}>
                  Delivery Note Number
                </label>
                <input
                  id="grn-dn"
                  type="text"
                  maxLength={80}
                  value={deliveryNoteNumber}
                  onChange={(e) => setDeliveryNoteNumber(e.target.value)}
                  placeholder="Optional supplier challan / DN #"
                  className={`${INPUT_CLASS} font-mono`}
                />
                <FieldError message={validationErrors.header.deliveryNoteNumber} />
              </div>
            </div>

            {selectedPoId ? (
              poDetailQuery.isPending ? (
                <LoadingBlock label="Loading purchase order lines…" />
              ) : poDetailQuery.isError ? (
                <FeedbackBanner tone="error" message={poDetailQuery.error.message} />
              ) : !po || !poIsEligible ? (
                <FeedbackBanner
                  tone="error"
                  message={`Purchase order ${po?.poNumber ?? ''} is ${po?.status ?? 'ineligible'} and cannot receive goods.`}
                />
              ) : (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-600">
                      <span className="font-mono font-semibold text-slate-900">{po.poNumber}</span>{' '}
                      · <Badge tone={poStatusTone(po.status)}>{formatEnumLabel(po.status)}</Badge> ·{' '}
                      Destination:{' '}
                      <span className="font-medium text-slate-800">{destinationLabel}</span>
                    </div>
                    <Button size="sm" variant="secondary" onClick={fillAllRemaining}>
                      Fill All Remaining
                    </Button>
                  </div>

                  <FieldError message={validationErrors.header.items} />

                  <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                    <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
                      <thead className="bg-slate-50 font-medium tracking-wide text-slate-500 uppercase">
                        <tr>
                          <th className="px-3.5 py-2.5">Material</th>
                          <th className="px-3.5 py-2.5 text-right">Ordered</th>
                          <th className="px-3.5 py-2.5 text-right">Received</th>
                          <th className="px-3.5 py-2.5 text-right">Remaining</th>
                          <th className="w-40 px-3.5 py-2.5 text-right">Receive Now</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {po.items.map((item) => {
                          const symbol = formatUnitSymbol(item.unit);
                          const isComplete = /^0+(\.0+)?$/.test(item.remainingQuantity);
                          return (
                            <tr key={item.id}>
                              <td className="px-3.5 py-2.5">
                                <p className="font-medium text-slate-900">
                                  {item.materialNameSnapshot}
                                </p>
                                <p className="font-mono text-[11px] text-slate-500">
                                  {item.materialCodeSnapshot}
                                </p>
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono text-slate-700">
                                {formatQuantity(item.orderedQuantity)} {symbol}
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono text-emerald-700">
                                {formatQuantity(item.receivedQuantity)} {symbol}
                              </td>
                              <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-amber-700">
                                {formatQuantity(item.remainingQuantity)} {symbol}
                              </td>
                              <td className="px-3.5 py-2.5 text-right">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label={`Receive quantity for ${item.materialNameSnapshot}`}
                                  disabled={isComplete}
                                  value={quantities[item.id] ?? ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setQuantities((prev) => ({ ...prev, [item.id]: val }));
                                  }}
                                  placeholder={isComplete ? 'Done' : '0.0000'}
                                  className={`${INPUT_CLASS} py-1.5 text-right font-mono text-xs`}
                                />
                                <FieldError message={validationErrors.lines[item.id]} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            ) : (
              <EmptyState
                title="Select a purchase order"
                description="Choose an ordered or partially received purchase order to enter delivered quantities."
              />
            )}

            <div>
              <label htmlFor="grn-notes" className={LABEL_CLASS}>
                Notes
              </label>
              <textarea
                id="grn-notes"
                rows={2}
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional inspection, driver, or vehicle notes"
                className={INPUT_CLASS}
              />
              <FieldError message={validationErrors.header.notes} />
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={!po || !poIsEligible}
                onClick={handleProceedToReview}
              >
                Review Receipt
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
              <div>
                <p className="text-slate-500">Purchase Order</p>
                <p className="mt-0.5 font-mono font-semibold text-slate-900">{po?.poNumber}</p>
              </div>
              <div>
                <p className="text-slate-500">Supplier</p>
                <p className="mt-0.5 font-medium text-slate-900">{supplierName}</p>
              </div>
              <div>
                <p className="text-slate-500">Destination</p>
                <p className="mt-0.5 font-medium text-slate-900">{destinationLabel}</p>
              </div>
              <div>
                <p className="text-slate-500">Received Date</p>
                <p className="mt-0.5 font-medium text-slate-900">{receivedDate}</p>
              </div>
              {deliveryNoteNumber.trim() ? (
                <div>
                  <p className="text-slate-500">Delivery Note</p>
                  <p className="mt-0.5 font-mono text-slate-900">{deliveryNoteNumber.trim()}</p>
                </div>
              ) : null}
              {notes.trim() ? (
                <div className="sm:col-span-2">
                  <p className="text-slate-500">Notes</p>
                  <p className="mt-0.5 text-slate-800">{notes.trim()}</p>
                </div>
              ) : null}
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="min-w-full divide-y divide-slate-100 text-left text-xs">
                <thead className="bg-slate-50 font-medium tracking-wide text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2.5">Material</th>
                    <th className="px-4 py-2.5 text-right">Receiving Now</th>
                    <th className="px-4 py-2.5 text-right">Prev. Remaining</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {draftValidation.selectedItems.map(({ poItem, receivedQuantity }) => (
                    <tr key={poItem.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-medium text-slate-900">{poItem.materialNameSnapshot}</p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {poItem.materialCodeSnapshot}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700">
                        {formatQuantity(receivedQuantity)} {formatUnitSymbol(poItem.unit)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-500">
                        {formatQuantity(poItem.remainingQuantity)} {formatUnitSymbol(poItem.unit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {activeAttempt ? (
              <p className="font-mono text-[11px] text-slate-400">
                Idempotency-Key (retained on retry): {activeAttempt.key}
              </p>
            ) : null}

            <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-between">
              <Button
                variant="secondary"
                disabled={postMutation.isPending}
                onClick={() => setStep('edit')}
              >
                ← Back to Edit
              </Button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button variant="secondary" disabled={postMutation.isPending} onClick={onClose}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={postMutation.isPending}
                  onClick={() => void handleConfirmSubmit()}
                >
                  {postMutation.isPending
                    ? 'Posting Receipt…'
                    : submitError
                      ? 'Retry Submission'
                      : 'Confirm & Post GRN'}
                </Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
