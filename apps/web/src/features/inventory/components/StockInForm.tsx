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
import { usePostStockIn, useStockBalanceLookup } from '../api.js';
import { buildStockInPayload, stockInFormSchema, type StockInFormValues } from '../schema.js';

export function StockInForm({ onSuccess }: { onSuccess: (message: string) => void }) {
  const { hasPermission } = useAuth();
  const hasAllSitesScope = hasPermission(PERMISSIONS.SCOPE_ALL_SITES);
  const materialsQuery = useAllMaterials();
  const warehousesQuery = useAllWarehouses();
  const sitesQuery = useAllSites();
  const postMutation = usePostStockIn();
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
  } = useForm<StockInFormValues>({
    resolver: zodResolver(stockInFormSchema),
    defaultValues: {
      materialId: '',
      locationType: 'WAREHOUSE',
      locationId: '',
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
  const selectedMaterial = activeMaterials.find((m) => m.id === materialId);

  const balanceLookup = useStockBalanceLookup(
    materialId || undefined,
    locationType,
    locationId || undefined,
  );
  const currentBalance = balanceLookup.data?.data[0];

  async function onSubmit(values: StockInFormValues) {
    if (postMutation.isPending) return;
    setSubmitError(undefined);

    const payload = buildStockInPayload(values);
    const attempt = resolveSubmissionIdempotencyKey(attemptRef.current, payload, 'stock-in');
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
        `Stock In recorded: +${formatQuantity(result.movement.quantity)} ${formatUnitSymbol(result.movement.unit)}. New balance: ${formatQuantity(result.balance.onHandQty)} ${formatUnitSymbol(result.balance.unit)}${replayNote}.`,
      );
      reset({
        materialId: '',
        locationType: values.locationType,
        locationId: values.locationId,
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
          : 'Unable to record Stock In. Your idempotency key is retained for safe retry.',
      );
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
      {submitError ? <FeedbackBanner tone="error" message={submitError} /> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="in-material" className={LABEL_CLASS}>
            Material <span className="text-rose-500">*</span>
          </label>
          <select
            id="in-material"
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
          <label htmlFor="in-location-type" className={LABEL_CLASS}>
            Destination Type <span className="text-rose-500">*</span>
          </label>
          <select
            id="in-location-type"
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
          <label htmlFor="in-location-id" className={LABEL_CLASS}>
            Destination {locationType === 'WAREHOUSE' ? 'Warehouse' : 'Site'}{' '}
            <span className="text-rose-500">*</span>
          </label>
          <select
            id="in-location-id"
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
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700">
          Current balance at destination:{' '}
          {balanceLookup.isPending ? (
            <span className="text-slate-400">Checking…</span>
          ) : currentBalance ? (
            <span className="font-mono font-semibold text-slate-900">
              {formatQuantity(currentBalance.onHandQty)} {formatUnitSymbol(currentBalance.unit)}
            </span>
          ) : (
            <span className="font-mono font-medium text-slate-500">
              0 (new balance will be created)
            </span>
          )}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="in-quantity" className={LABEL_CLASS}>
            Quantity{' '}
            {selectedMaterial
              ? `(${formatUnitLabel(selectedMaterial.unit)} · ${formatUnitSymbol(selectedMaterial.unit)})`
              : ''}{' '}
            <span className="text-rose-500">*</span>
          </label>
          <input
            id="in-quantity"
            type="text"
            inputMode="decimal"
            placeholder="e.g. 50.0000"
            disabled={postMutation.isPending}
            className={`${INPUT_CLASS} font-mono`}
            {...register('quantity')}
          />
          <FieldError message={errors.quantity?.message} />
        </div>

        <div>
          <label htmlFor="in-unit-cost" className={LABEL_CLASS}>
            Unit Cost (optional)
          </label>
          <input
            id="in-unit-cost"
            type="text"
            inputMode="decimal"
            placeholder="e.g. 420.50"
            disabled={postMutation.isPending}
            className={`${INPUT_CLASS} font-mono`}
            {...register('unitCost')}
          />
          <FieldError message={errors.unitCost?.message} />
        </div>

        <div>
          <label htmlFor="in-ref" className={LABEL_CLASS}>
            Reference Number (optional)
          </label>
          <input
            id="in-ref"
            type="text"
            maxLength={80}
            placeholder="e.g. CHL-1042"
            disabled={postMutation.isPending}
            className={`${INPUT_CLASS} font-mono`}
            {...register('referenceNumber')}
          />
          <FieldError message={errors.referenceNumber?.message} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="in-reason" className={LABEL_CLASS}>
            Reason <span className="text-rose-500">*</span>
          </label>
          <input
            id="in-reason"
            type="text"
            maxLength={300}
            placeholder="e.g. Initial yard receipt or approved addition"
            disabled={postMutation.isPending}
            className={INPUT_CLASS}
            {...register('reason')}
          />
          <FieldError message={errors.reason?.message} />
        </div>

        <div>
          <label htmlFor="in-notes" className={LABEL_CLASS}>
            Notes (optional)
          </label>
          <input
            id="in-notes"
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
              ? 'Retry Stock In'
              : 'Record Stock In'}
        </Button>
      </div>
    </form>
  );
}
