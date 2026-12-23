import { useEffect, useMemo, useRef, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { PlusIcon, TrashIcon } from '../../components/Icons.js';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
} from '../../components/ui.js';
import { formatQuantity, formatUnitSymbol } from '../../lib/format.js';
import {
  resolveSubmissionIdempotencyKey,
  type IdempotencyAttempt,
} from '../goods-receipts/schema.js';
import { useStockBalances } from '../inventory/api.js';
import { checkSufficientBalance } from '../inventory/schema.js';
import { useAllMaterials } from '../materials/api.js';
import { useAllSites } from '../sites/api.js';
import {
  formatSiteScopeError,
  resolvePreselectedSiteId,
  useSiteAccessScope,
} from '../sites/assigned-site.js';
import { usePostConsumption } from './api.js';
import {
  buildConsumptionPayload,
  consumptionFormSchema,
  createEmptyConsumptionLine,
  getConsumptionFormDefaults,
  type ConsumptionFormValues,
} from './schema.js';

interface RecordConsumptionModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function RecordConsumptionModal({ open, onClose, onSuccess }: RecordConsumptionModalProps) {
  const scope = useSiteAccessScope();
  const sitesQuery = useAllSites(open && !scope.hasNoAssignedSites);
  const materialsQuery = useAllMaterials();
  const postMutation = usePostConsumption();
  const attemptRef = useRef<IdempotencyAttempt | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | undefined>(undefined);

  const activeSites = useMemo(
    () => (sitesQuery.data ?? []).filter((s) => s.status === 'ACTIVE'),
    [sitesQuery.data],
  );
  const preselectedSiteId = useMemo(
    () => resolvePreselectedSiteId(scope, activeSites),
    [scope, activeSites],
  );
  const activeMaterials = useMemo(
    () => (materialsQuery.data ?? []).filter((m) => m.isActive),
    [materialsQuery.data],
  );
  const materialById = useMemo(
    () => new Map((materialsQuery.data ?? []).map((m) => [m.id, m])),
    [materialsQuery.data],
  );

