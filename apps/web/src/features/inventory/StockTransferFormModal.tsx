import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { PERMISSIONS } from '@inventory/shared';
import { useAuth } from '../auth/AuthProvider.js';
import {
  Button,
  FeedbackBanner,
  FieldError,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
} from '../../components/ui.js';
import { formatQuantity, formatUnitLabel, formatUnitSymbol } from '../../lib/format.js';
import {
  resolveSubmissionIdempotencyKey,
  type IdempotencyAttempt,
} from '../goods-receipts/schema.js';
import { useAllMaterials } from '../materials/api.js';
import { useAllSites } from '../sites/api.js';
import {
  formatSiteScopeError,
  resolvePreselectedSiteId,
  useSiteAccessScope,
} from '../sites/assigned-site.js';
import { useAllWarehouses } from '../warehouses/api.js';
import { usePostStockTransfer, useStockBalanceLookup } from './api.js';
import {
  buildStockTransferPayload,
  checkSufficientBalance,
  stockTransferFormSchema,
  type StockTransferFormValues,
} from './schema.js';

interface StockTransferFormModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function StockTransferFormModal({ open, onClose, onSuccess }: StockTransferFormModalProps) {
  const { hasPermission } = useAuth();
  const scope = useSiteAccessScope();
  const hasAllSitesScope = hasPermission(PERMISSIONS.SCOPE_ALL_SITES);
  const canAccessSites = hasAllSitesScope || scope.isSiteSupervisor;
  const defaultSourceType = scope.canReadWarehouses ? 'WAREHOUSE' : 'SITE';
  const defaultDestType = canAccessSites ? 'SITE' : 'WAREHOUSE';
  const materialsQuery = useAllMaterials();
  const warehousesQuery = useAllWarehouses(open && scope.canReadWarehouses);
  const sitesQuery = useAllSites(open && !scope.hasNoAssignedSites);
  const postMutation = usePostStockTransfer();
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
  const preselectedSourceSiteId = useMemo(
    () => resolvePreselectedSiteId(scope, activeSites),
    [scope, activeSites],
  );
  const supervisorLacksSecondSite =
    scope.isSiteSupervisor && !sitesQuery.isPending && activeSites.length < 2;

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<StockTransferFormValues>({
    resolver: zodResolver(stockTransferFormSchema),
    defaultValues: {
      materialId: '',
      quantity: '',
      sourceLocationType: defaultSourceType,
      sourceLocationId: '',
      destinationLocationType: defaultDestType,
      destinationLocationId: '',
      reason: '',
      notes: '',
    },
  });

  const preselectedSourceRef = useRef(preselectedSourceSiteId);
  preselectedSourceRef.current = preselectedSourceSiteId;

  useEffect(() => {
    if (open) {
      reset({
        materialId: '',
        quantity: '',
        sourceLocationType: defaultSourceType,
        sourceLocationId: defaultSourceType === 'SITE' ? preselectedSourceRef.current : '',
        destinationLocationType: defaultDestType,
        destinationLocationId: '',
        reason: '',
        notes: '',
      });
      setSubmitError(undefined);
      attemptRef.current = null;
      setActiveKey(null);
    }
  }, [open, reset, defaultSourceType, defaultDestType]);

  const materialId = watch('materialId');
  const sourceLocationType = watch('sourceLocationType');
  const sourceLocationId = watch('sourceLocationId');
  const destinationLocationType = watch('destinationLocationType');
  const quantity = watch('quantity');

  useEffect(() => {
    if (open && sourceLocationType === 'SITE' && preselectedSourceSiteId && !sourceLocationId) {
      setValue('sourceLocationId', preselectedSourceSiteId, { shouldValidate: true });
    }
  }, [open, sourceLocationType, preselectedSourceSiteId, sourceLocationId, setValue]);
  const selectedMaterial = activeMaterials.find((m) => m.id === materialId);

