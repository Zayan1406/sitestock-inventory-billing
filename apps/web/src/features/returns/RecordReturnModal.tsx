import { useEffect, useMemo, useRef, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { RETURN_REASONS } from '@inventory/shared';
import { PlusIcon, TrashIcon } from '../../components/Icons.js';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
} from '../../components/ui.js';
import { formatEnumLabel, formatQuantity, formatUnitSymbol } from '../../lib/format.js';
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
import { useAllWarehouses } from '../warehouses/api.js';
import { usePostReturn } from './api.js';
import {
  buildReturnPayload,
  createEmptyReturnLine,
  getReturnFormDefaults,
  returnFormSchema,
  type ReturnFormValues,
} from './schema.js';

interface RecordReturnModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function RecordReturnModal({ open, onClose, onSuccess }: RecordReturnModalProps) {
  const scope = useSiteAccessScope();
  const sitesQuery = useAllSites(open && !scope.hasNoAssignedSites);
  const warehousesQuery = useAllWarehouses(open && scope.canReadWarehouses);
  const materialsQuery = useAllMaterials();
  const postMutation = usePostReturn();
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
  const activeWarehouses = useMemo(
    () => (warehousesQuery.data ?? []).filter((w) => w.isActive),
    [warehousesQuery.data],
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
  } = useForm<ReturnFormValues>({
    resolver: zodResolver(returnFormSchema),
    defaultValues: getReturnFormDefaults(),
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'items' });
  const sourceSiteId = watch('sourceSiteId');
  const watchedItems = watch('items');

