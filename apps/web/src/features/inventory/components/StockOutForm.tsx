import { useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { PERMISSIONS } from '@inventory/shared';
import { useAuth } from '../../auth/AuthProvider.js';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
} from '../../../components/ui.js';
import { ApiClientError } from '../../../lib/api-client.js';
import { formatQuantity, formatUnitLabel, formatUnitSymbol } from '../../../lib/format.js';
import {
  resolveSubmissionIdempotencyKey,
  type IdempotencyAttempt,
} from '../../goods-receipts/schema.js';
import { useAllMaterials } from '../../materials/api.js';
import { useAllSites } from '../../sites/api.js';
import { useAllWarehouses } from '../../warehouses/api.js';
import { usePostStockOut, useStockBalanceLookup } from '../api.js';
import {
  buildStockOutPayload,
  checkSufficientBalance,
  stockOutFormSchema,
  type StockOutFormValues,
} from '../schema.js';

export function StockOutForm({ onSuccess }: { onSuccess: (message: string) => void }) {
  const { hasPermission } = useAuth();
  const hasAllSitesScope = hasPermission(PERMISSIONS.SCOPE_ALL_SITES);
  const materialsQuery = useAllMaterials();
  const warehousesQuery = useAllWarehouses();
  const sitesQuery = useAllSites();
  const postMutation = usePostStockOut();
  const attemptRef = useRef<IdempotencyAttempt | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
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
  } = useForm<StockOutFormValues>({
    resolver: zodResolver(stockOutFormSchema),
    defaultValues: {
      materialId: '',
      locationType: 'WAREHOUSE',
      locationId: '',
      quantity: '',
      referenceNumber: '',
      reason: '',
      notes: '',
    },
  });

  const materialId = watch('materialId');
  const locationType = watch('locationType');
  const locationId = watch('locationId');
  const quantity = watch('quantity');
  const selectedMaterial = activeMaterials.find((m) => m.id === materialId);

  const balanceLookup = useStockBalanceLookup(
    materialId || undefined,
    locationType,
    locationId || undefined,
  );
  const currentBalance = balanceLookup.data?.data[0];

  const stockCheck =
    materialId && locationId && quantity.trim() && !balanceLookup.isPending
      ? checkSufficientBalance(quantity, currentBalance?.onHandQty)
      : null;

  async function onSubmit(values: StockOutFormValues) {
    if (postMutation.isPending) return;
    setSubmitError(undefined);

    const payload = buildStockOutPayload(values);
    const attempt = resolveSubmissionIdempotencyKey(attemptRef.current, payload, 'stock-out');
    attemptRef.current = attempt;
    setActiveKey(attempt.key);

    try {
      const result = await postMutation.mutateAsync({
        input: payload,
        idempotencyKey: attempt.key,
      });
      attemptRef.current = null;
      setActiveKey(null);
      const replayNote = result.idempotentReplay ? ' (idempotent replay — not applied twice)' : '';
      onSuccess(
        `Stock Out recorded: -${formatQuantity(result.movement.quantity)} ${formatUnitSymbol(result.movement.unit)}. Remaining balance: ${formatQuantity(result.balance.onHandQty)} ${formatUnitSymbol(result.balance.unit)}${replayNote}.`,
      );
      reset({
        materialId: '',
        locationType: values.locationType,
        locationId: values.locationId,
        quantity: '',
        referenceNumber: '',
        reason: '',
        notes: '',
      });
    } catch (error) {
      setSubmitError(
        error instanceof ApiClientError
          ? error.message
          : 'Unable to record Stock Out. Your idempotency key is retained for safe retry.',
      );
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
      {submitError ? <FeedbackBanner tone="error" message={submitError} /> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="out-material" className={LABEL_CLASS}>
            Material <span className="text-rose-500">*</span>
          </label>
          <select
            id="out-material"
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
          <label htmlFor="out-location-type" className={LABEL_CLASS}>
            Source Type <span className="text-rose-500">*</span>
          </label>
          <select
            id="out-location-type"
            disabled={postMutation.isPending}
            className={INPUT_CLASS}
            {...register('locationType', {
              onChange: () => setValue('locationId', '', { shouldValidate: false }),
            })}
          >
            <option value="WAREHOUSE">Warehouse</option>
            {hasAllSitesScope ? <option value="SITE">Construction Site</option> : null}
          </select>
          <FieldError message={errors.locationType?.message} />
        </div>

        <div>
          <label htmlFor="out-location-id" className={LABEL_CLASS}>
            Source {locationType === 'WAREHOUSE' ? 'Warehouse' : 'Site'}{' '}
            <span className="text-rose-500">*</span>
          </label>
          <select
            id="out-location-id"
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

      {materialId && locationId ? (
        <div
          className={`rounded-lg border px-3.5 py-2 text-xs ${
            stockCheck && !stockCheck.sufficient
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          Available stock at source:{' '}
          {balanceLookup.isPending ? (
            <span className="text-slate-400">Checking…</span>
          ) : currentBalance ? (
            <span className="font-mono font-semibold text-slate-900">
              {formatQuantity(currentBalance.onHandQty)} {formatUnitSymbol(currentBalance.unit)}
            </span>
          ) : (
            <span className="font-mono font-semibold text-rose-700">
              0 (no balance at location)
            </span>
          )}
          {stockCheck && !stockCheck.sufficient ? (
            <span className="ml-2 font-medium">— {stockCheck.message}</span>
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="out-quantity" className={LABEL_CLASS}>
            Quantity{' '}
            {selectedMaterial
              ? `(${formatUnitLabel(selectedMaterial.unit)} · ${formatUnitSymbol(selectedMaterial.unit)})`
              : ''}{' '}
            <span className="text-rose-500">*</span>
          </label>
          <input
            id="out-quantity"
            type="text"
            inputMode="decimal"
            placeholder="e.g. 10.0000"
            disabled={postMutation.isPending}
            className={`${INPUT_CLASS} font-mono`}
            {...register('quantity')}
          />
          <FieldError message={errors.quantity?.message} />
        </div>

        <div>
          <label htmlFor="out-ref" className={LABEL_CLASS}>
            Reference Number (optional)
          </label>
          <input
            id="out-ref"
            type="text"
            maxLength={80}
            placeholder="e.g. ISS-2026-01"
            disabled={postMutation.isPending}
            className={`${INPUT_CLASS} font-mono`}
            {...register('referenceNumber')}
          />
          <FieldError message={errors.referenceNumber?.message} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="out-reason" className={LABEL_CLASS}>
            Reason <span className="text-rose-500">*</span>
          </label>
          <input
            id="out-reason"
            type="text"
            maxLength={300}
            placeholder="e.g. Material issue or approved dispatch"
            disabled={postMutation.isPending}
            className={INPUT_CLASS}
            {...register('reason')}
          />
          <FieldError message={errors.reason?.message} />
        </div>

        <div>
          <label htmlFor="out-notes" className={LABEL_CLASS}>
            Notes (optional)
          </label>
          <input
            id="out-notes"
            type="text"
            maxLength={500}
            placeholder="Optional remarks"
            disabled={postMutation.isPending}
            className={INPUT_CLASS}
            {...register('notes')}
          />
          <FieldError message={errors.notes?.message} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <p className="font-mono text-[11px] text-slate-400">
          {activeKey
            ? `Retained Idempotency-Key: ${activeKey}`
            : 'Idempotency-Key auto-generated per submission.'}
        </p>
        <Button type="submit" variant="primary" disabled={postMutation.isPending}>
          {postMutation.isPending
            ? 'Recording…'
            : submitError
              ? 'Retry Stock Out'
              : 'Record Stock Out'}
        </Button>
      </div>
    </form>
  );
}