  const sourceBalanceQuery = useStockBalanceLookup(
    materialId || undefined,
    sourceLocationType,
    sourceLocationId || undefined,
  );
  const sourceBalance = sourceBalanceQuery.data?.data[0];

  const stockCheck =
    materialId && sourceLocationId && quantity.trim() && !sourceBalanceQuery.isPending
      ? checkSufficientBalance(quantity, sourceBalance?.onHandQty)
      : null;

  async function onSubmit(values: StockTransferFormValues) {
    if (postMutation.isPending) return;
    setSubmitError(undefined);

    const payload = buildStockTransferPayload(values);
    const attempt = resolveSubmissionIdempotencyKey(attemptRef.current, payload, 'trf');
    attemptRef.current = attempt;
    setActiveKey(attempt.key);

    try {
      const result = await postMutation.mutateAsync({
        input: payload,
        idempotencyKey: attempt.key,
      });
      attemptRef.current = null;
      setActiveKey(null);
      const replayNote = result.idempotentReplay
        ? ' (idempotent replay — not transferred twice)'
        : '';
      onSuccess(
        `Transfer ${result.transfer.transferNumber} completed: ${formatQuantity(result.transfer.quantity)} ${formatUnitSymbol(result.transfer.unit)}${replayNote}.`,
      );
      onClose();
    } catch (error) {
      setSubmitError(
        formatSiteScopeError(
          error,
          'Unable to complete stock transfer. Your idempotency key is retained for safe retry.',
        ),
      );
    }
  }