  const {
    register,
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<ConsumptionFormValues>({
    resolver: zodResolver(consumptionFormSchema),
    defaultValues: getConsumptionFormDefaults(),
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const siteId = watch('siteId');
  const watchedItems = watch('items');

  const siteBalancesQuery = useStockBalances(
    { page: 1, limit: 100, locationType: 'SITE', siteId: siteId || undefined },
    open && Boolean(siteId),
  );
  const balanceByMaterialId = useMemo(() => {
    const map = new Map<string, string>();
    for (const bal of siteBalancesQuery.data?.data ?? []) {
      map.set(bal.materialId, bal.onHandQty);
    }
    return map;
  }, [siteBalancesQuery.data]);

  const preselectedRef = useRef(preselectedSiteId);
  preselectedRef.current = preselectedSiteId;

  useEffect(() => {
    if (open) {
      reset({ ...getConsumptionFormDefaults(), siteId: preselectedRef.current });
      setSubmitError(undefined);
      attemptRef.current = null;
      setActiveKey(null);
    }
  }, [open, reset]);

  useEffect(() => {
    if (open && preselectedSiteId && !siteId) {
      setValue('siteId', preselectedSiteId, { shouldValidate: true });
    }
  }, [open, preselectedSiteId, siteId, setValue]);

  async function onSubmit(values: ConsumptionFormValues) {
    if (postMutation.isPending) return;
    setSubmitError(undefined);

    const payload = buildConsumptionPayload(values);
    const attempt = resolveSubmissionIdempotencyKey(attemptRef.current, payload, 'con');
    attemptRef.current = attempt;
    setActiveKey(attempt.key);

    try {
      const result = await postMutation.mutateAsync({
        input: payload,
        idempotencyKey: attempt.key,
      });
      attemptRef.current = null;
      setActiveKey(null);
      const replayNote = result.idempotentReplay ? ' (idempotent replay — not deducted twice)' : '';
      onSuccess(
        `Consumption ${result.consumption.consumptionNumber} recorded (${result.consumption.items.length} item(s))${replayNote}.`,
      );
      onClose();
    } catch (error) {
      setSubmitError(
        formatSiteScopeError(
          error,
          'Unable to record material consumption. Your idempotency key is retained for safe retry.',
        ),
      );
    }
  }

  return (
    <Modal
      open={open}
      title="Record Material Consumption"
      description="Atomically deducts consumed materials from an ACTIVE construction site and appends STOCK_OUT ledger entries."
      maxWidthClass="max-w-3xl"
      onClose={postMutation.isPending ? () => undefined : onClose}
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
        {submitError ? <FeedbackBanner tone="error" message={submitError} /> : null}
        {scope.hasNoAssignedSites ? (
          <FeedbackBanner
            tone="error"
            message="No construction sites are assigned to your account. An administrator must assign an ACTIVE site before recording consumption."
          />
        ) : null}
        {scope.isSiteSupervisor &&
        !scope.hasNoAssignedSites &&
        !sitesQuery.isPending &&
        activeSites.length === 0 ? (
          <FeedbackBanner
            tone="error"
            message="None of your assigned construction sites are currently ACTIVE. Consumption can only be recorded at ACTIVE sites."
          />
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label htmlFor="con-site" className={LABEL_CLASS}>
              Construction Site <span className="text-rose-500">*</span>
            </label>
            <select
              id="con-site"
              disabled={
                postMutation.isPending ||
                sitesQuery.isPending ||
                scope.hasNoAssignedSites ||
                Boolean(preselectedSiteId)
              }
              className={INPUT_CLASS}
              {...register('siteId')}
            >
              <option value="">
                {scope.hasMultipleAssignedSites
                  ? 'Select assigned ACTIVE site…'
                  : 'Select ACTIVE site…'}
              </option>
              {activeSites.map((site) => (
                <option key={site.id} value={site.id}>
                  {site.siteCode} — {site.name}
                </option>
              ))}
            </select>
            {scope.hasMultipleAssignedSites && !siteId ? (
              <p className="mt-1 text-[11px] text-amber-700">
                Multiple sites are assigned — explicitly choose which site consumed these materials.
              </p>
            ) : null}
            <FieldError message={errors.siteId?.message} />
          </div>

          <div>
            <label htmlFor="con-date" className={LABEL_CLASS}>
              Consumption Date <span className="text-rose-500">*</span>
            </label>
            <input
              id="con-date"
              type="date"
              disabled={postMutation.isPending}
              className={INPUT_CLASS}
              {...register('consumptionDate')}
            />
            <FieldError message={errors.consumptionDate?.message} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="con-work" className={LABEL_CLASS}>
              Work Description (optional)
            </label>
            <input
              id="con-work"
              type="text"
              maxLength={300}
              placeholder="e.g. Ground floor slab concreting"
              disabled={postMutation.isPending}
              className={INPUT_CLASS}
              {...register('workDescription')}
            />
            <FieldError message={errors.workDescription?.message} />
          </div>

          <div>
            <label htmlFor="con-ref" className={LABEL_CLASS}>
              Reference Number (optional)
            </label>
            <input
              id="con-ref"
              type="text"
              maxLength={80}
              placeholder="Optional site log / sheet #"
              disabled={postMutation.isPending}
              className={`${INPUT_CLASS} font-mono`}
              {...register('referenceNumber')}
            />
            <FieldError message={errors.referenceNumber?.message} />
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">Consumed Materials</h4>
            <Button
              size="sm"
              variant="secondary"
              disabled={postMutation.isPending}
              onClick={() => append(createEmptyConsumptionLine())}
            >
              <PlusIcon className="h-3.5 w-3.5" />
              Add Item
            </Button>
          </div>

          {typeof errors.items?.root?.message === 'string' ? (
            <FieldError message={errors.items.root.message} />
          ) : null}
          {typeof errors.items?.message === 'string' ? (
            <FieldError message={errors.items.message} />
          ) : null}

          <div className="space-y-2.5">
            {fields.map((field, index) => {
              const row = watchedItems[index];
              const material = row?.materialId ? materialById.get(row.materialId) : undefined;
              const available =
                siteId && row?.materialId ? balanceByMaterialId.get(row.materialId) : undefined;
              const check =
                siteId &&
                row?.materialId &&
                row.consumedQuantity.trim() &&
                !siteBalancesQuery.isPending
                  ? checkSufficientBalance(row.consumedQuantity, available)
                  : null;
              const lineErrors = errors.items?.[index];

              return (
                <div
                  key={field.id}
                  className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-12 sm:items-start"
                >
                  <div className="sm:col-span-5">
                    <label htmlFor={`con-mat-${index}`} className={LABEL_CLASS}>
                      Material <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id={`con-mat-${index}`}
                      disabled={postMutation.isPending || materialsQuery.isPending}
                      className={INPUT_CLASS}
                      {...register(`items.${index}.materialId`, {
                        onChange: (event) => {
                          const mat = materialById.get(
                            String((event.target as HTMLSelectElement).value),
                          );
                          if (mat) {
                            setValue(`items.${index}.unit`, mat.unit, { shouldValidate: true });
                          }
                        },
                      })}
                    >
                      <option value="">Select active material…</option>
                      {activeMaterials.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.materialCode} — {m.name} ({formatUnitSymbol(m.unit)})
                        </option>
                      ))}
                    </select>
                    {siteId && material ? (
                      <p className="mt-1 text-[11px] text-slate-500">
                        Available at site:{' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {available !== undefined
                            ? `${formatQuantity(available)} ${formatUnitSymbol(material.unit)}`
                            : `0 ${formatUnitSymbol(material.unit)}`}
                        </span>
                      </p>
                    ) : null}
                    <FieldError message={lineErrors?.materialId?.message} />
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor={`con-qty-${index}`} className={LABEL_CLASS}>
                      Qty ({material ? formatUnitSymbol(material.unit) : 'unit'})
                    </label>
                    <input
                      id={`con-qty-${index}`}
                      type="text"
                      inputMode="decimal"
                      placeholder="0.0000"
                      disabled={postMutation.isPending}
                      className={`${INPUT_CLASS} font-mono`}
                      {...register(`items.${index}.consumedQuantity`)}
                    />
                    <FieldError message={lineErrors?.consumedQuantity?.message} />
                    {check && !check.sufficient ? (
                      <p className="mt-1 text-[11px] font-medium text-rose-600">{check.message}</p>
                    ) : null}
                  </div>

                  <div className="sm:col-span-4">
                    <label htmlFor={`con-line-reason-${index}`} className={LABEL_CLASS}>
                      Line Reason (optional)
                    </label>
                    <input
                      id={`con-line-reason-${index}`}
                      type="text"
                      maxLength={300}
                      placeholder="Optional task/zone"
                      disabled={postMutation.isPending}
                      className={INPUT_CLASS}
                      {...register(`items.${index}.reason`)}
                    />
                    <FieldError message={lineErrors?.reason?.message} />
                  </div>

                  <div className="flex justify-end sm:col-span-1 sm:pt-6">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={postMutation.isPending || fields.length <= 1}
                      onClick={() => remove(index)}
                      aria-label={`Remove item ${index + 1}`}
                      className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="con-notes" className={LABEL_CLASS}>
            Notes (optional)
          </label>
          <textarea
            id="con-notes"
            rows={2}
            maxLength={500}
            disabled={postMutation.isPending}
            className={INPUT_CLASS}
            {...register('notes')}
          />
          <FieldError message={errors.notes?.message} />
        </div>

        {activeKey ? (
          <p className="font-mono text-[11px] text-slate-400">
            Retained Idempotency-Key: {activeKey}
          </p>
        ) : null}

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={postMutation.isPending}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={postMutation.isPending || scope.hasNoAssignedSites}
          >
            {postMutation.isPending
              ? 'Recording…'
              : submitError
                ? 'Retry Consumption'
                : 'Record Consumption'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
