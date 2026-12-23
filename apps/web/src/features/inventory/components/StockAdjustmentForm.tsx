import { useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Button,
  ConfirmDialog,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
} from '../../../components/ui.js';
import { ApiClientError } from '../../../lib/api-client.js';
import { addQuantities, subtractQuantities } from '../../../lib/decimal.js';
import { formatQuantity, formatUnitLabel, formatUnitSymbol } from '../../../lib/format.js';
import {
  resolveSubmissionIdempotencyKey,
  type IdempotencyAttempt,
} from '../../goods-receipts/schema.js';
import { useAllMaterials } from '../../materials/api.js';
import { useAllSites } from '../../sites/api.js';
import { useAllWarehouses } from '../../warehouses/api.js';
import { usePostStockAdjustment, useStockBalanceLookup } from '../api.js';
import {
  buildStockAdjustmentPayload,
  stockAdjustmentFormSchema,
  type StockAdjustmentFormValues,
} from '../schema.js';

export function StockAdjustmentForm({ onSuccess }: { onSuccess: (message: string) => void }) {
  const materialsQuery = useAllMaterials();
  const warehousesQuery = useAllWarehouses();
  const sitesQuery = useAllSites();
  const postMutation = usePostStockAdjustment();
  const attemptRef = useRef<IdempotencyAttempt | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [pendingValues, setPendingValues] = useState<StockAdjustmentFormValues | null>(null);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);

  const activeMaterials = useMemo(
    () => (materialsQuery.data ?? []).filter((m) => m.isActive),
    [materialsQuery.data],
  );
  const activeWarehouses = useMemo(
    () => (warehousesQuery.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
  );
  const activeSites = useMemo(
    () => (sitesQuery.data ?? []).filter((s) => s.status === 'ACTIVE'),
    [sitesQuery.data],
  );

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<StockAdjustmentFormValues>({
    resolver: zodResolver(stockAdjustmentFormSchema),
    defaultValues: {
      materialId: '',
      locationType: 'WAREHOUSE',
      locationId: '',
      direction: 'IN',
      quantity: '',
      unitCost: '',
      referenceNumber: '',
      reason: '',
      notes: '',
    },
  });

  const materialId = watch('materialId');
  const locationType = watch('locationType');
  const locationId = watch('locationId');
  const direction = watch('direction');
  const quantity = watch('quantity');
  const selectedMaterial = activeMaterials.find((m) => m.id === materialId);

  const balanceLookup = useStockBalanceLookup(
    materialId || undefined,
    locationType,
    locationId || undefined,
  );
  const currentQty = balanceLookup.data?.data[0]?.onHandQty ?? '0.0000';

  const preview = useMemo(() => {
    if (!materialId || !locationId || !quantity.trim()) return null;
    if (direction === 'IN') {
      const next = addQuantities(currentQty, quantity);
      return next ? { after: next, negative: false } : null;
    }
    const diff = subtractQuantities(currentQty, quantity);
    return diff ? { after: diff.value, negative: diff.negative } : null;
  }, [materialId, locationId, direction, currentQty, quantity]);

  function onValid(values: StockAdjustmentFormValues) {
    setSubmitError(undefined);
    setPendingValues(values);
  }

  async function handleConfirmSubmit() {
    if (!pendingValues || postMutation.isPending) return;
    setSubmitError(undefined);

    const payload = buildStockAdjustmentPayload(pendingValues);
    const attempt = resolveSubmissionIdempotencyKey(attemptRef.current, payload, 'adj');
    attemptRef.current = attempt;
    setActiveKey(attempt.key);

    try {
      const result = await postMutation.mutateAsync({
        input: payload,
        idempotencyKey: attempt.key,
      });
      attemptRef.current = null;
      setActiveKey(null);
      setPendingValues(null);
      const replayNote = result.idempotentReplay ? ' (idempotent replay — not applied twice)' : '';
      const sign = result.movement.direction === 'IN' ? '+' : '-';
      onSuccess(
        `Adjustment recorded (${sign}${formatQuantity(result.movement.quantity)} ${formatUnitSymbol(result.movement.unit)}). New balance: ${formatQuantity(result.balance.onHandQty)} ${formatUnitSymbol(result.balance.unit)}${replayNote}.`,
      );
      reset({
        materialId: '',
        locationType: pendingValues.locationType,
        locationId: pendingValues.locationId,
        direction: 'IN',
        quantity: '',
        unitCost: '',
        referenceNumber: '',
        reason: '',
        notes: '',
      });
    } catch (error) {
      setSubmitError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to record stock adjustment. Your idempotency key is retained for safe retry.',
      );
    }
  }

  return (
    <>
      <form onSubmit={(e) => void handleSubmit(onValid)(e)} className="space-y-4" noValidate>
        {submitError && !pendingValues ? (
          <FeedbackBanner tone="error" message={submitError} />
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="adj-material" className={LABEL_CLASS}>
              Material <span className="text-rose-500">*</span>
            </label>
            <select
              id="adj-material"
              disabled={postMutation.isPending || materialsQuery.isPending}
              className={INPUT_CLASS}
              {...register('materialId')}
            >
              <option value="">Select active material…</option>
              {activeMaterials.map((material) => (
                <option key={material.id} value={material.id}>
                  {material.materialCode} — {material.name} ({formatUnitSymbol(material.unit)})
                </option>
              ))}
            </select>
            <FieldError message={errors.materialId?.message} />
          </div>

          <div>
            <label htmlFor="adj-location-type" className={LABEL_CLASS}>
              Location Type <span className="text-rose-500">*</span>
            </label>
            <select
              id="adj-location-type"
              disabled={postMutation.isPending}
              className={INPUT_CLASS}
              {...register('locationType', {
                onChange: () => setValue('locationId', '', { shouldValidate: false }),
              })}
            >
              <option value="WAREHOUSE">Warehouse</option>
              <option value="SITE">Construction Site</option>
            </select>
            <FieldError message={errors.locationType?.message} />
          </div>

          <div>
            <label htmlFor="adj-location-id" className={LABEL_CLASS}>
              {locationType === 'WAREHOUSE' ? 'Warehouse' : 'Construction Site'}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <select
              id="adj-location-id"
              disabled={postMutation.isPending}
              className={INPUT_CLASS}
              {...register('locationId')}
            >
              <option value="">
                Select {locationType === 'WAREHOUSE' ? 'active warehouse' : 'ACTIVE site'}…
              </option>
              {locationType === 'WAREHOUSE'
                ? activeWarehouses.map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.warehouseCode} — {wh.name}
                    </option>
                  ))
                : activeSites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.siteCode} — {site.name}
                    </option>
                  ))}
            </select>
            <FieldError message={errors.locationId?.message} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="adj-direction" className={LABEL_CLASS}>
              Adjustment Direction <span className="text-rose-500">*</span>
            </label>
            <select
              id="adj-direction"
              disabled={postMutation.isPending}
              className={INPUT_CLASS}
              {...register('direction')}
            >
              <option value="IN">Increase (ADJUSTMENT_IN)</option>
              <option value="OUT">Decrease (ADJUSTMENT_OUT)</option>
            </select>
            <FieldError message={errors.direction?.message} />
          </div>

          <div>
            <label htmlFor="adj-quantity" className={LABEL_CLASS}>
              Adjustment Quantity{' '}
              {selectedMaterial
                ? `(${formatUnitLabel(selectedMaterial.unit)} · ${formatUnitSymbol(selectedMaterial.unit)})`
                : ''}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <input
              id="adj-quantity"
              type="text"
              inputMode="decimal"
              placeholder="e.g. 5.0000"
              disabled={postMutation.isPending}
              className={`${INPUT_CLASS} font-mono`}
              {...register('quantity')}
            />
            <FieldError message={errors.quantity?.message} />
          </div>

          <div>
            <label htmlFor="adj-unit-cost" className={LABEL_CLASS}>
              Unit Cost {direction === 'IN' ? '(optional)' : '(N/A for decrease)'}
            </label>
            <input
              id="adj-unit-cost"
              type="text"
              inputMode="decimal"
              placeholder="e.g. 410.00"
              disabled={postMutation.isPending || direction === 'OUT'}
              className={`${INPUT_CLASS} font-mono`}
              {...register('unitCost')}
            />
            <FieldError message={errors.unitCost?.message} />
          </div>
        </div>

        {materialId && locationId ? (
          <div
            className={`grid grid-cols-1 gap-2 rounded-lg border px-4 py-3 text-xs sm:grid-cols-3 ${
              preview?.negative
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <div>
              <p className="text-[11px] text-slate-500">Before (Current)</p>
              <p className="font-mono font-semibold">
                {balanceLookup.isPending
                  ? 'Checking…'
                  : `${formatQuantity(currentQty)} ${selectedMaterial ? formatUnitSymbol(selectedMaterial.unit) : ''}`}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Adjustment Delta</p>
              <p className="font-mono font-semibold">
                {quantity.trim()
                  ? `${direction === 'IN' ? '+' : '-'}${quantity.trim()} ${selectedMaterial ? formatUnitSymbol(selectedMaterial.unit) : ''}`
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500">Projected After</p>
              <p
                className={`font-mono font-bold ${preview?.negative ? 'text-rose-700' : 'text-slate-900'}`}
              >
                {preview
                  ? `${formatQuantity(preview.after)} ${selectedMaterial ? formatUnitSymbol(selectedMaterial.unit) : ''}`
                  : '—'}
                {preview?.negative ? ' (cannot go negative)' : ''}
              </p>
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="adj-reason" className={LABEL_CLASS}>
              Adjustment Reason <span className="text-rose-500">*</span>
            </label>
            <input
              id="adj-reason"
              type="text"
              maxLength={300}
              placeholder="e.g. Physical cycle count reconciliation"
              disabled={postMutation.isPending}
              className={INPUT_CLASS}
              {...register('reason')}
            />
            <FieldError message={errors.reason?.message} />
          </div>

          <div>
            <label htmlFor="adj-ref" className={LABEL_CLASS}>
              Reference Number (optional)
            </label>
            <input
              id="adj-ref"
              type="text"
              maxLength={80}
              placeholder="e.g. CNT-2026-Q4"
              disabled={postMutation.isPending}
              className={`${INPUT_CLASS} font-mono`}
              {...register('referenceNumber')}
            />
            <FieldError message={errors.referenceNumber?.message} />
          </div>
        </div>

        <div>
          <label htmlFor="adj-notes" className={LABEL_CLASS}>
            Notes (optional)
          </label>
          <input
            id="adj-notes"
            type="text"
            maxLength={500}
            placeholder="Optional explanation or audit reference"
            disabled={postMutation.isPending}
            className={INPUT_CLASS}
            {...register('notes')}
          />
          <FieldError message={errors.notes?.message} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <p className="font-mono text-[11px] text-slate-400">
            {activeKey
              ? `Retained Idempotency-Key: ${activeKey}`
              : 'All adjustments append an immutable ledger entry.'}
          </p>
          <Button type="submit" variant="primary" disabled={postMutation.isPending}>
            Review &amp; Adjust Stock
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={Boolean(pendingValues)}
        title="Confirm Stock Adjustment"
        message={
          pendingValues
            ? `Apply ${pendingValues.direction === 'IN' ? '+' : '-'}${pendingValues.quantity} ${selectedMaterial ? formatUnitSymbol(selectedMaterial.unit) : ''} adjustment for "${selectedMaterial?.name ?? 'material'}"? Reason: "${pendingValues.reason}". This appends an immutable ledger entry.`
            : ''
        }
        confirmLabel={submitError ? 'Retry Adjustment' : 'Confirm Adjustment'}
        isPending={postMutation.isPending}
        errorMessage={submitError}
        onCancel={() => {
          setPendingValues(null);
          setSubmitError(undefined);
        }}
        onConfirm={() => void handleConfirmSubmit()}
      />
    </>
  );
}