  return (
    <Modal
      open={open}
      title="New Stock Transfer"
      description={
        scope.isSiteSupervisor
          ? 'Atomically moves stock between two different assigned ACTIVE construction sites.'
          : 'Atomically moves stock between warehouses and/or ACTIVE construction sites using paired TRANSFER_OUT and TRANSFER_IN ledger entries.'
      }
      maxWidthClass="max-w-2xl"
      onClose={postMutation.isPending ? () => undefined : onClose}
    >
      <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
        {submitError ? <FeedbackBanner tone="error" message={submitError} /> : null}
        {scope.hasNoAssignedSites ? (
          <FeedbackBanner
            tone="error"
            message="No construction sites are assigned to your account. Ask an administrator to assign at least two ACTIVE sites before creating a site-to-site transfer."
          />
        ) : supervisorLacksSecondSite ? (
          <FeedbackBanner
            tone="info"
            message="Site-to-site transfers require at least two different ACTIVE assigned construction sites. Your account currently has fewer than two active sites available."
          />
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="trf-material" className={LABEL_CLASS}>
              Material <span className="text-rose-500">*</span>
            </label>
            <select
              id="trf-material"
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
            <label htmlFor="trf-quantity" className={LABEL_CLASS}>
              Quantity{' '}
              {selectedMaterial
                ? `(${formatUnitLabel(selectedMaterial.unit)} · ${formatUnitSymbol(selectedMaterial.unit)})`
                : ''}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <input
              id="trf-quantity"
              type="text"
              inputMode="decimal"
              placeholder="e.g. 25.0000"
              disabled={postMutation.isPending}
              className={`${INPUT_CLASS} font-mono`}
              {...register('quantity')}
            />
            <FieldError message={errors.quantity?.message} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-wide text-slate-600 uppercase">Source</p>
            <div>
              <label htmlFor="trf-src-type" className={LABEL_CLASS}>
                Source Type
              </label>
              <select
                id="trf-src-type"
                disabled={postMutation.isPending || scope.isSiteSupervisor}
                className={INPUT_CLASS}
                {...register('sourceLocationType', {
                  onChange: () => setValue('sourceLocationId', '', { shouldValidate: false }),
                })}
              >
                {scope.canReadWarehouses ? <option value="WAREHOUSE">Warehouse</option> : null}
                {canAccessSites ? <option value="SITE">Construction Site</option> : null}
              </select>
            </div>
            <div>
              <label htmlFor="trf-src-id" className={LABEL_CLASS}>
                Source Location <span className="text-rose-500">*</span>
              </label>
              <select
                id="trf-src-id"
                disabled={
                  postMutation.isPending ||
                  scope.hasNoAssignedSites ||
                  (sourceLocationType === 'SITE' && Boolean(preselectedSourceSiteId))
                }
                className={INPUT_CLASS}
                {...register('sourceLocationId')}
              >
                <option value="">
                  Select {sourceLocationType === 'WAREHOUSE' ? 'active warehouse' : 'ACTIVE site'}…
                </option>
                {sourceLocationType === 'WAREHOUSE'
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
              <FieldError message={errors.sourceLocationId?.message} />
            </div>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
              Destination
            </p>
            <div>
              <label htmlFor="trf-dst-type" className={LABEL_CLASS}>
                Destination Type
              </label>
              <select
                id="trf-dst-type"
                disabled={postMutation.isPending || scope.isSiteSupervisor}
                className={INPUT_CLASS}
                {...register('destinationLocationType', {
                  onChange: () => setValue('destinationLocationId', '', { shouldValidate: false }),
                })}
              >
                {scope.canReadWarehouses ? <option value="WAREHOUSE">Warehouse</option> : null}
                {canAccessSites ? <option value="SITE">Construction Site</option> : null}
              </select>
            </div>
            <div>
              <label htmlFor="trf-dst-id" className={LABEL_CLASS}>
                Destination Location <span className="text-rose-500">*</span>
              </label>
              <select
                id="trf-dst-id"
                disabled={postMutation.isPending || scope.hasNoAssignedSites}
                className={INPUT_CLASS}
                {...register('destinationLocationId')}
              >
                <option value="">
                  Select{' '}
                  {destinationLocationType === 'WAREHOUSE' ? 'active warehouse' : 'ACTIVE site'}…
                </option>
                {destinationLocationType === 'WAREHOUSE'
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
              <FieldError message={errors.destinationLocationId?.message} />
            </div>
          </div>
        </div>

        {materialId && sourceLocationId ? (
          <div
            className={`rounded-lg border px-3.5 py-2 text-xs ${
              stockCheck && !stockCheck.sufficient
                ? 'border-rose-200 bg-rose-50 text-rose-800'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            Available at source:{' '}
            {sourceBalanceQuery.isPending ? (
              <span className="text-slate-400">Checking…</span>
            ) : sourceBalance ? (
              <span className="font-mono font-semibold text-slate-900">
                {formatQuantity(sourceBalance.onHandQty)} {formatUnitSymbol(sourceBalance.unit)}
              </span>
            ) : (
              <span className="font-mono font-semibold text-rose-700">0 (no balance)</span>
            )}
            {stockCheck && !stockCheck.sufficient ? (
              <span className="ml-2 font-medium">— {stockCheck.message}</span>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="trf-reason" className={LABEL_CLASS}>
              Transfer Reason <span className="text-rose-500">*</span>
            </label>
            <input
              id="trf-reason"
              type="text"
              maxLength={300}
              placeholder="e.g. Dispatch for foundation pour"
              disabled={postMutation.isPending}
              className={INPUT_CLASS}
              {...register('reason')}
            />
            <FieldError message={errors.reason?.message} />
          </div>

          <div>
            <label htmlFor="trf-notes" className={LABEL_CLASS}>
              Notes (optional)
            </label>
            <input
              id="trf-notes"
              type="text"
              maxLength={500}
              placeholder="Vehicle or supervisor notes"
              disabled={postMutation.isPending}
              className={INPUT_CLASS}
              {...register('notes')}
            />
            <FieldError message={errors.notes?.message} />
          </div>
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
              postMutation.isPending || scope.hasNoAssignedSites || supervisorLacksSecondSite
            }
          >
            {postMutation.isPending
              ? 'Transferring…'
              : submitError
                ? 'Retry Transfer'
                : 'Complete Transfer'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