  const siteBalancesQuery = useStockBalances(
    { page: 1, limit: 100, locationType: 'SITE', siteId: sourceSiteId || undefined },
    open && Boolean(sourceSiteId),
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
      reset({ ...getReturnFormDefaults(), sourceSiteId: preselectedRef.current });
      setSubmitError(undefined);
      attemptRef.current = null;
      setActiveKey(null);
    }
  }, [open, reset]);

  useEffect(() => {
    if (open && preselectedSiteId && !sourceSiteId) {
      setValue('sourceSiteId', preselectedSiteId, { shouldValidate: true });
    }
  }, [open, preselectedSiteId, sourceSiteId, setValue]);

  async function onSubmit(values: ReturnFormValues) {
    if (postMutation.isPending) return;
    setSubmitError(undefined);

    const payload = buildReturnPayload(values);
    const attempt = resolveSubmissionIdempotencyKey(attemptRef.current, payload, 'ret');
    attemptRef.current = attempt;
    setActiveKey(attempt.key);

    try {
      const result = await postMutation.mutateAsync({
        input: payload,
        idempotencyKey: attempt.key,
      });
      attemptRef.current = null;
      setActiveKey(null);
      const replayNote = result.idempotentReplay ? ' (idempotent replay — not returned twice)' : '';
      onSuccess(
        `Material return ${result.materialReturn.returnNumber} recorded (${result.materialReturn.items.length} item(s))${replayNote}.`,
      );
      onClose();
    } catch (error) {
      setSubmitError(
        formatSiteScopeError(
          error,
          'Unable to record material return. Your idempotency key is retained for safe retry.',
        ),
      );
    }
  }

  return (
    <Modal
      open={open}
      title="Record Material Return"
      description="Atomically returns unused materials from an ACTIVE site to an active warehouse (paired STOCK_OUT / STOCK_IN ledger entries)."
      maxWidthClass="max-w-3xl"
      onClose={postMutation.isPending ? () => undefined : onClose}
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
        {submitError ? <FeedbackBanner tone="error" message={submitError} /> : null}
        {scope.hasNoAssignedSites ? (
          <FeedbackBanner
            tone="error"
            message="No construction sites are assigned to your account. An administrator must assign an ACTIVE site before recording a return."
          />
        ) : null}
        {!scope.canReadWarehouses ? (
          <FeedbackBanner
            tone="error"
            message="Your role does not have permission to access warehouses. Destination warehouse returns must be initiated by an authorized Warehouse Manager or Inventory Manager."
          />
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ret-site" className={LABEL_CLASS}>
              Source Construction Site <span className="text-rose-500">*</span>
            </label>
            <select
              id="ret-site"
              disabled={
                postMutation.isPending ||
                sitesQuery.isPending ||
                scope.hasNoAssignedSites ||
                Boolean(preselectedSiteId)
              }
              className={INPUT_CLASS}
              {...register('sourceSiteId')}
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
            {scope.hasMultipleAssignedSites && !sourceSiteId ? (
              <p className="mt-1 text-[11px] text-amber-700">
                Multiple sites are assigned — explicitly choose the source site.
              </p>
            ) : null}
            <FieldError message={errors.sourceSiteId?.message} />
          </div>

          <div>
            <label htmlFor="ret-warehouse" className={LABEL_CLASS}>
              Destination Warehouse <span className="text-rose-500">*</span>
            </label>
            <select
              id="ret-warehouse"
              disabled={
                postMutation.isPending || warehousesQuery.isPending || !scope.canReadWarehouses
              }
              className={INPUT_CLASS}
              {...register('destinationWarehouseId')}
            >
              <option value="">
                {scope.canReadWarehouses
                  ? 'Select active warehouse…'
                  : 'Warehouse access not permitted'}
              </option>
              {activeWarehouses.map((wh) => (
                <option key={wh.id} value={wh.id}>
                  {wh.warehouseCode} — {wh.name}
                </option>
              ))}
            </select>
            <FieldError message={errors.destinationWarehouseId?.message} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="ret-date" className={LABEL_CLASS}>
              Return Date <span className="text-rose-500">*</span>
            </label>
            <input
              id="ret-date"
              type="date"
              disabled={postMutation.isPending}
              className={INPUT_CLASS}
              {...register('returnDate')}
            />
            <FieldError message={errors.returnDate?.message} />
          </div>

          <div>
            <label htmlFor="ret-reason" className={LABEL_CLASS}>
              Return Reason <span className="text-rose-500">*</span>
            </label>
            <select
              id="ret-reason"
              disabled={postMutation.isPending}
              className={INPUT_CLASS}
              {...register('reason')}
            >
              {RETURN_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {formatEnumLabel(reason)}
                </option>
              ))}
            </select>
            <FieldError message={errors.reason?.message} />
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-slate-900">Returned Materials</h4>
            <Button
              size="sm"
              variant="secondary"
              disabled={postMutation.isPending}
              onClick={() => append(createEmptyReturnLine())}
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
                sourceSiteId && row?.materialId
                  ? balanceByMaterialId.get(row.materialId)
                  : undefined;
              const check =
                sourceSiteId &&
                row?.materialId &&
                row.returnedQuantity.trim() &&
                !siteBalancesQuery.isPending
                  ? checkSufficientBalance(row.returnedQuantity, available)
                  : null;
              const lineErrors = errors.items?.[index];

              return (
                <div
                  key={field.id}
                  className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-12 sm:items-start"
                >
                  <div className="sm:col-span-7">
                    <label htmlFor={`ret-mat-${index}`} className={LABEL_CLASS}>
                      Material <span className="text-rose-500">*</span>
                    </label>
                    <select
                      id={`ret-mat-${index}`}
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
                    {sourceSiteId && material ? (
                      <p className="mt-1 text-[11px] text-slate-500">
                        Available at source site:{' '}
                        <span className="font-mono font-semibold text-slate-800">
                          {available !== undefined
                            ? `${formatQuantity(available)} ${formatUnitSymbol(material.unit)}`
                            : `0 ${formatUnitSymbol(material.unit)}`}
                        </span>
                      </p>
                    ) : null}
                    <FieldError message={lineErrors?.materialId?.message} />
                  </div>

                  <div className="sm:col-span-4">
                    <label htmlFor={`ret-qty-${index}`} className={LABEL_CLASS}>
                      Return Qty ({material ? formatUnitSymbol(material.unit) : 'unit'})
                    </label>
                    <input
                      id={`ret-qty-${index}`}
                      type="text"
                      inputMode="decimal"
                      placeholder="0.0000"
                      disabled={postMutation.isPending}
                      className={`${INPUT_CLASS} font-mono`}
                      {...register(`items.${index}.returnedQuantity`)}
                    />
                    <FieldError message={lineErrors?.returnedQuantity?.message} />
                    {check && !check.sufficient ? (
                      <p className="mt-1 text-[11px] font-medium text-rose-600">{check.message}</p>
                    ) : null}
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
          <label htmlFor="ret-notes" className={LABEL_CLASS}>
            Notes (optional)
          </label>
          <textarea
            id="ret-notes"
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
            disabled={
              postMutation.isPending || scope.hasNoAssignedSites || !scope.canReadWarehouses
            }
          >
            {postMutation.isPending ? 'Recording…' : submitError ? 'Retry Return' : 'Record Return'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
